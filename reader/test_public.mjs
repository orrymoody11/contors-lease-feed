// Offline tests: Alabama State Lands bid notice, Reynolds table, and the "none open right now" readers.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as S from './sources.mjs';
import * as M from './more.mjs';
import * as A from './statelands.mjs';
import { combine } from './combine.mjs';
const F = (n) => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const src = (id, name) => ({ id, name, url: 'https://example.org/list' });
const AL = src('alstate', 'Alabama State Lands Division');
const notice = { roundUrl: 'https://www.outdooralabama.com/Oct2026HuntingLeaseBids', roundTitle: 'October 2026 Hunting Lease Information', text: F('alstate.txt') };

// --- while the round is open: every tract in the notice, with its minimum bid and deadline
let r = S.check(A.parseAlState(AL, notice, new Date('2026-10-10T15:00:00Z')));
assert.equal(r.ok, true, r.problem); assert.equal(r.leases.length, 14); assert.equal(r.expected, 14);
const t = (n) => r.leases.find(l => l.id === 'alstate:' + n);
assert.deepEqual([t(10).county, t(10).acres, t(10).price, t(10).state], ['DeKalb', 240, 3079, 'AL']);
assert.match(t(10).note, /Bow hunting only/); assert.doesNotMatch(t(10).note, /no public access/);
assert.deepEqual([t(25).county, t(25).acres, t(25).price], ['Marion', 640, 8250]);   // "Minimum Bid•" then the amount on the next line
assert.deepEqual([t(45).county, t(45).acres, t(45).price], ['Tuscaloosa', 251, 2408]); // long legal description across four lines
assert.deepEqual([t(85).county, t(85).acres, t(85).price], ['Etowah', 40, 515]);
assert.deepEqual([t(112).county, t(112).acres, t(112).price], ['Talladega', 40, 234]); // "40+ acres"
assert.match(t(81).note, /no public access/); assert.match(t(107).note, /Bow hunting only.*no public access/);
assert.doesNotMatch(t(58).note, /no public access/);                                   // last tract before the "no public access" heading
assert.deepEqual(t(126).auction, { date: '2026-10-22', time: '4:00 PM', place: 'Written bid by email to the State Lands Division' });
assert.equal(t(126).term, 'Through June 30, 2030'); assert.equal(t(126).url, notice.roundUrl);
assert.equal(t(53).priceText, "Minimum bid: $3,024.00 (first year's rent)");
assert.deepEqual(r.leases.map(l => l.id.split(':')[1]).join(), '10,25,45,53,58,81,82,83,85,107,112,121,124,126');
// --- open until 4 PM Central on the deadline day, closed after
assert.equal(A.parseAlState(AL, notice, new Date('2026-10-22T21:30:00Z')).leases.length, 14);
r = S.check(A.parseAlState(AL, notice, new Date('2026-10-22T22:30:00Z')));
assert.equal(r.ok, true, r.problem); assert.equal(r.leases.length, 0); assert.match(r.seen, /bids closed 2026-10-22 \(14 tracts/);
r = S.check(A.parseAlState(AL, notice, new Date('2026-12-04T22:00:00Z'))); assert.equal(r.ok, true); assert.equal(r.leases.length, 0);
// --- anything unexpected fails; it never passes as "no leases"
for (const bad of [null, { error: 'bid notice HTTP 404' }, { text: 'Some other PDF' }, { text: notice.text.replace(/NO LATER THAN/g, 'by') }]) {
  r = S.check(A.parseAlState(AL, bad, new Date('2026-10-10T15:00:00Z'))); assert.equal(r.ok, false); assert.equal(r.expected, null); assert.ok(r.problem.length > 20, r.problem);
}
// a tract line that cannot be read makes the count check fail
r = S.check(A.parseAlState(AL, { ...notice, text: notice.text.replace('containing 640± acres', 'being 640 ac') }, new Date('2026-10-10T15:00:00Z')));
assert.equal(r.ok, false); assert.match(r.problem, /read 13, page shows 14/);
// the 2025 list layout: en dash after the county, "40 ±acres", minimum left blank
r = S.check(A.parseAlState(AL, { roundUrl: 'u', text: 'STATE LANDS DIVISION\nHUNTING LEASES\nBids must be received NO LATER THAN 4:00 PM, May 5, 2030.\n#3.   Choctaw County – T12N, R2W, the NWNE of Section 16;      containing 40± acres.\nMinimum Bid - $. (Bid Deposit shall be $.)\n\n#6.      Clarke County – T7N, R3E, the NWNE of Section 8; containing 40 ±acres. Minimum Bid\n- $1,200.00\n' }, new Date('2030-04-01T00:00:00Z')));
assert.equal(r.ok, true, r.problem); assert.deepEqual(r.leases.map(l => [l.county, l.acres, l.price]), [['Choctaw', 40, null], ['Clarke', 40, 1200]]);
// a tract across a county line, and "±205 acres"
r = S.check(A.parseAlState(AL, { roundUrl: 'u', text: 'STATE LANDS DIVISION\nHUNTING LEASES\nNO LATER THAN 4:00 PM, May 5, 2030.\n#100. Jackson and Madison Counties – T1S, R3E, the SENW of Section 9;\ncontaining 240± acres. Minimum Bid - $900.00\n\n#97.    Houston County - T01N, R28E, the NW4 of Section 23; containing ±205\nacres. Minimum Bid - $. (Bid Deposit shall be $.)\n' }, new Date('2030-04-01T00:00:00Z')));
assert.equal(r.ok, true, r.problem); assert.deepEqual(r.leases.map(l => [l.county, l.acres, l.price]), [['Jackson', 240, 900], ['Houston', 205, null]]); assert.match(r.leases[0].note, /Also in Madison County\./);
r = S.check(A.parseAlState(AL, { roundUrl: 'u', text: 'STATE LANDS DIVISION\nHUNTING LEASES\nNO LATER THAN 4:00 PM, May 5, 2030.\n#19.    Fayette, Walker and Marion Counties – T13S, R10W, the N2NW in Section 19; containing 590± acres. Minimum Bid - $. (Bid\nDeposit shall be $.)\n#53.     Walker County – T13S, R10W, the SESE of Section 15; containing 40± acre. Minimum\nBid - $. (Bid Deposit shall be $.)\n' }, new Date('2030-04-01T00:00:00Z')));
assert.equal(r.ok, true, r.problem); assert.deepEqual(r.leases.map(l => [l.county, l.acres]), [['Fayette', 590], ['Walker', 40]]); assert.match(r.leases[0].note, /Also in Walker and Marion Counties\./);
// --- which links are followed (taken from the live pages, Dec 2026)
const idx = [{ text: 'Hunting Leases', href: 'https://www.outdooralabama.com/public-notices/hunting-leases' }, { text: 'October 2026 Hunting Lease Information', href: 'https://www.outdooralabama.com/Oct2026HuntingLeaseBids' },
  { text: 'Read more about October 2026 Hunting Lease Information', href: 'https://www.outdooralabama.com/Oct2026HuntingLeaseBids' }, { text: 'September 2025 Hunting Lease Information', href: 'https://www.outdooralabama.com/Sept2025HuntingLeaseBids' }];
assert.equal(A.pickRound(idx).href, 'https://www.outdooralabama.com/Oct2026HuntingLeaseBids'); assert.equal(A.pickRound(idx.slice(0, 1)), null);
const rp = [{ text: 'Unofficial High Bids for Hunting Leases October 2026', href: 'https://x/High.pdf' }, { text: 'Hunting Lease Announcement', href: 'https://x/ITB.pdf' }, { text: 'ITB - Hunting Lease', href: 'https://x/ITB.pdf' },
  { text: 'Sample Hunting Lease', href: 'https://x/Sample.pdf' }, { text: 'Hunting Tract Maps', href: 'https://x/Maps.pdf' }];
assert.equal(A.pickNotice(rp).href, 'https://x/ITB.pdf'); assert.equal(A.pickNotice(rp.filter(l => /High|Sample|Maps/.test(l.href))), null);

// --- combine: a state tract becomes a "public" bid card; a closed round is not a failure and is not carried over
const row = (id, ok, count, problem = null) => ({ id, name: id, ok, count, expected: count, problem });
const open14 = S.check(A.parseAlState(AL, notice, new Date('2026-10-10T15:00:00Z'))).leases;
let c = combine({ feed7: { leases: open14 }, report7: { sources: [row('alstate', true, 14)] }, now: new Date('2026-10-10T16:00:00Z') });
assert.equal(c.report.ok, true); assert.equal(c.feed.count, 14);
const card = c.feed.leases.find(l => l.id === 'alstate:25');
assert.deepEqual([card.kind, card.per, card.county, card.acres, card.price, card.priceLabel, card.auction.date, card.pricePerAcre], ['public', 'auction', 'Marion County', 640, 8250, "Minimum bid: $8,250.00 (first year's rent)", '2026-10-22', undefined]);
assert.match(card.note, /Sealed bid by email/);
// the day after the deadline the reader returns none: no "count fell" failure, nothing carried
let c2 = combine({ feed7: { leases: [] }, report7: { sources: [row('alstate', true, 0)] }, prev: c.feed, now: new Date('2026-10-23T12:00:00Z') });
assert.equal(c2.report.ok, true, JSON.stringify(c2.report.issues)); assert.equal(c2.feed.count, 0);
// a failed read after the deadline does not bring the closed tracts back; before the deadline it keeps them
c2 = combine({ feed7: { leases: [] }, report7: { sources: [row('alstate', false, 0, 'Error: timeout')] }, prev: c.feed, now: new Date('2026-10-12T12:00:00Z') });
assert.equal(c2.feed.count, 14); assert.equal(c2.report.ok, false);
let c3 = combine({ feed7: { leases: [] }, report7: { sources: [row('alstate', false, 0, 'Error: timeout')] }, prev: { ...c.feed, leases: c.feed.leases.map(l => ({ ...l, lastSeen: '2026-10-22T12:00:00.000Z' })) }, now: new Date('2026-10-23T12:00:00Z') });
assert.equal(c3.feed.count, 0);
// the drop guard still works for a round that is open: 14 -> 3 while bids are open is a failure
c3 = combine({ feed7: { leases: open14.slice(0, 3) }, report7: { sources: [row('alstate', true, 3)] }, prev: c.feed, now: new Date('2026-10-12T12:00:00Z') });
assert.equal(c3.report.ok, false); assert.match(c3.report.issues.join(), /alstate: count fell from 14 to 3/); assert.equal(c3.feed.count, 14);

// --- a browser error that spans several lines becomes one line, so the workflow can always publish and report it
c3 = combine({ orbisFeed: { leases: [] }, orbisReport: { sources: [{ id: 'bird', name: 'Bird Forestry', ok: false, count: 0, note: 'Error: page.waitForURL: Timeout 45000ms exceeded.\n=========================== logs ===========================\nwaiting for navigation until "load"\n============================================================' }] },
  feed7: { leases: [] }, report7: { sources: [row('forecon', false, 0, 'Error: page.goto: Timeout 45000ms exceeded.\nCall log:\n  - navigating')] }, now: new Date('2026-12-04T20:00:00Z') });
assert.deepEqual(c3.report.issues, ['bird: Error: page.waitForURL: Timeout 45000ms exceeded.', 'forecon: Error: page.goto: Timeout 45000ms exceeded. Call log: - navigating']);
assert.ok(!/\n/.test(c3.report.issues.join('; ')) && !/\n/.test(JSON.stringify(c3.feed.sources.map(x => x.problem)).replace(/\\n/g, '\n')));
// a platform lister that says it has nothing open is a good read of zero: its old lease leaves the feed
c3 = combine({ orbisFeed: { leases: [] }, orbisReport: { sources: [{ id: 'bird', name: 'Bird Forestry', ok: true, count: 0, note: 'The site says no properties are currently available.' }] },
  prev: { leases: [{ id: 'bird:167', sourceId: 'bird', state: 'LA', lastSeen: '2026-12-04T11:47:32.009Z' }], sources: [{ id: 'bird', name: 'Bird Forestry', count: 1 }] }, now: new Date('2026-12-04T23:00:00Z') });
assert.equal(c3.feed.count, 0); assert.equal(c3.report.ok, true); assert.deepEqual(c3.report.issues, ['bird: now shows no open leases']);

// --- listers with nothing open right now
const W = { page: /^Available Leases$/i, none: /^No Available Leases\.?$/i };
r = S.check(M.parseNoneOpen(src('westervelt', 'W'), 'About\nHunting Leases\nAvailable Leases\nNo Available Leases.\nInterested in our available leases? Fill out the form below.', W));
assert.equal(r.ok, true, r.problem); assert.equal(r.leases.length, 0); assert.match(r.seen, /No Available Leases/);
r = S.check(M.parseNoneOpen(src('westervelt', 'W'), 'About\nHunting Leases\nAvailable Leases\nPlaceholder Tract\n412 Acres\nPlaceholder County, AL', W));
assert.equal(r.ok, false); assert.match(r.problem, /Leases may be posted/);                      // listings appeared: flag it, never guess
r = S.check(M.parseNoneOpen(src('westervelt', 'W'), 'Access denied', W)); assert.equal(r.ok, false); assert.match(r.problem, /heading was not found/);
r = S.check(M.parseNoneOpen(src('steed', 'S'), 'Home\nPlaceholder Timber has the following tracts available for hunting lease. Contact us.\nNo Tracts available\nSign up below', { page: /tracts available for hunting lease/i, none: /^No Tracts available\.?$/i }));
assert.equal(r.ok, true, r.problem);
r = S.check(M.parseNoneOpen(src('flytimber', 'F'), 'CONTACT US\nLAND FOR LEASE\nPlaceholder text.\nAt this time, all lease options are full. You may put in a request.\nCONTACT US', { page: /^LAND FOR LEASE$/i, none: /all lease options are full/i }));
assert.equal(r.ok, true, r.problem);

// --- Reynolds: the empty table as it is today, then stand-in rows (the lister had none posted when this was written)
const RH = 'Hunting Leases Available\nLeases available as of 11/23/2026. Check back in daily.\n\t\t\nCounty, State\tAcres\tSec, Twn, Rng\tPer acre\tTotal lease/yr\tOvernight stay on property\tMaps\n';
const RF = '\nHunting lease per acre rate and total includes insurance.\n\nAnnual renewable Hunting leases begin June 15th, 2026\n';
const RY = src('reynolds', 'Reynolds Forestry');
r = S.check(M.parseReynolds(RY, RH + RF)); assert.equal(r.ok, true, r.problem); assert.equal(r.leases.length, 0);
r = S.check(M.parseReynolds(RY, RH + 'Placeholder, AR\t120\t12, 17S, 15W\t$8.50\t$1,020.00\tYes\tMap\nOther Place, Louisiana\t80.5\t3, 20N, 4W\t$9.00\t$724.50\tNo\tMap' + RF));
assert.equal(r.ok, true, r.problem); assert.deepEqual(r.leases.map(l => [l.county, l.state, l.acres, l.price, l.per]), [['Placeholder', 'AR', 120, 1020, 'year'], ['Other Place', 'LA', 80.5, 724.5, 'year']]);
r = S.check(M.parseReynolds(RY, RH + 'Placeholder, AR\t120\t12, 17S, 15W\t$8.50\t$1,020.00\tYes\tMap\nA row in some other shape' + RF)); assert.equal(r.ok, false); assert.match(r.problem, /read 1, page shows 2/);
r = S.check(M.parseReynolds(RY, 'Site under construction')); assert.equal(r.ok, false); assert.match(r.problem, /lease table not found/);
// --- RoyOMartin: the table as it stands today (one tract, price by phone), then a priced bow-only row
const ROM = 'Hunting Lease\nParish\nVernon\n-----Any----- \nSearch\nAvailable Hunting Leases\nTracts \nTract\tAcres\tTotal Cost\n(Includes Insurance)\tBow Only\tParish\tAction\tLease Now\n';
const RM = src('royomartin', 'RoyOMartin');
r = S.check(M.parseRoyOMartin(RM, ROM + '11720\t39\tCall for Details\tNo\tVernon\t\t')); assert.equal(r.ok, true, r.problem);
assert.deepEqual(r.leases.map(l => [l.id, l.acres, l.county, l.state, l.price, l.note]), [['royomartin:11720', 39, 'Vernon', 'LA', null, 'Price not posted; contact the lister.']]);
r = S.check(M.parseRoyOMartin(RM, ROM + '11720\t39\tCall for Details\tNo\tVernon\t\t\n20455\t212.5\t$2,340.00\tYes\tSt. Landry\t\t')); assert.equal(r.ok, true, r.problem);
assert.deepEqual([r.leases[1].acres, r.leases[1].price, r.leases[1].county, r.leases[1].note], [212.5, 2340, 'St. Landry', 'The total cost includes insurance. Bow hunting only.']);
r = S.check(M.parseRoyOMartin(RM, ROM)); assert.equal(r.ok, true, r.problem); assert.equal(r.leases.length, 0);            // table shown, no tracts
r = S.check(M.parseRoyOMartin(RM, ROM + 'something\telse')); assert.equal(r.ok, false); assert.match(r.problem, /read 0, page shows 1/);
r = S.check(M.parseRoyOMartin(RM, 'loading...')); assert.equal(r.ok, false); assert.match(r.problem, /table not found/);
c3 = combine({ feed7: { leases: S.check(M.parseRoyOMartin(RM, ROM + '11720\t39\tCall for Details\tNo\tVernon\t\t')).leases }, report7: { sources: [row('royomartin', true, 1)] }, now: new Date('2026-12-04T23:00:00Z') });
assert.deepEqual([c3.feed.leases[0].county, c3.feed.leases[0].kind, c3.feed.leases[0].per, c3.feed.leases[0].price], ['Vernon Parish', 'timber', null, null]);

// --- Four Rivers: the empty table as it stands today, then stand-in rows (none were posted when this was written)
const FH = 'HOME\nOUR LAND\nAvailable Leases\nTract Name\nAcres\nRate\nCounty\nState\nGeneral Info\nLink to map\n';
const FR = src('fourrivers', 'Four Rivers Land & Timber');
r = S.check(M.parseFourRivers(FR, FH + 'NO AVAILABLE LEASES\n---\n----\n----\n----\n---\nLink to map\n\nCHECK BACK LATER\n---\n---\n---\n---\n---\nLink to map\n\nAll Rights Reserved.')); assert.equal(r.ok, true, r.problem); assert.equal(r.leases.length, 0);
r = S.check(M.parseFourRivers(FR, FH + 'Placeholder Tract\n1,250\n$9.50\nTaylor\nFL\nPlaceholder info.\nLink to map\nOther Tract\n640\n$11\nClinch\nGeorgia\nLink to map\nAll Rights Reserved.')); assert.equal(r.ok, true, r.problem);
assert.deepEqual(r.leases.map(l => [l.name, l.acres, l.county, l.state, l.price]), [['Placeholder Tract', 1250, 'Taylor', 'FL', null], ['Other Tract', 640, 'Clinch', 'GA', null]]); assert.match(r.leases[0].note, /Rate listed: \$9\.50/);
r = S.check(M.parseFourRivers(FR, FH + 'Placeholder Tract\nabout a thousand\n$9.50\nTaylor\nFL\nLink to map\nAll Rights Reserved.')); assert.equal(r.ok, false); assert.match(r.problem, /read 0, page shows 1/);
r = S.check(M.parseFourRivers(FR, FH + 'All Rights Reserved.')); assert.equal(r.ok, false); assert.match(r.problem, /no rows at all/);
r = S.check(M.parseFourRivers(FR, 'Not found')); assert.equal(r.ok, false);
// --- Maryland lottery and RMS: nothing open today
r = S.check(M.parseNoneOpen(src('mdcfl', 'M'), 'Chesapeake Forest Lands\nChesapeake Forest 2026 Hunting Tract Lottery\nThank you for your interest. Unfortunately, no tracts are available in the lottery for 2026.\nPlease check back in August 2027.', { page: /Hunting Tract Lottery/i, none: /no tracts are available in the lottery/i })); assert.equal(r.ok, true, r.problem);
r = S.check(M.parseNoneOpen(src('mdcfl', 'M'), 'Chesapeake Forest Lands\nChesapeake Forest 2027 Hunting Tract Lottery\nThe following tracts are in this year\'s lottery.', { page: /Hunting Tract Lottery/i, none: /no tracts are available in the lottery/i })); assert.equal(r.ok, false);
r = S.check(M.parseNoneOpen(src('rms', 'R'), 'HUNTING & RECREATION\nState\nCounty\nHunting tracts coming soon\nSEARCH OUR LAND SALES', { page: /^HUNTING & RECREATION$/i, none: /^Hunting tracts coming soon\.?$/i })); assert.equal(r.ok, true, r.problem);
console.log('state lands, reynolds and none-open tests passed');
