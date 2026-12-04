// Alabama State Lands Division hunting leases (sealed bids by email, posted in rounds).
// The state lists each round on https://www.outdooralabama.com/public-notices/hunting-leases, newest first.
// Each round page links a bid notice (PDF) holding the tract list and the bid deadline. Tracts are shown
// only while that deadline is still ahead; after it the source reads as "no open leases" until the next round.
// (Set aside in Nov 2026 because no round was open that day, which is how a new round would have been missed.)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const num = (s) => { if (s == null) return null; const n = Number(String(s).replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };
const title = (s) => s.trim().toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bDek/, 'DeK').replace(/\bMc([a-z])/g, (m, c) => 'Mc' + c.toUpperCase());

// Newest round: the first link on the index whose text names a year and "Hunting Lease".
export function pickRound(links) {
  return (links || []).find(l => /\b20\d\d\b/.test(l.text || '') && /hunting lease/i.test(l.text) && !/^read more/i.test(l.text)
    && /outdooralabama\.com\//i.test(l.href) && !/\.pdf($|\?)/i.test(l.href) && !/public-notices\/hunting-leases\/?$/i.test(l.href)) || null;
}
// The bid notice on a round page: a PDF named ITB / Invitation (or, failing that, Announcement); never the results, sample lease or maps.
export function pickNotice(links) {
  const pdfs = (links || []).filter(l => /\.pdf($|\?)/i.test(l.href) && !/high bids?|sample|maps?\b|results/i.test(l.text || ''));
  return pdfs.find(l => /\bITB\b|invitation/i.test(l.text)) || pdfs.find(l => /announcement/i.test(l.text)) || null;
}
export function pdfToText(buf) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lzpdf-')), 'notice.pdf');
  fs.writeFileSync(f, buf);
  try { return execFileSync('pdftotext', ['-layout', f, '-'], { maxBuffer: 20e6 }).toString(); }
  finally { fs.rmSync(path.dirname(f), { recursive: true, force: true }); }
}

// Opens the newest round and its bid notice. Sets p.notice = { roundUrl, roundTitle, pdfUrl, text } or { error }.
export async function loadNotice(p, open) {
  const round = pickRound(p.links);
  if (!round) { p.notice = { error: 'no hunting lease round found on the state index page' }; return; }
  const d = await open(round.href);
  try {
    const pdf = pickNotice(d.links);
    if (!pdf) { p.notice = { roundUrl: round.href, roundTitle: round.text, error: 'no bid notice found on the round page' }; return; }
    const res = await d.page.request.get(pdf.href, { timeout: 60000 });
    if (!res.ok()) { p.notice = { roundUrl: round.href, roundTitle: round.text, error: 'bid notice HTTP ' + res.status() }; return; }
    p.notice = { roundUrl: round.href, roundTitle: round.text, pdfUrl: pdf.href, text: pdfToText(await res.body()) };
  } finally { await d.page.close().catch(() => {}); }
}

// Reads the notice text. Returns { leases, expected, seen }.
export function parseAlState(src, notice, now = new Date()) {
  if (!notice || notice.error || !notice.text) return { leases: [], expected: null, seen: (notice && notice.error) || 'bid notice not read' };
  const raw = notice.text.replace(/\r/g, '');
  if (!/STATE LANDS DIVISION/i.test(raw) || !/HUNTING/i.test(raw)) return { leases: [], expected: null, seen: 'the notice is not a State Lands hunting notice' };
  // the bid deadline (capitals in the notice; the later lower-case "no later than" is the payment date)
  const d = raw.replace(/\s+/g, ' ').match(/NO LATER THAN\s+(\d{1,2}:\d{2}\s*[AP]\.?M\.?),?\s+([A-Z][a-z]+)\s+(\d{1,2}),\s*(\d{4})/);
  const mo = d ? MONTHS.indexOf(d[2].toLowerCase()) : -1;
  if (!d || mo < 0) return { leases: [], expected: null, seen: 'bid deadline not found in the notice' };
  const date = `${d[4]}-${String(mo + 1).padStart(2, '0')}-${String(d[3]).padStart(2, '0')}`;
  const closes = new Date(Date.UTC(+d[4], mo, +d[3], 22, 0)); // 4 PM Central
  const lines = raw.split('\n');
  const expected = lines.filter(l => /^\s*#\d+\.\s/.test(l)).length;
  if (closes <= now) return { leases: [], expected: 0, seen: `${notice.roundTitle || 'latest round'}: bids closed ${date} (${expected} tracts were offered)` };
  const flat = raw.replace(/\s+/g, ' ');
  const noAccessAt = flat.search(/DO\s+NOT\s+HAVE\s+PUBLIC\s+ACCESS/);
  const ends = (flat.match(/cycle which ends ([A-Z][a-z]+ \d{1,2}, \d{4})/) || [])[1] || null;
  const leases = [];
  const re = /#(\d+)\.\s+(?=[A-Z])/g; const starts = []; let m;
  while ((m = re.exec(flat))) starts.push({ at: m.index, n: m[1] });
  starts.forEach((s, k) => {
    const chunk = flat.slice(s.at, starts[k + 1] ? starts[k + 1].at : flat.length);
    // "Marion County", or a tract across a county line: "Fayette, Walker and Marion Counties" (filed under the first, the other named in the note)
    const cm = chunk.match(/^#\d+\.\s+([A-Za-z][A-Za-z ,.]*?)\s+Count(?:y|ies)\b/);
    const names = cm ? cm[1].split(/\s*,\s*|\s+and\s+/).map(x => x.trim()).filter(Boolean) : [], c = names.length ? [null, names[0], names.slice(1)] : null;
    const a = chunk.match(/containing\s+(?:±|\+\/-)?\s*([\d,]+(?:\.\d+)?)\s*(?:±|\+\/-|\+)?\s*acres?\b/i); // 240± acres, 40 ±acres, 40+ acres, ±205 acres, 40± acre
    const b = chunk.match(/Minimum\s+Bid[^$\d]{0,8}\$\s*([\d,]+(?:\.\d{2})?)/i);
    if (!c || !a) return;
    const min = b ? num(b[1]) : null, bow = /BOW\s+HUNTING\s+ONLY/i.test(chunk), noAccess = noAccessAt >= 0 && s.at > noAccessAt;
    leases.push({ id: `${src.id}:${s.n}`, source: src.name, sourceId: src.id, url: notice.roundUrl || src.url, name: `Tract ${s.n}`, state: 'AL', county: title(c[1]),
      acres: num(a[1]), price: min, priceText: min ? `Minimum bid: $${min.toLocaleString('en-US', { minimumFractionDigits: 2 })} (first year's rent)` : null, per: 'year',
      term: ends ? `Through ${ends}` : null, posted: null, auction: { date, time: d[1].replace(/\./g, '').toUpperCase(), place: 'Written bid by email to the State Lands Division' }, lat: null, lng: null,
      note: 'Sealed bid by email. The amount shown is the minimum bid for the first year\'s rent.' + (bow ? ' Bow hunting only.' : '') + (noAccess ? ' The state lists this tract as having no public access; the bidder must arrange it.' : '') + (c[2].length ? ` Also in ${c[2].map(title).join(' and ')} ${c[2].length > 1 ? 'Counties' : 'County'}.` : '') });
  });
  return { leases, expected, seen: `${notice.roundTitle || 'latest round'}: bids due ${date}, ${expected} tracts listed` };
}
