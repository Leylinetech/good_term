import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from '../src/jobs.js';
import { HABITS } from '../src/matching.js';
import { PLACE, URL_, market } from './people.js';

const NEED = { province: 'ON', areas: 'Toronto', max: '2400', beds: '1', move: '2027-02-01', needs: 'Heat' };
const LIVE = { plan: 'join', province: 'ON', areas: 'West End', share: '1200', move: '2027-02-01', smoking: 'none', pets: 'fine', nights: 'early', guests: 'some', tidy: 'weekly', about: '', agree: '1' };
const id = (path) => Number(path.split('/').pop()), bad = /undefined|\[object|NaN/;
const keys = (page) => [...page.matchAll(/name="key" value="(\d+)"/g)].map((m) => m[1]);
const chat = (page) => page.match(/\/matches\/roommates\/(\d+)"/)?.[1];
/** Two people who said yes to each other. */
async function met(s, more = {}) {
  const [a, b] = [await s.join('Ana'), await s.join('Bo')]; await a.post('/matches/roommates', LIVE); await b.post('/matches/roommates', { ...LIVE, ...more });
  await a.post('/matches/roommates/hello', { key: keys((await a.get('/matches/roommates')).text)[0] });
  const yes = (await b.get('/matches/roommates')).text.match(/\/matches\/roommates\/\d+\/yes/)[0], at = (await b.post(yes)).to; return { a, b, at };
}

test('a renter sees the places that fit, and why', async () => {
  const s = await market(), list = async (more) => { const r = await s.dan.post('/listings/new', { ...PLACE, title: 'Other', ...more }); assert.equal(r.status, 303, r.text); return r.to; };
  const dear = await list({ title: 'Bit dear', rent: '2500' }), far = await list({ title: 'Far too dear', rent: '4000' }), away = await list({ title: 'In Halifax', province: 'NS' }), late = await list({ title: 'Too late', available: '2027-06-01' });
  assert.match((await s.may.get('/matches')).text, /Tell us your budget/); assert.equal((await s.may.post('/matches/places', NEED)).to, '/matches/places');
  const page = (await s.may.get('/matches/places')).text, [fits, close] = page.split('One thing is off'); assert.doesNotMatch(page, bad); assert.ok(!page.includes('Hidden Lane'), 'the address stays hidden');
  assert.ok(fits.includes(s.place)); assert.match(fits, /Within your budget[^]*Ready around your date[^]*In an area you chose[^]*Has what you need/); assert.ok(close.includes(dear)); assert.match(close, /\$100 a month over your budget/);
  for (const x of [far, away, late]) assert.ok(!page.includes(`${x}"`), x);
  await s.may.post(`/matches${s.place.replace('listings', 'places')}/pass`); assert.ok(!(await s.may.get('/matches/places')).text.includes(`${s.place}"`), 'a place they passed on is gone');
  await s.may.post('/matches/places', { ...NEED, max: '4000', needs: 'Parking' }); assert.match((await s.may.get('/matches/places')).text, /Doesn&#39;t list: parking/);
  s.days(20); assert.ok((await s.may.get('/matches/places')).text.includes(`${dear}"`), 'a move-in date that has passed means now');
  s.days(9); await s.may.post('/login', { email: 'may@example.test', password: 'long enough 1' }); s.days(17); assert.match((await s.may.get('/matches/places')).text, /have expired/);
  for (const f of [{ max: '' }, { move: '2020-01-01' }, { province: 'QC' }, { beds: 'x' }, { areas: 'a' }]) assert.equal((await s.may.post('/matches/places', { ...NEED, ...f })).status, 400, JSON.stringify(f));
});

test('a landlord invites renters who fit without learning who they are', async () => {
  const s = await market(), eve = await s.join('Eve'), at = `/matches/renters/${id(s.place)}`;
  await s.may.post('/matches/places', { ...NEED, landlords: '1', alerts: '1' }); await eve.post('/matches/places', NEED);
  let page = (await s.dan.get('/matches/renters')).text; assert.match(page, /Fewer than 5/); assert.doesNotMatch(page, /\bMay\b|\bEve\b/); assert.doesNotMatch(page, bad);
  assert.equal((await s.dan.post(at, { note: 'Call 416 555 0100' })).status, 400); assert.equal((await s.dan.post(at, { note: 'No kids please' })).status, 400); assert.equal((await eve.post(at, { note: 'Mine' })).status, 400, 'only their own place');
  const r = await s.dan.post(at, { note: 'Come and see it' }); assert.equal(r.to, '/matches/renters'); page = (await s.dan.get('/matches/renters')).text; assert.doesNotMatch(page, /\bMay\b|\bEve\b/); assert.match(page, /Your invitation is on/);
  const mail = s.sent.filter((m) => /invited you/.test(m.subject)); assert.deepEqual(mail.map((m) => m.to), ['may@example.test'], 'only someone who asked for both'); assert.match(mail[0].body, /To stop these emails/); assert.ok(!mail[0].body.includes('Dan'));
  await s.dan.post(at, { note: 'Come and see it soon' }); assert.equal(s.sent.filter((m) => /invited you/.test(m.subject)).length, 1, 'one email for each place');
  assert.match((await s.may.get('/matches/places')).text, /Dan invited you:<\/b> Come and see it soon/); assert.match((await s.may.get('/homes')).text, /Listings \(1\)/); assert.doesNotMatch((await eve.get('/matches/places')).text, /invited you/);
  const late = await s.join('Lou'); await late.post('/matches/places', { ...NEED, landlords: '1' }); assert.match((await late.get('/matches/places')).text, /Dan invited you/, 'it also reaches people who come later');
  await s.dan.post(`${at}/stop`); assert.doesNotMatch((await late.get('/matches/places')).text, /invited you/);
  for (let i = 0; i < 3; i++) await (await s.join(`Pat${i}`)).post('/matches/places', { ...NEED, landlords: '1' });
  assert.match((await s.dan.get('/matches/renters')).text, /At least 5/); await s.ask(s.may); assert.match((await s.dan.get('/matches/renters')).text, /Fewer than 5/);
});

test('roommates stay nameless until both say yes', async () => {
  const s = await market(), [a, b, c] = [await s.join('Ana'), await s.join('Bo'), await s.join('Cy')];
  await a.post('/matches/roommates', LIVE); await b.post('/matches/roommates', { ...LIVE, nights: 'late', about: 'I cook a lot' }); await c.post('/matches/roommates', { ...LIVE, smoking: 'inside' });
  let page = (await a.get('/matches/roommates')).text; assert.doesNotMatch(page, bad); assert.doesNotMatch(page, /Bo|bo@|Smith/); assert.match(page, /I cook a lot/); assert.match(page, /You live alike[^]*Worth talking about[^]*quiet by midnight/); assert.equal(keys(page).length, 1, 'habits that can\'t work together are left out');
  const key = keys(page)[0]; await a.post('/matches/roommates/hello', { key }); assert.equal((await a.post('/matches/roommates/hello', { key })).status, 400); assert.ok(s.sent.some((m) => m.to === 'bo@example.test' && /said hello/.test(m.subject) && !/Ana/.test(m.body)));
  page = (await b.get('/matches/roommates')).text; assert.match(page, /Someone said hello/); assert.doesNotMatch(page, /Ana/); const pair = page.match(/roommates\/(\d+)\/yes/)[1];
  assert.equal((await a.post(`/matches/roommates/${pair}/yes`)).status, 400, 'nobody answers for the other person'); assert.equal((await c.post(`/matches/roommates/${pair}/yes`)).status, 400); assert.equal((await a.get(`/matches/roommates/${pair}`)).status, 404); assert.equal((await a.post(`/matches/roommates/${pair}/messages`, { body: 'x' })).status, 400);
  const at = (await b.post(`/matches/roommates/${pair}/yes`)).to; page = (await b.get(at)).text; assert.match(page, /You and Ana/); assert.doesNotMatch(page, /Smith|ana@/); assert.equal((await c.get(at)).status, 404); assert.equal((await c.get(`${at}/version`)).status, 404);
  await a.post(`${at}/messages`, { body: 'Hi <b>there</b>' }); assert.match((await b.get('/homes')).text, /Listings \(1\)/); assert.match((await b.get(at)).text, /Hi &#60;b&#62;there/); assert.doesNotMatch((await b.get('/homes')).text, /Listings \(1\)/);
  await b.post(`${at}/end`); assert.equal((await a.post(`${at}/messages`, { body: 'x' })).status, 400); assert.equal(keys((await a.get('/matches/roommates')).text).length, 0, 'never matched again');
});

test('a no stays quiet, even in the numbers', async () => {
  const s = await market(), [a, b] = [await s.join('Ana'), await s.join('Bo')]; for (const p of [a, b]) await p.post('/matches/roommates', LIVE);
  await a.post('/matches/roommates/hello', { key: keys((await a.get('/matches/roommates')).text)[0] }); const look = async () => (await a.get('/matches/roommates')).text, before = (await look(), await look()), mail = s.sent.length;
  await b.post(`/matches/roommates/${(await b.get('/matches/roommates')).text.match(/roommates\/(\d+)\/yes/)[1]}/no`); assert.equal(await look(), before); assert.equal(s.sent.length, mail);
  await a.post('/matches/roommates/stop'); await a.post('/matches/roommates', LIVE); assert.equal(keys(await look()).length, 0); assert.match(await look(), /You said hello to 1 person/);
  await b.post('/matches/roommates/stop'); await b.post('/matches/roommates', LIVE); assert.doesNotMatch((await b.get('/matches/roommates')).text, /Someone said hello/);
});

test('roommate answers keep out who someone is, and ways around the steps', async () => {
  const s = await market(), a = await s.join('Ana'), send = (f) => a.post('/matches/roommates', { ...LIVE, ...f });
  for (const f of [{ about: 'females only' }, { areas: 'women only' }, { about: 'text me 416 555 0100' }, { about: 'me@example.test' }, { areas: '' }, { tidy: 'x' }, { agree: '' }, { plan: 'room' }, { share: '-1' }, { province: 'QC' }]) assert.equal((await send(f)).status, 400, JSON.stringify(f));
  assert.equal((await send({ plan: 'room', allowed: '1' })).status, 303);
  // Nothing asked here may be about who someone is.
  assert.deepEqual(Object.keys(HABITS), ['smoking', 'pets', 'nights', 'guests', 'tidy']); assert.deepEqual(Object.keys(JSON.parse(s.db.get('SELECT data FROM roommate_cards').data)).sort(), ['about', 'areas', 'guests', 'move', 'nights', 'pets', 'plan', 'province', 'share', 'smoking', 'tidy']);
  const b = await s.join('Bo'); await b.post('/matches/roommates', { ...LIVE, plan: 'room', allowed: '1' }); assert.equal(keys((await a.get('/matches/roommates')).text).length, 0, 'two rooms don\'t match');
  await b.post('/matches/roommates', { ...LIVE, share: '1100' }); assert.equal(keys((await a.get('/matches/roommates')).text).length, 0, 'the room costs more than they can pay'); await b.post('/matches/roommates', LIVE); assert.equal(keys((await a.get('/matches/roommates')).text).length, 1);
});

test('two roommates see places that fit them both', async () => {
  const s = await market(), two = (await s.dan.post('/listings/new', { ...PLACE, title: 'Two bed', bedrooms: '2' })).to, { a, b, at } = await met(s);
  const page = (await a.get(at)).text; assert.ok(page.includes(`${two}"`)); assert.ok(!page.includes(`${s.place}"`)); assert.ok(!page.includes('Hidden Lane')); assert.doesNotMatch(page, bad);
  await b.post('/matches/roommates', { ...LIVE, share: '900' }); assert.ok(!(await a.get(at)).text.includes(`${two}"`));
});

test('a reported person can be removed from roommate matching', async () => {
  const s = await market({ moderator: 'mod@example.test' }), mod = await s.join('Mod'), { a, b, at } = await met(s); await b.post(`${at}/messages`, { body: 'Send me a deposit' });
  assert.equal((await a.post(`${at}/report`, { reason: 'x' })).status, 400); await a.post(`${at}/report`, { reason: 'It looks like a scam', note: 'Asked for money' }); assert.equal((await b.post(`${at}/messages`, { body: 'x' })).status, 400); assert.ok(s.sent.some((m) => m.to === 'mod@example.test'));
  assert.equal((await a.get('/reports')).status, 404); const page = (await mod.get('/reports')).text, go = page.match(/\/matches\/reports\/\d+\/\d+\/remove/)[0]; assert.match(page, /About Bo Smith[^]*Send me a deposit/);
  assert.equal((await b.post(go)).status, 404); assert.equal((await mod.post(go)).status, 303); assert.equal((await b.post('/matches/roommates', LIVE)).status, 400); assert.equal((await a.post('/matches/roommates', LIVE)).status, 303); assert.doesNotMatch((await mod.get('/reports')).text, /Bo Smith/);
});

test('emails about new places go only to people who asked, once a day', async () => {
  const s = await market(), eve = await s.join('Eve'), run = () => runJobs({ core: s.core, mailer: s.mailer, appUrl: URL_ }), got = () => s.sent.filter((m) => /New places that fit/.test(m.subject));
  await s.may.post('/matches/places', { ...NEED, alerts: '1' }); await eve.post('/matches/places', NEED); await run(); assert.equal(got().length, 0, 'nothing new yet');
  await s.dan.post('/listings/new', PLACE); await run(); await run(); assert.deepEqual(got().map((m) => m.to), ['may@example.test']); assert.match(got()[0].body, /A new place fits[^]*turn them off/);
  await s.dan.post('/listings/new', PLACE); await run(); assert.equal(got().length, 1); s.days(1); await run(); assert.equal(got().length, 2); s.days(1); await run(); assert.equal(got().length, 2);
});

test('matching details can be downloaded, and go when someone leaves', async () => {
  const s = await market(), { a, b, at } = await met(s); await a.post('/matches/places', NEED); await a.post(`/matches/places/${id(s.place)}/pass`); await a.post(`${at}/messages`, { body: 'Hello Bo' }); await s.dan.post(`/matches/renters/${id(s.place)}`, { note: '' });
  const data = JSON.parse((await a.get('/account/export')).text); assert.equal(data.place_needed.length, 1); assert.equal(data.roommate_answers.length, 1); assert.equal(data.roommate_messages_sent[0].body, 'Hello Bo'); assert.equal(data.places_passed.length, 1);
  await a.post(`${at}/report`, { reason: 'Something else' }); assert.equal((await a.post('/account/delete', { password: 'long enough 1' })).status, 303); assert.equal((await b.get(at)).status, 404);
  assert.equal((await s.dan.post('/account/delete', { password: 'long enough 1' })).status, 303); assert.equal((await b.post('/account/delete', { password: 'long enough 1' })).status, 303);
  for (const t of ['searches', 'listing_calls', 'listing_passes', 'roommate_cards', 'roommate_pairs', 'roommate_messages', 'roommate_reports', 'listings']) assert.equal(s.db.get(`SELECT count(*) n FROM ${t}`).n, 0, t);
});
