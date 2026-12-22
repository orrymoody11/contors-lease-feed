// Offline tests for more.mjs against placeholder copies of the page layouts (reader/fixtures).
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as M from './more.mjs';
import { check } from './sources.mjs';
import { fromOther } from './combine.mjs';
const F = (n) => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const src = (id, name, url) => ({ id, name, url });
const by = (r, id) => r.leases.find(l => l.id === id);

let r = check(M.parseAfm(src('afm', 'American Forest Management', 'u'), F('afm.txt')));
assert.equal(r.ok, true, r.problem); assert.equal(r.leases.length, 2); assert.deepEqual(r.skipped, ['100003 (Camp Lease)']);
assert.deepEqual(['state', 'county', 'acres', 'price'].map(k => by(r, 'afm:100001')[k]), ['PA', 'Cameron', 289.59, 3115.98]);
assert.deepEqual(['state', 'county', 'acres', 'price'].map(k => by(r, 'afm:100002')[k]), ['LA', 'Beauregard', 169.13, 1139.94]);
r = check(M.parseAfm(src('afm', 'AFM', 'u'), 'Available Properties\nLoading'));
assert.equal(r.ok, false);
const links = (n) => F(n).split('\n').filter(Boolean).map(l => ({ href: l.split('|')[0], text: l.split('|')[1] }));
r = check(M.parseBlueSky(src('bluesky', 'Blue Sky Real Estate', 'u'), F('bluesky.txt'), links('bluesky.links.txt')));
assert.equal(r.ok, true, r.problem); assert.equal(r.leases.length, 3);
assert.deepEqual(r.leases.map(l => [l.acres, l.county, l.state, l.url.split('/')[4]]), [[60, 'Clearfield', 'PA', 'huston-60'], [19.5, 'Clearfield', 'PA', 'huston-19'], [20, 'McKean', 'PA', 'lafayette-20']]);
r = check(M.parseBlueSky(src('bluesky', 'B', 'u'), F('bluesky.txt'), links('bluesky.links.txt').slice(1)));
assert.equal(r.ok, false);
assert.equal(M.parseBlueSkyDetail('ADDRESS:\nANNUAL FEE: $2,280 – payable to X'), 2280);
assert.equal(M.parseBlueSkyDetail('no fee here'), null);
// billing period comes from the term, never assumed
import('./combine.mjs').then(({ fromOrbis, fromOther }) => {
  const row = { id: 'campbell', name: 'Campbell Global' }, o = (term) => fromOrbis({ unit: 'X', acres: '20', place: 'Autauga County, AL', term, price: '$150' }, row).per;
  assert.equal(o('5/1/2025 to 5/31/2027'), 'term'); assert.equal(o('11/1/2026 to 6/30/2027'), 'term');
  assert.equal(o('7/1/2026 to 6/30/2027'), 'year'); assert.equal(o('8/14/2026 to 8/13/2027'), 'year'); assert.equal(o(null), null);
  const a = check(M.parseAfm(src('afm', 'American Forest Management', 'u'), F('afm.txt'))).leases[0];
  assert.equal(fromOther({ ...a, sourceId: 'afm' }).per, null);
  console.log('all new-reader tests passed');
});

// Red Rock Wildlife: only "Available" cards, county or "the <town> area"
{ const t = fs.readFileSync(new URL('./fixtures/redrock.txt', import.meta.url), 'utf8');
  const r = M.parseRedRock({ id: 'redrock', name: 'Red Rock Wildlife', url: 'https://redrockwildlife.com/hunting-leases/' }, t);
  assert.equal(r.leases.length, 2); assert.equal(r.expected, 2);
  const h = r.leases.find(l => l.acres === 320); assert.equal(h.state, 'KS'); assert.equal(h.place, 'the Horton area, Kansas'); assert.equal(h.county, null);
  const o = r.leases.find(l => l.acres === 73); assert.equal(o.state, 'MO'); assert.equal(o.county, 'Holt');
  const c = fromOther(h); assert.equal(c.county, 'the Horton area, Kansas'); assert.equal(fromOther(o).county, 'Holt County');
  // a status button that is not in a well-formed card makes the read fail instead of guessing
  assert.equal(M.parseRedRock({ id: 'redrock', name: 'R' }, t + '\nAvailable').expected, null); }

// Martin Ranch: only the current-year group; an old year reads as none
{ const t = fs.readFileSync(new URL('./fixtures/martin.txt', import.meta.url), 'utf8'), src = { id: 'martinranch', name: 'Martin Ranch Management', url: 'https://www.martinranch.com/leases/' };
  const r = M.parseMartinRanch(src, t, [], new Date('2026-11-26T00:00:00Z'));
  assert.equal(r.leases.length, 1); assert.equal(r.expected, 1); assert.equal(r.leases[0].acres, 1351); assert.equal(r.leases[0].place, 'the Rocksprings area, Texas');
  const old = M.parseMartinRanch(src, t, [], new Date('2027-07-01T00:00:00Z')); assert.equal(old.leases.length, 0); assert.equal(old.expected, 0); }
// Martin Ranch, Dec 2026 layout: one lease over many lines
{ const t = fs.readFileSync(new URL('./fixtures/martin2027.txt', import.meta.url), 'utf8'), src = { id: 'martinranch', name: 'Martin Ranch Management', url: 'https://www.martinranch.com/leases/' }, now = new Date('2026-12-22T00:00:00Z');
  const r = check(M.parseMartinRanch(src, t, [], now)); assert.equal(r.ok, true, r.problem); assert.equal(r.leases.length, 1);
  const x = fromOther(r.leases[0]); assert.deepEqual([x.acres, x.price, x.per, x.state, x.county, x.name], [1200, 45000, 'year', 'TX', 'the Del Rio area, Texas', 'Loma Seco']);
  assert.equal(x.note, 'High-fenced ranch. No bowhunting. Adults only.');
  const two = t.replace('** The following leases are samples', 'Comstock 900 Acre Hunting Lease\nAcreage: 900\nLocation: Comstock, TX\nPrice: $9,000/year\n** The following leases are samples');
  const r2 = check(M.parseMartinRanch(src, two, [], now)); assert.equal(r2.ok, true, r2.problem); assert.deepEqual(r2.leases.map(l => l.acres), [1200, 900]);
  assert.equal(check(M.parseMartinRanch(src, two.replace('Acreage: 900\n', ''), [], now)).ok, false);
  assert.equal(check(M.parseMartinRanch(src, t.replace('Acreage: 1200', 'Acreage: 2100'), [], now)).ok, false); }
console.log('red rock and martin ranch tests passed');

// Shared page loader (pageload.mjs): pages merge by id; a stamped picture drops only the lease its card names
{ const P = await import('./pageload.mjs');
  const blk = (id, st, co, type) => `Property ID:${id}\n\nCounty: ${co}\nState: ${st}\nDistrict: X\nNumber of Tracts:1\n\n100.5 Acres / $1,000.00\nLease Type\n\n${type}\nView Details\n`;
  const s = { id: 'afm', name: 'American Forest Management', url: 'u' };
  // AFM's own Lease Type: permits are not leases
  const one = M.parseAfm(s, blk(1, 'Louisiana', 'Beauregard', 'Hunt Lease') + blk(2, 'Washington', 'Pacific', 'Hunt Permit - Drive-in'));
  assert.equal(one.leases.length, 1); assert.deepEqual(one.skipped, ['2 (Hunt Permit - Drive-in)']);
  // two pages, overlapping by one property
  const p1 = blk(1, 'Louisiana', 'Beauregard', 'Hunt Lease') + blk(3, 'Washington', 'Whatcom', 'Hunt Lease');
  const p2 = blk(3, 'Washington', 'Whatcom', 'Hunt Lease') + blk(4, 'New York', 'Cattaraugus', 'Hunt Lease');
  const m = check(P.parsePages(t => M.parseAfm(s, t), [p1, p2]));
  assert.equal(m.ok, true, m.problem); assert.deepEqual(m.leases.map(l => l.id).sort(), ['afm:1', 'afm:3', 'afm:4']);
  // a page that fails its own count fails the whole read
  const p2bad = blk(3, 'Washington', 'Whatcom', 'Hunt Lease') + blk(4, 'New York', 'Cattaraugus', 'Hunt Lease').replace('100.5 Acres / $1,000.00', 'garbled');
  const bad = check(P.parsePages(t => M.parseAfm(s, t), [p1, p2bad]));
  assert.equal(bad.ok, false);
  // stamp matching: acres AND one more detail of that lease
  const mr = { id: 'martinranch:rocksprings-1-351-acre-hunting-lease', acres: 1351, place: 'the Rocksprings area, Texas', state: 'TX' };
  assert.equal(P.cardIsLease('Rocksprings 1,351 Acre Hunting Lease', mr), true);
  assert.equal(P.cardIsLease('Carta Valley 1,351 Acre Hunting Lease', mr), false);   // same acres, other place
  assert.equal(P.cardIsLease('Rocksprings 3,000 Acre Easy Access', mr), false);      // same place, other acres
  assert.equal(P.cardIsLease('Rocksprings 11,351 Acre Ranch', mr), false);           // 1,351 inside a bigger number
  assert.equal(P.cardIsLease('Metal Heavy Duty, No Hunting Sign - 5pack', { id: 'ushunts:x', acres: 560, county: 'Hughes' }), false);
  const r = check(P.soldFilter({ leases: [mr, { id: 'martinranch:other', acres: 2000, place: 'the Carta Valley area, Texas', state: 'TX' }], expected: 2, skipped: [] },
    [{ card: 'Rocksprings 1,351 Acre Hunting Lease', word: 'SOLD' }]));
  assert.equal(r.ok, true, r.problem); assert.deepEqual(r.leases.map(l => l.id), ['martinranch:other']);
  assert.deepEqual(r.skipped, ['martinranch:rocksprings-1-351-acre-hunting-lease (picture marked SOLD)']);
  // no stamps: nothing changes
  assert.equal(P.soldFilter({ leases: [mr], expected: 1 }, []).leases.length, 1);
  assert.ok(P.STAMP.test('SOLD!') && P.STAMP.test('LEASED BY') && !P.STAMP.test('Hunting Lease') && !P.STAMP.test('soldier creek')); }
console.log('page loader tests passed');

// Hull Forest Products: only "Available" rows; a row that stops parsing fails the read
{ const h = { id: 'hull', name: 'Hull Forest Products', url: 'u' }, t = fs.readFileSync(new URL('./fixtures/hull.txt', import.meta.url), 'utf8');
  const r = check(M.parseHull(h, t)); assert.equal(r.ok, true, r.problem);
  assert.deepEqual(r.leases.map(l => { const x = fromOther(l); return [x.name, x.acres, x.county, x.state, x.price, x.kind]; }), [
    ['Valley Stream Forest / Arnold Roach Tract', 213, 'the Granville area, Massachusetts', 'MA', null, 'timber'], ['Mica Mill Forest Lafond Tract', 90, 'the Chester area, Massachusetts', 'MA', null, 'timber']]);
  assert.equal(check(M.parseHull(h, t.replace('\t90\t', '\tninety\t'))).ok, false);
  assert.equal(check(M.parseHull(h, 'Lease Properties')).ok, false);
  // hard spaces or a line break inside a cell, and an unusual row above, do not lose a lease
  for (const [x, y] of [['\t90\t', '\t90\u00a0\t'], ['\t213\t', '\t\u00a0213\n\t'], ['\tAvailable\n', '\t\u00a0Available\u00a0\n'], ['\t\t\t\t\n', '\u00a0\t\u00a0\t\u00a0\t\u00a0\t\u00a0\n']]) {
    assert.ok(t.includes(x)); const q = check(M.parseHull(h, t.replace(x, y))); assert.equal(q.ok, true, JSON.stringify(y) + q.problem); assert.deepEqual(q.leases.map(l => l.acres), [213, 90]); }
  const none = check(M.parseHull(h, t.replace(/\tAvailable/g, '\tLeased'))); assert.equal(none.ok, true); assert.equal(none.leases.length, 0);
  const tu = (x) => check(M.parseNoneOpen({ id: 'timberlandsunlimited', name: 'T', url: 'u' }, x, { page: /^HUNTING LEASES$/i, none: /no hunting leases available at this time/i }));
  assert.equal(tu('HUNTING LEASES\nThere are no hunting leases available at this time.\nPlease check back later.').ok, true); assert.equal(tu('HUNTING LEASES\n120 acres').ok, false); }
{ const n = (x, page, none) => check(M.parseNoneOpen({ id: 'n', name: 'N', url: 'u' }, x, { page, none })).ok;
  assert.equal(n('Hunting Leases\nLands Available for Lease.\nWe Currently Do Not Have Any\nHunting Properties For Lease', /^Hunting Leases$/i, /currently do not have any/i), true);
  assert.equal(n('Hunting and Farming Leases\nAvailable Leases\nThere are no available leases at this time.', /^Hunting and Farming Leases$/i, /no available leases at this time/i), true);
  assert.equal(n('Hunting and Farming Leases\nAvailable Leases\nFranklin Parish 223 acres', /^Hunting and Farming Leases$/i, /no available leases at this time/i), false); }
console.log('hull and timberlands unlimited tests passed');
