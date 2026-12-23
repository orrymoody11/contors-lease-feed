// Offline test of the feed combiner and its guards.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { combine, readOwner } from './combine.mjs';
const T0 = new Date('2026-11-25T12:00:00Z'), T1 = new Date('2026-11-26T00:00:00Z'), T5 = new Date('2026-11-30T00:00:00Z');
const orbisReport = (ok = true, n = 5) => ({ fatal: null, sources: [{ id: 'premier', name: 'Premier Hunting Leases', ok, count: n }, { id: 'kingwood', name: 'Kingwood Forestry', ok: true, count: 2 }, { id: 'bird', name: 'Bird Forestry', ok: true, count: 1 }] });
const prem = (n) => Array.from({ length: n }, (_, i) => ({ source: 'Premier Hunting Leases', unit: 'P' + i, acres: String(40 + i), place: 'Perquimans County, NC', term: '7/1/2026 to 6/30/2027', price: '$500.00' }));
const orbisFeed = (n = 5) => ({ leases: [...prem(n),
  { source: 'Kingwood Forestry', unit: 'MC-AR-3043-01', acres: '71', place: 'Ashley County, AR', term: '6/15/2026 to 6/14/2027', price: '$475.70' },
  { source: 'Kingwood Forestry', unit: 'MC-AR-3081-01', acres: '3', place: 'Ashley County, AR', term: '6/15/2026 to 6/14/2027', price: '$40.00' },
  { source: 'Kingwood Forestry', unit: 'K-ACC', acres: '20', place: 'Ashley County, AR', term: '6/15/2026 to 6/14/2027', price: '$200.00', ownAccess: true },
  { source: 'Bird Forestry', unit: '167', acres: '80', place: 'Bienville County, LA', term: '8/1/2026 to 7/31/2027', price: '$919.60' }] });
const feed7 = { leases: [
  { id: 'afoa:9-2-2026-tishomingo-80', sourceId: 'afoa', source: "Alabama Forest Owners' Association", url: 'https://afoa.org/hunt/', state: 'MS', county: 'Tishomingo', acres: 80, price: 493, priceText: '$493 /season including insurance', per: 'season', posted: '2026-09-02', note: 'Posted by Growing Assets.' },
  { id: 'growingassets:UNT05', sourceId: 'growingassets', source: 'Growing Assets', url: 'https://x/UNT05.pdf', name: 'Tract UNT05', state: 'MS', county: 'Tishomingo', acres: 80, price: 400, priceText: '$5.00/acre+insurance', per: 'year (per-acre rate)', term: '3 years' },
  { id: 'nebraska:loup', sourceId: 'nebraska', source: 'Nebraska Board of Educational Lands and Funds', url: 'u', state: 'NE', county: 'Loup', acres: null, price: 26048.68, priceText: '2027 rent listed', per: 'year', auction: { date: '2026-12-02' } },
  { id: 'larson:x', sourceId: 'larson', source: 'Larson & McGowin', url: 'u', state: 'NC', county: 'Greene', acres: 51, price: 431.46, per: 'year', term: 'July 1, 2026 thru June 30, 2027' },
  { id: 'bullcreek:88', sourceId: 'bullcreek', source: 'Bull Creek Leasing', url: 'u', state: 'LA', county: 'Caddo', acres: 88.5, price: 2700, per: 'year', lat: 32.9, lng: -94 }] };
const report7 = { fatal: null, sources: [{ id: 'larson', ok: true, count: 1 }, { id: 'afoa', ok: true, count: 1 }, { id: 'growingassets', ok: true, count: 1 }, { id: 'nebraska', ok: true, count: 1 }, { id: 'bullcreek', ok: true, count: 1 }] };

// first run
let { feed, report } = combine({ orbisFeed: orbisFeed(), orbisReport: orbisReport(), feed7, report7, prev: null, now: T0 });
assert.equal(report.ok, true, report.issues.join());
const id = (x) => feed.leases.find(l => l.id === x);
assert.ok(!id('kingwood:MC-AR-3081-01'), 'under 10 acres left out'); assert.ok(report.leftOutSmall[0].startsWith('kingwood:MC-AR-3081-01'));
assert.ok(!id('afoa:9-2-2026-tishomingo-80'), 'aggregator copy dropped'); assert.ok(id('growingassets:UNT05'));
assert.ok(id('nebraska:loup'), 'auction kept without acres'); assert.equal(id('nebraska:loup').per, 'auction');
assert.equal(id('bird:167').county, 'Bienville Parish'); assert.equal(id('bird:167').term, 'August 1, 2026 to July 31, 2027');
assert.equal(id('bullcreek:88').county, 'Caddo Parish'); assert.equal(id('premier:P0').county, 'Perquimans County');
assert.equal(id('growingassets:UNT05').pricePerAcre, 5); assert.equal(id('kingwood:MC-AR-3043-01').pricePerAcre, 6.7);
assert.match(id('kingwood:K-ACC').note, /^The lister says you must arrange your own access\./); assert.doesNotMatch(id('kingwood:MC-AR-3043-01').note, /access/);
assert.equal(feed.count, 5 + 2 + 1 + 1 + 1 + 1 + 1); assert.deepEqual(feed.states, ['AR', 'LA', 'MS', 'NC', 'NE']);
assert.equal(id('larson:x').term, 'July 1, 2026 to June 30, 2027');
assert.ok(feed.leases.every(l => l.firstSeen === T0.toISOString() && l.lastSeen === T0.toISOString()));
const first = feed;

// second run: Premier fails -> its 5 listings are kept with their old date; others refresh, firstSeen kept
({ feed, report } = combine({ orbisFeed: { leases: orbisFeed().leases.filter(l => !/Premier/.test(l.source)) }, orbisReport: orbisReport(false, 0), feed7, report7, prev: first, now: T1 }));
assert.equal(report.ok, false); assert.match(report.issues.join(), /premier/);
assert.equal(feed.leases.filter(l => l.sourceId === 'premier').length, 5);
assert.equal(feed.leases.find(l => l.sourceId === 'premier').lastSeen, T0.toISOString());
assert.equal(feed.leases.find(l => l.sourceId === 'bird').firstSeen, T0.toISOString()); assert.equal(feed.leases.find(l => l.sourceId === 'bird').lastSeen, T1.toISOString());
assert.equal(feed.sources.find(s => s.id === 'premier').lastGood, T0.toISOString());

// a sudden drop (5 -> 1) is treated as a failure, so the old 5 stay
({ feed, report } = combine({ orbisFeed: orbisFeed(1), orbisReport: orbisReport(true, 1), feed7, report7, prev: first, now: T1 }));
assert.equal(feed.leases.filter(l => l.sourceId === 'premier').length, 5); assert.match(report.issues.join(), /premier: count fell from 5 to 1/);

// a source that keeps failing drops off after 3 days
({ feed, report } = combine({ orbisFeed: { leases: [] }, orbisReport: orbisReport(false, 0), feed7, report7, prev: first, now: T5 }));
assert.equal(feed.leases.filter(l => l.sourceId === 'premier').length, 0);

// a reader that vanished from the run entirely is a failure, not "zero leases"
({ feed, report } = combine({ orbisFeed: orbisFeed(), orbisReport: orbisReport(), feed7: { leases: [] }, report7: { sources: [] }, prev: first, now: T1 }));
assert.match(report.issues.join(), /bullcreek: not in this run/); assert.ok(feed.leases.find(l => l.sourceId === 'bullcreek'));
// a retired source leaves at once: no carried listings, no failure alert
{ const withTir = { ...first, leases: [...first.leases, { ...first.leases[0], id: 'tir:X', sourceId: 'tir', source: 'TIR' }], sources: [...first.sources, { id: 'tir', name: 'TIR', ok: true, count: 1 }] };
  ({ feed, report } = combine({ orbisFeed: orbisFeed(), orbisReport: orbisReport(), feed7, report7, prev: withTir, now: T1 }));
  assert.equal(feed.leases.filter(l => l.sourceId === 'tir').length, 0); assert.ok(!feed.sources.find(s => s.id === 'tir')); assert.doesNotMatch(report.issues.join(), /tir/); }

// ---- owner-listed leases (reader/owner.json) ----
{ const row = (o = {}) => ({ id: 'island-ky', name: 'Some Island', state: 'KY', county: 'Crittenden', acres: 170, price: 8000, per: 'year', game: 'Waterfowl', note: 'Waterfowl only.', url: 'https://example.org/ad/1', lat: 37.45, lng: -88.2, added: '2026-11-25', expires: '2026-12-25', email: 'owner@example.org', phone: '555-0100', ...o });
  const base = { orbisFeed: orbisFeed(), orbisReport: orbisReport(), feed7, report7 };
  // not in use (no file): nothing changes, no owner source
  ({ feed, report } = combine({ ...base, prev: null, now: T0 }));
  assert.ok(!feed.sources.find(s => s.id === 'owner')); assert.ok(!('ownerEnded' in report));
  // one good entry
  ({ feed, report } = combine({ ...base, owner: { leases: [row()] }, prev: null, now: T0 }));
  const o = id('owner:island-ky'); assert.ok(o, 'owner lease is in the feed'); assert.equal(report.ok, true, report.issues.join());
  assert.deepEqual(o, { id: 'owner:island-ky', sourceId: 'owner', source: 'Private owner', kind: 'market', url: 'https://example.org/ad/1', unit: 'island-ky', name: 'Some Island', state: 'KY', county: 'Crittenden County',
    acres: 170, price: 8000, per: 'year', term: null, note: 'Waterfowl only.', game: 'Waterfowl', lat: 37.45, lng: -88.2, firstSeen: T0.toISOString(), lastSeen: T0.toISOString(), pricePerAcre: 47.06 });
  assert.ok(!JSON.stringify(feed).includes('owner@example.org') && !JSON.stringify(feed).includes('555-0100'), 'contact details never reach the feed');
  assert.deepEqual(feed.sources.find(s => s.id === 'owner'), { id: 'owner', name: 'Private owner', ok: true, count: 1, lastGood: T0.toISOString(), problem: null });
  assert.ok(feed.states.includes('KY')); assert.equal(feed.count, 13);
  const withOwner = feed;
  // next run keeps the first-seen date
  ({ feed, report } = combine({ ...base, owner: { leases: [row()] }, prev: withOwner, now: T1 }));
  assert.equal(id('owner:island-ky').firstSeen, T0.toISOString()); assert.equal(id('owner:island-ky').lastSeen, T1.toISOString());
  // taken down on purpose: gone at once, no alert, nothing carried over
  ({ feed, report } = combine({ ...base, owner: { leases: [] }, prev: withOwner, now: T1 }));
  assert.ok(!id('owner:island-ky')); assert.equal(report.ok, true, report.issues.join()); assert.doesNotMatch(report.issues.join(), /owner/);
  { const many = { leases: [1, 2, 3, 4, 5, 6].map(n => row({ id: 'x' + n, acres: 100 + n })) };
    const r1 = combine({ ...base, owner: many, prev: null, now: T0 });
    const r2 = combine({ ...base, owner: { leases: many.leases.slice(0, 1) }, prev: r1.feed, now: T1 });
    assert.equal(r2.feed.leases.filter(l => l.sourceId === 'owner').length, 1, 'removing most owner listings is not treated as a broken source'); assert.equal(r2.report.ok, true); }
  // past its end date: left out and noted. Last day: still shown. Close to the end: flagged
  ({ feed, report } = combine({ ...base, owner: { leases: [row({ expires: '2026-11-24' })] }, prev: withOwner, now: T0 }));
  assert.ok(!id('owner:island-ky')); assert.deepEqual(report.ownerEnded, ['owner:island-ky (ended 2026-11-24)']); assert.equal(report.ok, true);
  ({ feed, report } = combine({ ...base, owner: { leases: [row({ expires: '2026-11-25' })] }, prev: null, now: T0 }));
  assert.ok(id('owner:island-ky'), 'shown through its last day'); assert.match(report.issues.join(), /ending soon: owner:island-ky \(0 days left\)/);
  ({ feed, report } = combine({ ...base, owner: { leases: [row({ expires: '2026-12-01' })] }, prev: null, now: T0 }));
  assert.doesNotMatch(report.issues.join(), /ending soon/);
  // a wrong field leaves that one entry out, keeps the good ones, and raises the alert
  for (const [bad, why] of [[{ state: 'Kentucky' }, 'state'], [{ acres: '170' }, 'acres'], [{ acres: 0 }, 'acres'], [{ url: 'http://example.org/x' }, 'url'], [{ url: 'javascript:alert(1)' }, 'url'], [{ url: 'https://a.b/"><script>' }, 'url'],
    [{ expires: 'soon' }, 'expires'], [{ expires: undefined }, 'expires'], [{ id: 'Bad Id' }, 'id'], [{ county: '' }, 'county'], [{ price: '8000' }, 'price'], [{ price: -5 }, 'price'], [{ per: 'week' }, 'per'], [{ lat: 37.4, lng: undefined }, 'lat/lng'], [{ lat: 137, lng: -88 }, 'lat/lng']]) {
    ({ feed, report } = combine({ ...base, owner: { leases: [row({ id: 'good-one', acres: 60 }), row(bad)] }, prev: null, now: T0 }));
    assert.ok(id('owner:good-one'), 'good entry kept: ' + why); assert.equal(feed.leases.filter(l => l.sourceId === 'owner').length, 1, why); assert.equal(report.ok, false, why);
    assert.match(report.issues.join(), new RegExp('owner: entry left out, check its ' + why.replace('/', '\\/')), why); }
  ({ feed, report } = combine({ ...base, owner: { leases: [row(), row()] }, prev: null, now: T0 }));
  assert.equal(feed.leases.filter(l => l.sourceId === 'owner').length, 1); assert.match(report.issues.join(), /id used twice/);
  ({ feed, report } = combine({ ...base, owner: { leases: [null, 'x', row()] }, prev: null, now: T0 })); assert.ok(id('owner:island-ky')); assert.equal(report.ok, false);
  ({ feed, report } = combine({ ...base, owner: { leases: [row({ id: 'a\nb: c=d' })] }, prev: null, now: T0 })); assert.ok(!/[\n=]/.test(report.issues.join('; ')), 'a bad id cannot break the alert line');
  // no price given: says so, claims no billing period
  ({ feed, report } = combine({ ...base, owner: { leases: [row({ price: null, note: undefined })] }, prev: null, now: T0 }));
  assert.equal(id('owner:island-ky').price, null); assert.equal(id('owner:island-ky').per, null); assert.equal(id('owner:island-ky').note, 'Price not posted; contact the lister.'); assert.ok(!('pricePerAcre' in id('owner:island-ky')));
  // optional fields can be absent; Louisiana still gets "Parish"
  ({ feed, report } = combine({ ...base, owner: { leases: [row({ state: 'LA', county: 'Caddo', name: undefined, game: undefined, lat: undefined, lng: undefined, per: undefined })] }, prev: null, now: T0 }));
  assert.equal(id('owner:island-ky').county, 'Caddo Parish'); assert.equal(id('owner:island-ky').name, null); assert.ok(!('game' in id('owner:island-ky')) && !('lat' in id('owner:island-ky'))); assert.equal(id('owner:island-ky').per, null);
  // under 10 acres is left out like any other lease
  ({ feed, report } = combine({ ...base, owner: { leases: [row({ acres: 6 })] }, prev: null, now: T0 })); assert.ok(!id('owner:island-ky')); assert.match(report.leftOutSmall.join(), /owner:island-ky/);
  // unreadable file: alert, and the last good owner listings stay for now
  for (const broken of [null, {}, { leases: 'x' }, []]) {
    ({ feed, report } = combine({ ...base, owner: broken, prev: withOwner, now: T1 }));
    assert.ok(id('owner:island-ky'), 'kept while the file is broken'); assert.equal(report.ok, false); assert.match(report.issues.join(), /owner: owner\.json could not be read/); }
  ({ feed, report } = combine({ ...base, owner: null, prev: withOwner, now: T5 })); assert.ok(!id('owner:island-ky'), 'dropped after 3 days of a broken file');
  // the other sources are untouched by all of this
  { const a = combine({ ...base, prev: null, now: T0 }).feed, b = combine({ ...base, owner: { leases: [row()] }, prev: null, now: T0 }).feed;
    assert.deepEqual(b.leases.filter(l => l.sourceId !== 'owner'), a.leases); assert.deepEqual(b.sources.filter(s => s.id !== 'owner'), a.sources); }
  // the real file in this repository is valid as it stands
  { const real = JSON.parse(fs.readFileSync(new URL('./owner.json', import.meta.url), 'utf8')); const r = readOwner(real, new Date(0));
    assert.deepEqual(r.bad, [], 'reader/owner.json has a bad entry: ' + r.bad.join('; ')); assert.equal(r.leases.length, real.leases.length);
    for (const l of r.leases) assert.ok(!/@|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/.test(JSON.stringify(l)), 'no email or phone in an owner listing: ' + l.id); }
}
// a paused source (Maryland, until its August lottery): listed, no leases, no alert; read again from that date
{ const S = await import('./sources.mjs'), md = { id: 'mdcfl', name: 'Maryland Chesapeake Forest Lands', url: 'x', pausedUntil: '2027-08-01' };
  assert.equal(S.isPaused(md, new Date('2027-07-31T23:00:00Z')), true); assert.equal(S.isPaused(md, new Date('2027-08-01T00:00:00Z')), false); assert.equal(S.isPaused({ id: 'x' }), false);
  const p = S.pausedResult(md), row = { id: p.id, name: p.name, ok: p.ok, count: p.leases.length, problem: null, pausedUntil: p.pausedUntil };
  const before = { version: 1, leases: [], sources: [{ id: 'mdcfl', name: md.name, ok: false, count: 0, lastGood: '2026-12-01T00:00:00.000Z', problem: 'HTTP 403' }] };
  const { feed, report } = combine({ orbisFeed: { leases: [] }, orbisReport: { sources: [] }, feed7: { leases: [] }, report7: { sources: [row] }, prev: before, now: T0 });
  assert.deepEqual(feed.sources, [{ id: 'mdcfl', name: md.name, ok: true, count: 0, lastGood: '2026-12-01T00:00:00.000Z', problem: null, pausedUntil: '2027-08-01' }]);
  assert.equal(report.ok, true); assert.deepEqual(report.issues, []); }
console.log('all combine tests passed');
