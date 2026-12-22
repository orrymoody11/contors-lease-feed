// Readers for sources added after the first thirteen. Same contract as sources.mjs:
// each parser returns { leases, expected, skipped } and passes only if every listing on the page was read.
import { norm } from './sources.mjs';
const STATES = { ALABAMA:'AL', ARKANSAS:'AR', FLORIDA:'FL', GEORGIA:'GA', KENTUCKY:'KY', LOUISIANA:'LA', MISSISSIPPI:'MS', MISSOURI:'MO', 'NEW YORK':'NY', 'NORTH CAROLINA':'NC', OKLAHOMA:'OK', PENNSYLVANIA:'PA', 'SOUTH CAROLINA':'SC', TENNESSEE:'TN', TEXAS:'TX', VIRGINIA:'VA', 'WEST VIRGINIA':'WV', MAINE:'ME', MICHIGAN:'MI', WISCONSIN:'WI', OREGON:'OR', WASHINGTON:'WA', 'NEW HAMPSHIRE':'NH', VERMONT:'VT', OHIO:'OH', KANSAS:'KS', NEBRASKA:'NE', IOWA:'IA', ILLINOIS:'IL', INDIANA:'IN', MINNESOTA:'MN', IDAHO:'ID', MONTANA:'MT', CALIFORNIA:'CA', ARIZONA:'AZ', 'NEW MEXICO':'NM', COLORADO:'CO', MARYLAND:'MD', DELAWARE:'DE', 'NEW JERSEY':'NJ', CONNECTICUT:'CT', MASSACHUSETTS:'MA', 'RHODE ISLAND':'RI', 'SOUTH DAKOTA':'SD', 'NORTH DAKOTA':'ND', WYOMING:'WY', UTAH:'UT', NEVADA:'NV', ALASKA:'AK', HAWAII:'HI' };
const stateCode = (s) => s ? (STATES[s.trim().toUpperCase()] || (/^[A-Z]{2}$/.test(s.trim()) ? s.trim() : null)) : null;
const num = (s) => { if (s == null) return null; const n = Number(String(s).replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };
const cleanCounty = (s) => s ? s.replace(/\s+(county|parish|co\.?)$/i, '').trim().toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => 'Mc' + c.toUpperCase()) : null;
const lease = (src, o) => ({ id: `${src.id}:${o.unit}`, source: src.name, sourceId: src.id, url: o.url || src.url, name: o.name || null, state: o.state || null,
  county: o.county || null, acres: o.acres ?? null, price: o.price ?? null, priceText: o.priceText || null, per: o.per || null, term: o.term || null,
  posted: null, auction: null, lat: null, lng: null, note: o.note || null, place: o.place || null });

// ---------- American Forest Management (hunt portal, several states) ----------
// The portal gives no lease term, so no billing period is claimed for the price.
// Each listing: "Property ID:n", "County: X", "State: Name", "<acres> Acres / $<price>", "Lease Type", "<type>".
export function parseAfm(src, text) {
  const L = norm(text), leases = [], skipped = [];
  const starts = L.map((l, i) => /^Property ID:\s*\d+/i.test(l) ? i : -1).filter(i => i >= 0);
  starts.forEach((s, k) => {
    const blk = L.slice(s, starts[k + 1] ?? L.length);
    const g = (re) => { for (const l of blk) { const m = l.match(re); if (m) return m; } return null; };
    const id = blk[0].match(/(\d+)/)[1];
    const ap = g(/^([\d,.]+)\s*Acres\s*\/\s*\$([\d,.]+)/i);
    const ti = blk.findIndex(l => /^Lease Type$/i.test(l));
    const type = ti >= 0 ? blk[ti + 1] : null;
    // AFM's own Lease Type field: only "Hunt Lease"; "Hunt Permit - Drive-in/Walk-in" are day-permit programs, not leases
    if (type && !/^hunt\s*lease$/i.test(type.trim())) { skipped.push(`${id} (${type})`); return; }
    leases.push(lease(src, { unit: id, name: `Property ${id}`, county: cleanCounty((g(/^County:\s*(.+)$/i) || [])[1]), state: stateCode((g(/^State:\s*(.+)$/i) || [])[1]),
      acres: ap ? num(ap[1]) : null, price: ap ? num(ap[2]) : null, per: null, priceText: ap ? `$${ap[2]}` : null }));
  });
  // a page that never showed its list must fail, not pass as "no leases"
  return { leases, expected: starts.length ? starts.length - skipped.length : null, skipped };
}

// ---------- Blue Sky Real Estate (Pennsylvania) ----------
// The list page shows every tract the company leases; only titles marked "(NOW AVAILABLE FOR LEASE!)" are open
// (this matches the company's own dated "available as of" post). Each block ends with a "View Listing" link,
// in the same order as the links. The price is read from each open tract's own page ("ANNUAL FEE: $x").
export function parseBlueSky(src, text, links) {
  const L = norm(text), leases = [];
  const urls = links.filter(l => /^View Listing$/i.test(l.text)).map(l => l.href);
  const ends = L.map((l, i) => /^View Listing$/i.test(l) ? i : -1).filter(i => i >= 0);
  let from = 0, open = 0;
  ends.forEach((e, k) => {
    const blk = L.slice(from, e).filter(l => !/^[A-Z .]+ COUNTY:$/.test(l)); from = e + 1;
    const t = blk.find(l => /\bACRES?\b/i.test(l) && /\bCO(UNTY|\.)/i.test(l)) || '';
    if (!/NOW AVAILABLE FOR LEASE/i.test(t) || blk.some(l => /^Leased until/i.test(l))) return;
    open++;
    const ac = t.match(/([\d,.]+)\s*ACRES?\b/i), co = t.match(/\b([A-Z][A-Za-z]+)\s+CO(?:UNTY\b|\.)/i), st = t.match(/\bCO(?:UNTY|\.)?,?\s*(PA)\b/i);
    leases.push(lease(src, { unit: (urls[k] || '').split('/').filter(Boolean).pop() || `t${k}`, name: null, url: urls[k] || src.url,
      acres: ac ? num(ac[1]) : null, county: co ? cleanCounty(co[1]) : null, state: st ? 'PA' : null, per: 'year' }));
  });
  // every block must have its own link, or the links are out of step with the text
  return { leases, expected: ends.length && ends.length === urls.length ? open : null, seen: `${text.length} chars, ${ends.length} listings, ${urls.length} listing links` };
}
export function parseBlueSkyDetail(text) {
  const m = text.match(/ANNUAL FEE:\s*\$\s*([\d,]+(?:\.\d+)?)/i);
  return m ? num(m[1]) : null;
}

const slug2 = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- Red Rock Wildlife (Missouri and Kansas leases they manage) ----------
// Each card: a short heading, one description paragraph, then a status button: "Available" or "Leased for <year>".
// No prices are posted. A tract with no county named gets "the <town> area" from "just outside <Town>, <State>".
export function parseRedRock(src, text) {
  const L = norm(text), leases = [];
  let statuses = 0, shaped = 0;
  L.forEach((l, i) => {
    const open = /^Available$/i.test(l), taken = /^Leased\b/i.test(l);
    if (!open && !taken) return;
    statuses++;
    const head = L[i - 2] || '', para = L[i - 1] || '';
    if (head.length > 0 && head.length < 100 && para.length > 100) shaped++;
    if (!open) return;
    const both = head + ' ' + para;
    const ac = head.match(/([\d,]+)\s*Acres?\b/i) || para.match(/([\d,]+)[-\s]*acres?\b/i);
    const co = both.match(/\b([A-Z][a-z]+)\s+County\b/);
    const st = both.match(/\b(Kansas|Missouri|Iowa|Nebraska|Oklahoma)\b/);
    const near = para.match(/outside\s+([A-Z][a-z]+),\s*(Kansas|Missouri|Iowa|Nebraska|Oklahoma)\b/);
    leases.push(lease(src, { unit: slug2(head), name: null, acres: ac ? num(ac[1]) : null, state: stateCode(st ? st[1] : null),
      county: co ? cleanCounty(co[1]) : null, place: !co && near ? `the ${near[1]} area, ${near[2]}` : null,
      note: 'Price not posted; contact the lister.' }));
  });
  const bad = leases.filter(x => !x.county && !x.place);
  return { leases, expected: statuses >= 3 && shaped === statuses && !bad.length ? leases.length : null, seen: `${text.length} chars, ${statuses} status buttons, ${shaped} well-formed cards` };
}

// ---------- Martin Ranch Management (Texas ranch leases they list) ----------
// The page lists "The following leases are available for <year>", then old samples. Only the first group is read,
// and only while that year is the current season (June onward counts as the new season).
export function parseMartinRanch(src, text, links, now = new Date()) {
  const L = norm(text);
  const a = L.findIndex(l => /following leases are available for (\d{4})/i.test(l));
  const b = L.findIndex(l => /samples of our previous listings/i.test(l));
  if (a < 0 || b < a) return { leases: [], expected: null, seen: 'section markers not found' };
  const yr = +L[a].match(/(\d{4})/)[1], minYr = now.getUTCMonth() >= 5 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const rows = L.slice(a + 1, b);
  if (yr < minYr) return { leases: [], expected: 0, seen: `list is for ${yr}, treated as out of date` };
  // Dec 2026 layout: a heading, then "Acreage: n", "Location: ...", "Price: $n/year" and a description.
  // Headings and "Acreage:" lines are counted separately and must agree, or the read fails.
  const details = rows.filter(r => /^Acreage:/i.test(r)).length;
  if (details) {
    const at = rows.map((r, i) => /^[A-Za-z .]+?\s+[\d,]+\s+Acre\b[^.:]*$/i.test(r) ? i : -1).filter(i => i >= 0);
    const leases = at.map((i, k) => {
      const head = rows[i], b = rows.slice(i + 1, at[k + 1] ?? rows.length), f = (re) => { for (const r of b) { const m = r.match(re); if (m) return m[1].trim(); } return null; };
      const said = num((head.match(/([\d,]+)\s+Acre/i) || [])[1]), acres = num(f(/^Acreage:\s*([\d,]+)/i) || '');
      const town = f(/^Location:\s*(?:[NSEW]{1,2}\s+of\s+)?([A-Za-z .]+?),\s*(?:TX|Texas)\b/i), price = f(/^Price:\s*(\$[\d,]+)\s*\/\s*year/i);
      const link = links.find(x => (x.text || '').trim() === head);
      const rules = [/high[- ]fenced/i.test(b.join(' ')) && 'High-fenced ranch.', b.some(r => /^NO BOWHUNTING/i.test(r)) && 'No bowhunting.', b.some(r => /^ADULTS ONLY/i.test(r)) && 'Adults only.'].filter(Boolean);
      if (!price) rules.push('Price not posted; contact the lister.');
      return lease(src, { unit: slug2(head), name: head.replace(/\s+[\d,]+\s+Acre.*$/i, ''), acres: acres === said ? acres : null, state: town ? 'TX' : null, place: town ? `the ${town} area, Texas` : null,
        price: price ? num(price) : null, per: price ? 'year' : null, url: link ? link.href : src.url, note: rules.join(' ') || null });
    });
    return { leases, expected: at.length === details && at[0] === 0 ? details : null, seen: `${yr} list, ${details} detailed leases` };
  }
  const leases = rows.map(r => {
    const m = r.match(/^([A-Za-z .]+?)\s+([\d,]+)\s*Acre/i), link = links.find(x => (x.text || '').trim() === r);
    return lease(src, { unit: slug2(r), name: null, acres: m ? num(m[2]) : null, state: 'TX', place: m ? `the ${m[1].trim()} area, Texas` : null,
      url: link ? link.href : src.url, note: 'Price not posted; contact the lister.' });
  });
  return { leases, expected: rows.length && rows.every(r => /\d\s*Acre/i.test(r)) ? rows.length : null, seen: `${yr} list, ${rows.length} rows` };
}

// ---------- Listers that post leases only now and then ----------
// These pages usually say that nothing is open. They were set aside in Nov 2026 for that reason, which meant
// a newly posted lease would never have reached the feed. Now each page is read every run:
//   - the page's own "none available" line is there  -> the source passes with no leases;
//   - the line is gone (or the page changed)          -> the source FAILS, so the run is flagged and the
//     listing layout can be added. Nothing is ever guessed from a layout the reader has not seen.
export function parseNoneOpen(src, text, { page, none }) {
  const L = norm(text);
  if (!L.some(l => page.test(l))) return { leases: [], expected: null, seen: 'the lease page heading was not found' };
  const says = L.find(l => none.test(l));
  if (says) return { leases: [], expected: 0, seen: `page says: ${says.slice(0, 90)}` };
  return { leases: [], expected: null, seen: 'the "none available" line is gone. Leases may be posted; add their layout to the reader' };
}

// ---------- Reynolds Forestry (Arkansas area) ----------
// One table: County, State | Acres | Sec, Twn, Rng | Per acre | Total lease/yr | Overnight stay | Maps.
// Every row between the header and the "per acre rate" sentence must read cleanly, or the source fails.
export function parseReynolds(src, text) {
  const raw = text.replace(/\r/g, '').split('\n').map(l => l.replace(/\u00a0/g, ' ').trim());
  const h = raw.findIndex(l => /^County,\s*State\s+Acres\s+Sec/i.test(l));
  const f = raw.findIndex((l, i) => i > h && /^Hunting lease per acre rate/i.test(l));
  if (h < 0 || f < 0) return { leases: [], expected: null, seen: 'lease table not found' };
  const rows = raw.slice(h + 1, f).filter(Boolean), leases = [];
  for (const r of rows) {
    const c = r.split('\t').map(x => x.trim());
    const loc = (c[0] || '').match(/^(.+?),\s*([A-Za-z .]+)$/), acres = num(c[1]), total = /\$/.test(c[4] || '') ? num(c[4]) : null;
    const st = loc ? stateCode(loc[2].replace(/\.$/, '')) : null;
    if (c.length < 5 || !loc || !st || !acres) continue;
    leases.push(lease(src, { unit: slug2(`${loc[1]}-${st}-${acres}-${c[2] || ''}`), name: null, county: cleanCounty(loc[1]), state: st, acres,
      price: total, priceText: total ? `${c[4]} per year` : null, per: total ? 'year' : null,
      note: total ? 'The lister says the price includes insurance.' : 'Price not posted; contact the lister.' }));
  }
  return { leases, expected: rows.length, seen: `${rows.length} table rows` };
}

// ---------- RoyOMartin (Louisiana) ----------
// The "Available Hunting Leases" table on the company's map page: Tract | Acres | Total Cost (Includes Insurance) |
// Bow Only | Parish. One line per tract, cells separated by tabs. Every table line must read cleanly.
export function parseRoyOMartin(src, text) {
  const raw = text.replace(/\r/g, '').split('\n');
  const h = raw.findIndex(l => /^\(Includes Insurance\)\s+Bow Only\s+Parish/i.test(l.trim()));
  if (h < 0 || !/Available Hunting Leases/i.test(text)) return { leases: [], expected: null, seen: 'available-lease table not found' };
  const rows = []; for (let i = h + 1; i < raw.length && raw[i].includes('\t'); i++) rows.push(raw[i]);
  const leases = [];
  for (const r of rows) {
    const c = r.split('\t').map(x => x.replace(/\u00a0/g, ' ').trim());
    const acres = num(c[1]), cost = /\$/.test(c[2] || '') ? num(c[2]) : null;
    if (!/^[\w-]+$/.test(c[0] || '') || !acres || !/^[A-Za-z .'-]+$/.test(c[4] || '') || !/^(yes|no)$/i.test(c[3] || '')) continue;
    leases.push(lease(src, { unit: c[0], name: `Tract ${c[0]}`, state: 'LA', county: cleanCounty(c[4]), acres, price: cost, priceText: cost ? `${c[2]} total, insurance included` : null,
      note: [cost ? 'The total cost includes insurance.' : 'Price not posted; contact the lister.', /^yes$/i.test(c[3]) ? 'Bow hunting only.' : null].filter(Boolean).join(' ') }));
  }
  return { leases, expected: rows.length, seen: `${rows.length} table rows` };
}

// ---------- Four Rivers Land & Timber (Florida and Georgia) ----------
// "Available Leases" table: Tract Name | Acres | Rate | County | State | General Info | Link to map, one cell per line,
// each row ending with "Link to map". With nothing open the table holds "NO AVAILABLE LEASES" / "CHECK BACK LATER" rows.
// The lister does not say what the rate covers, so it is quoted, never turned into a yearly price.
export function parseFourRivers(src, text) {
  const L = norm(text);
  const h = L.findIndex((l, i) => /^Tract Name$/i.test(l) && /^Acres$/i.test(L[i + 1] || '') && /^Rate$/i.test(L[i + 2] || '') && /^County$/i.test(L[i + 3] || '') && /^State$/i.test(L[i + 4] || ''));
  const m = h < 0 ? -1 : L.findIndex((l, i) => i > h && /^Link to map$/i.test(l));
  if (h < 0 || m < 0) return { leases: [], expected: null, seen: 'available-lease table not found' };
  const rows = []; let cur = [];
  for (let i = m + 1; i < L.length; i++) { if (/^Link to map$/i.test(L[i])) { rows.push(cur); cur = []; } else cur.push(L[i]); }
  const blank = (r) => /NO AVAILABLE LEASES|CHECK BACK LATER/i.test(r[0] || '') && r.slice(1).every(c => /^-+$/.test(c));
  const real = rows.filter(r => !blank(r)), leases = [];
  for (const r of real) {
    const acres = num(r[1]), st = stateCode(r[4]);
    if (r.length < 5 || !/^[\d,.]+$/.test(r[1] || '') || !acres || !st || !/^[A-Za-z .'-]+$/.test(r[3] || '')) continue;
    leases.push(lease(src, { unit: slug2(`${r[0]}-${r[3]}-${acres}`), name: r[0], acres, county: cleanCounty(r[3]), state: st,
      note: /\d/.test(r[2] || '') ? `Rate listed: ${r[2]}. Ask the lister what it covers.` : 'Price not posted; contact the lister.' }));
  }
  if (!rows.length) return { leases: [], expected: null, seen: 'the lease table has no rows at all' };
  return { leases, expected: real.length, seen: `${rows.length} table rows, ${rows.length - real.length} of them "no leases" placeholders` };
}

// ---------- Hull Forest Products (Massachusetts, Connecticut, Maine) ----------
// One table: parcel and location, acres, cabin, description, status. Cells are split by tabs, and a cell can hold line breaks,
// so this reads the raw text. "Available" status cells are counted separately from the rows that parse.
export function parseHull(src, text) {
  // hard spaces inside cells made one row unreadable on the first live run (Dec 22, 2026), so every cell is cleaned before it is read
  const t = text.replace(/\r/g, '').replace(/[\u00a0\u2007\u202f\u200b\ufeff]/g, ' '), a = t.search(/Parcel and Location/i), b = t.search(/For more information on our recreational leasing/i);
  if (a < 0 || b < a) return { leases: [], expected: null, seen: 'the lease table was not found' };
  const body = t.slice(a, b), NAMES = { MA: 'Massachusetts', CT: 'Connecticut', ME: 'Maine', RI: 'Rhode Island', VT: 'Vermont', NH: 'New Hampshire' };
  const STATUS = /^(?:Leased|Available|Currently unavailable|Not currently available.*|Status)$/i;
  const total = (body.match(/\t\s*(?:Leased|Available|Currently unavailable|Not currently available[^\n\t]*)[ ]*(?=\n|$)/gi) || []).length;
  const expected = total ? (body.match(/\t\s*Available[ ]*(?=\n|$)/gi) || []).length : null;
  // five cells a row; the last cell of a row and the first cell of the next one share a chunk, split by a line break
  const cells = body.split('\t').map(c => c.split('\n').map(x => x.trim()).filter(Boolean)), leases = [];
  cells.forEach((c, i) => {
    if (i < 4 || !/^Available$/i.test(c[0] || '')) return;
    const first = cells[i - 4], lines = STATUS.test(first[0] || '') ? first.slice(1) : first, where = lines.join('\n'), acres = (cells[i - 3].join(' ').match(/^([\d,]+(?:\.\d+)?)(?:\s*acres?)?$/i) || [])[1];
    const st = (where.match(/,\s*([A-Z]{2})\b/) || [])[1] || null;
    // the town is the last words before ", MA": drop a road, lot, tract or forest name in front of it
    const town = st ? where.split(new RegExp(`,\\s*${st}\\b`))[0].split(/[\n,]/).pop().replace(/^.*\b(?:Lane|Road|Rd\.?|Street|St\.|Route \d+|Lot|Tract|Forest)\s+/i, '').trim() : null;
    const name = (lines[0] || '').replace(/,.*$/, '').trim();
    leases.push(lease(src, { unit: slug2(name), name: name || null, acres: acres ? num(acres) : null, state: NAMES[st] ? st : null, place: town && NAMES[st] ? `the ${town} area, ${NAMES[st]}` : null, note: 'Price not posted; contact Hull Forest Products.' }));
  });
  return { leases, expected, seen: `${total} parcels in the table` };
}
