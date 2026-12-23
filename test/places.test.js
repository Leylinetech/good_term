import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PbfWriter } from 'pbf';
import { EVERYDAY, everyday, inCanada, metres, rough, score, walk } from '../src/geo.js';
import { runJobs } from '../src/jobs.js';
import { addresses, createPlaces, withoutUnit } from '../src/places.js';
import { PLACE, market } from './people.js';

const HALL = { lat: 44.64612, lng: -63.57365 }, PIN = { lat: '44.646120', lng: '-63.573650' };
const town = (from, n = 12) => Array.from({ length: n }, (_, i) => ({ kind: i ? 'transit' : 'food', name: i ? 'Stop' : 'Corner <b>Grocer</b>', lat: from.lat + 0.001 + i / 1e4, lng: from.lng }));
const places = (more = {}) => ({ asked: [], async around(p) { this.asked.push(p); return town(p); }, async search() { return [{ address: '1 Real Street', area: 'Halifax', ...HALL, exact: true }]; }, ...more });

test('a rough area is the same for every address in it, and always covers the real spot', () => {
  for (const wide of [false, true]) for (const spot of [HALL, { lat: 49.2609, lng: -123.114 }, { lat: 68.35, lng: -133.7 }, { lat: 47.5615, lng: -52.7126 }]) {
    const r = rough(spot, wide); assert.ok(metres(spot, r) <= r.radius, 'inside the circle');
    for (const [a, b] of [[1, 1], [-1, 1], [0, -1]]) { const step = (wide ? 1 : 0.1) * 0.01, near = { lat: r.lat + a * step, lng: r.lng + b * step }; assert.deepEqual(rough(near, wide), r); }
  }
  assert.ok(inCanada(HALL)); for (const bad of [{ lat: 40.7, lng: -74 }, { lat: NaN, lng: -63 }, { lat: 44 }]) assert.ok(!inCanada(bad));
});
test('the living score counts everyday places within a short walk, and nothing about people', () => {
  assert.deepEqual([walk(0), walk(300), walk(310), walk(923), walk(930)], [5, 5, 10, 15, 20]);
  const { busy, closest } = everyday(town(HALL), HALL); assert.ok(busy); assert.deepEqual(score(closest), { kept: 2, total: 8 }); assert.equal(closest[0].name, 'Corner <b>Grocer</b>');
  assert.ok(!everyday(town(HALL, 3), HALL).busy); assert.deepEqual(score(everyday([], HALL).closest), { kept: 0, total: 8 });
  assert.ok(!Object.values(EVERYDAY).flatMap(([, k]) => k).some((k) => /school|worship|police|christian/.test(k)));
});
test('address answers are cleaned up, kept to the right province and put in order', () => {
  assert.deepEqual(['Unit 5, 10 Elm St', 'apt 3b 10 Elm St', '#4 - 10 Elm St', '5-10 Elm St', '10 Elm St', '10 Suite Lane'].map(withoutUnit), ['10 Elm St', '10 Elm St', '10 Elm St', '10 Elm St', '10 Elm St', '10 Suite Lane']);
  const at = { lat: 43.65, lng: -79.38 }, rows = [
    { key: 'locate', category: 'Street', name: '10 Elm Street, City Of Toronto, Ontario', province: 'Ontario', ...at }, { key: 'locate', category: 'Street', name: 'Elm Lane, Guelph, Ontario', province: 'Ontario', ...at },
    { key: 'locate', category: 'Street', name: '10 Elm Street, Halifax, Nova Scotia', province: 'Nova Scotia', ...at }, { key: 'locate', category: 'Lake', name: 'Elm Lake, Ontario', province: 'Ontario', ...at },
    { key: 'nominatim', name: 'Town Hall, 10, Elm Street, Old Town', province: '', lat: 43.6501, lng: -79.3801 }, { key: 'nominatim', name: '10', province: 'Ontario', ...at }, null, { name: 5 }];
  assert.deepEqual(addresses(rows, '10 elm', 'Ontario'), [{ address: '10 Elm Street', area: 'Old Town', lat: 43.6501, lng: -79.3801, exact: true }]);
  assert.deepEqual(addresses(rows, '99 elm', 'Ontario').map((r) => [r.address, r.area, r.exact]), [['10 Elm Street', 'Toronto', false], ['Elm Lane', 'Guelph', false]]);
});
test('nearby places are read from the open map', async () => {
  const w = new PbfWriter(), keys = ['subclass', 'name'], values = ['supermarket', 'Shop', 'place_of_worship', 'Somewhere'];
  w.writeMessage(3, (_, p) => {
    p.writeVarintField(15, 2); p.writeStringField(1, 'poi'); p.writeVarintField(5, 4096);
    for (const tags of [[0, 0, 1, 1], [0, 2, 1, 3]]) p.writeMessage(2, (t, q) => { q.writePackedVarint(2, t); q.writeVarintField(3, 1); q.writePackedVarint(4, [9, 4096, 4096]); }, tags);
    for (const k of keys) p.writeStringField(3, k); for (const v of values) p.writeMessage(4, (x, q) => q.writeStringField(1, x), v);
  }, null);
  const tile = w.finish(), urls = [], fetch = async (u) => { urls.push(String(u)); return /planet$/.test(u) ? Response.json({ tiles: ['https://map.test/{z}/{x}/{y}'] }) : new Response(tile); };
  const found = await createPlaces(fetch).around(HALL); assert.ok(found.length >= 1 && found.length === urls.length - 1, 'one shop in each square'); assert.ok(found.every((p) => p.kind === 'food' && p.name === 'Shop' && metres(p, HALL) < 5000));
  await assert.rejects(createPlaces(async () => new Response('', { status: 500 })).around(HALL), /answered 500/);
});
test('only people with a booked viewing ever get the real spot', async () => {
  const p = places(), s = await market({ places: p }), leaks = (t) => /44\.6461|63\.5736/.test(t), form = { ...PLACE, province: 'NS', area: 'Halifax', ...PIN };
  const place = (await s.dan.post('/listings/new', form)).to, ask = (await s.may.get(place)).text; assert.ok(!leaks(ask)); assert.match(ask, /Living score: 2 of 8/); assert.match(ask, /&#34;exact&#34;:null/); assert.match(ask, /Corner &#60;b&#62;Grocer/);
  assert.ok(p.asked.every((x) => x.lat !== HALL.lat && x.lng !== HALL.lng), 'even the map service is only asked about the rough area');
  for (const at of ['/listings', '/listings?province=NS', '/listings?near=44.65,-63.57', '/listings?near=44.6461,-63.5737']) assert.ok(!leaks((await s.may.get(at)).text.replaceAll('44.6461,-63.5737', '')), at);
  assert.ok(leaks((await s.dan.get(place)).text)); assert.ok(leaks((await s.dan.get(`${place}/edit`)).text)); assert.equal((await s.may.get(`${place}/edit`)).status, 404);
  const e = (await s.may.post(`${place}/ask`, { message: 'Hello there', ...s.times(2, 3) })).to; assert.ok(!leaks((await s.may.get(place)).text)); assert.ok(!leaks((await s.may.get(e)).text));
  await s.step(s.dan, e, 'accept', { slot: 0 }); assert.ok(leaks((await s.may.get(place)).text)); await s.step(s.may, e, 'withdraw'); assert.ok(!leaks((await s.may.get(place)).text), 'and it goes away again');
  await s.dan.post('/account/delete', { password: 'long enough 1' }); assert.equal(s.db.get('SELECT count(*) n FROM listing_spots').n, 0);
});
test('a quiet place, or one not looked up yet, gets a wide circle and no list of what is near', async () => {
  let up = false; const s = await market({ places: places({ async around(p) { if (!up) throw new Error('down'); return town(p, 3); } }) }), place = (await s.dan.post('/listings/new', { ...PLACE, ...PIN })).to, wide = /&#34;radius&#34;:3750/;
  let t = (await s.may.get(place)).text; assert.match(t, wide); assert.ok(!/Living score/.test(t)); up = true;
  await runJobs({ core: s.core, mailer: s.mailer, appUrl: '', places: { around: async (p) => town(p, 3) } }); assert.ok(s.db.get('SELECT nearby FROM listing_spots').nearby); t = (await s.may.get(place)).text; assert.match(t, wide); assert.ok(!/Living score|Grocer/.test(t));
  await s.dan.post(`${place}/edit`, { ...PLACE, ...PIN }); assert.ok(s.db.get('SELECT nearby FROM listing_spots').nearby, 'saving without moving the pin keeps what was found');
  assert.match((await s.dan.post(`${place}/edit`, { ...PLACE, lat: '40.7', lng: '-74' })).text, /outside Canada/); assert.equal((await s.dan.post(`${place}/edit`, { ...PLACE, lat: '', lng: '' })).status, 303); assert.equal(s.db.get('SELECT count(*) n FROM listing_spots').n, 0); assert.match((await s.dan.get(place)).text, /Put this place on the map/);
});
test('near me sorts by distance and skips what is far away or not on the map', async () => {
  const s = await market({ places: places() }), add = async (title, lat, lng) => s.dan.post('/listings/new', { ...PLACE, province: 'NS', title, lat, lng }); await add('Close by', '44.65', '-63.58'); await add('Dartmouth side', '44.67', '-63.50'); await add('Far off', '46.23', '-63.12');
  const t = (await s.may.get('/listings?near=44.65,-63.57')).text, cards = t.slice(t.indexOf('class="cards"')); assert.ok(cards.indexOf('Close by') < cards.indexOf('Dartmouth side')); assert.ok(!/Far off|Sunny/.test(t)); assert.match(t, /about 6 km away|about 5 km away/);
  for (const odd of ['x', '1,2', '44.65', '44.65,']) assert.match((await s.may.get(`/listings?near=${odd}`)).text, /Sunny/);
});
test('looking up an address needs an account, a province, and patience', async () => {
  const s = await market({ places: places() }), at = '/listings/find-address?province=NS&q=1+Real+Street'; assert.equal(JSON.parse((await s.dan.get(at)).text).found[0].address, '1 Real Street'); assert.equal((await s.person().get(at)).status, 303);
  assert.equal((await s.dan.get('/listings/find-address?province=NS&q=1')).text, '{"found":[]}'); let r; for (let i = 0; i < 41; i++) r = await s.dan.get(at); assert.equal(r.status, 429);
});
test('when address lookup is down, people can still list a place', async () => {
  const s = await market({ places: places({ search: async () => { throw new Error('down'); } }) }); assert.equal((await s.dan.get('/listings/find-address?province=NS&q=1+Real+Street')).status, 502); assert.equal((await s.dan.post('/listings/new', PLACE)).status, 303);
});
test('only pages with a map may reach the map service', async () => {
  const s = await market(), csp = async (p) => (await s.dan.get(p)).headers.get('content-security-policy'); assert.match(await csp('/listings'), /connect-src 'self' https:\/\/tiles\.openfreemap\.org;/); for (const p of ['/homes', '/account', s.place]) assert.match(await csp(p), /connect-src 'self';/);
  const worker = await s.app.request('https://goodterms.test/assets/maplibre-6.23.1/maplibre-gl-worker.mjs'); assert.match(worker.headers.get('content-security-policy') ?? '', /tiles\.openfreemap\.org/, 'the map is fetched by its worker, which follows its own rules');
});
