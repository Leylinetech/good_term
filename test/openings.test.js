import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from '../src/jobs.js';
import { PLACE, URL_, market } from './people.js';

const OPEN = { share: '900', on_lease: 'yes', note: 'Sunny kitchen, quiet on weeknights', days: '14' }, bad = /undefined|\[object|NaN/;
/** Dan and May have agreed on the place. With `shown`, both also agreed to show the opening. */
async function agreed(options, { shown = true, more = {} } = {}) {
  const s = await market(options), at = await s.ask(s.may); await s.step(s.dan, at, 'accept', { slot: 0 }); await s.step(s.dan, at, 'rent', { rent: '2200', rent_day: '1' }); await s.step(s.may, at, 'agree');
  const open = `${at}/opening`, seq = () => s.db.get('SELECT seq FROM openings').seq, yes = () => s.dan.post(`${open}/yes`, { seq: seq() });
  if (shown) { assert.equal((await s.may.post(open, { ...OPEN, ...more })).status, 303); assert.equal((await yes()).status, 303); }
  const want = async (p, message = 'Hi, is it still open?') => (await p.post(`${s.place}/roommate`, { message })).to; return { ...s, at, open, yes, seq, want };
}

test('an opening shows only once the renter and the landlord both agree', async () => {
  const s = await market(), eve = await s.join('Eve'), at = await s.ask(s.may), open = `${at}/opening`; await s.step(s.dan, at, 'accept', { slot: 0 });
  assert.equal((await s.may.post(open, OPEN)).status, 400, 'not before there is a deal'); await s.step(s.dan, at, 'rent', { rent: '2200', rent_day: '1' }); assert.equal((await s.may.post(open, OPEN)).status, 400); await s.step(s.may, at, 'agree');
  assert.ok(!(await eve.get('/listings')).text.includes(`${s.place}"`)); assert.match((await s.may.get(at)).text, /The whole place, or a roommate\?[^]*don&#39;t need to do anything|The whole place, or a roommate\?[^]*don't need to do anything/); assert.doesNotMatch((await s.dan.get(at)).text, /or a roommate\?/);
  assert.equal((await s.dan.post(open, OPEN)).status, 400, 'the renter starts it'); assert.equal((await eve.post(open, OPEN)).status, 400);
  for (const f of [{ share: '' }, { share: '9000' }, { on_lease: '' }, { days: '' }, { days: '365' }, { note: 'females only' }, { note: 'text 416 555 0100' }]) assert.equal((await s.may.post(open, { ...OPEN, ...f })).status, 400, JSON.stringify(f));
  await s.may.post(open, OPEN); assert.ok(!(await eve.get('/listings')).text.includes(`${s.place}"`), 'not before the landlord agrees'); assert.equal((await eve.get(s.place)).status, 404); assert.match((await s.dan.get('/homes')).text, /Your renter is looking/); assert.match((await s.dan.get('/homes')).text, /My homes, 2 waiting on you/);
  const page = (await s.dan.get(at)).text; assert.match(page, /May is looking for a roommate[^]*\$900[^]*2 weeks, once you agree/); assert.doesNotMatch(page, bad); assert.equal((await s.may.post(`${open}/yes`, { seq: 1 })).status, 400, 'a renter can\'t agree for the landlord');
  await s.may.post(open, { ...OPEN, share: '950' }); assert.equal((await s.dan.post(`${open}/yes`, { seq: 1 })).status, 400, 'nobody agrees to terms they haven\'t seen'); await s.dan.post(`${open}/yes`, { seq: 2 });
  const list = (await eve.get('/listings')).text; assert.match(list, /Roommate wanted[^]*\$950/); const one = (await eve.get(s.place)).text; assert.doesNotMatch(one, bad); assert.match(one, /Dan and a renter[^]*\$950[^]*Sunny kitchen/); assert.doesNotMatch(one, /Hidden Lane|\bMay\b|Ask about this place|2,200/);
  assert.equal((await eve.post(`${s.place}/ask`, { message: 'The whole place', ...s.times(2) })).status, 400); assert.ok(s.sent.some((m) => m.to === 'may@example.test' && /agreed/.test(m.body)));
});

test('browsing can show only roommate openings, priced by the share', async () => {
  const s = await agreed(), eve = await s.join('Eve'), whole = (await s.dan.post('/listings/new', { ...PLACE, title: 'Whole place', rent: '1000' })).to, has = async (q) => { const t = (await eve.get(`/listings?${q}`)).text; return [s.place, whole].map((x) => t.includes(`${x}"`)); };
  assert.deepEqual(await has(''), [true, true]); assert.deepEqual(await has('roommate=1'), [true, false]); assert.deepEqual(await has('max=950'), [true, false]); assert.deepEqual(await has('max=850'), [false, false]); assert.deepEqual(await has('province=NS&roommate=1'), [false, false]);
});

test('people ask the renter, and the landlord never sees who', async () => {
  const s = await agreed(), [eve, lou, kim] = [await s.join('Eve'), await s.join('Lou'), await s.join('Kim')], a = await s.want(eve), b = await s.want(lou, 'Me <b>too</b>'); assert.match(a, /^\/roommates\/\d+$/);
  assert.match((await eve.post(`${s.place}/roommate`, { message: 'Again' })).text, /already asked/); for (const p of [s.dan, s.may]) assert.match((await p.post(`${s.place}/roommate`, { message: 'Me' })).text, /your own place/);
  for (const p of [s.dan, kim, lou]) { assert.equal((await p.get(a)).status, 404); assert.equal((await p.get(`${a}/version`)).status, 404); assert.equal((await p.post(`${a}/messages`, { body: 'x' })).status, 400); assert.equal((await p.post(`${a}/yes`)).status, 400); }
  assert.doesNotMatch((await s.dan.get(s.at)).text, /Eve|Lou/); let page = (await s.may.get(s.at)).text; assert.match(page, /People who asked[^]*Lou[^]*Eve/); assert.doesNotMatch(page, bad); assert.match((await s.may.get('/homes')).text, /My homes, \d waiting on you/);
  page = (await s.may.get(b)).text; assert.match(page, /You and Lou/); assert.match(page, /Me &#60;b&#62;too/); assert.doesNotMatch(page, /Smith|lou@/); assert.equal((await lou.post(`${b}/yes`)).status, 400, 'only the renter chooses');
  await s.may.post(`${a}/messages`, { body: 'Yes it is' }); assert.match((await eve.get('/homes')).text, /Roommate openings you asked about[^]*For you/); assert.match((await eve.get(a)).text, /You and May[^]*Yes it is/);
  await s.may.post(`${a}/yes`); page = (await eve.get(a)).text; assert.match(page, /May said yes/); assert.ok(!page.includes(`href="${s.place}"`), 'no link to a page they can no longer open'); assert.match((await lou.get(b)).text, /This opening has closed/); assert.ok(!(await kim.get('/listings')).text.includes(`${s.place}"`)); assert.equal((await lou.post(`${b}/messages`, { body: 'x' })).status, 400); assert.equal((await eve.post(`${a}/messages`, { body: 'Great' })).status, 303);
  assert.match((await s.may.get(s.at)).text, /You said yes to Eve/); await s.step(s.dan, s.at, 'confirm'); const home = (await s.step(s.may, s.at, 'confirm')).to; assert.ok((await s.may.get(a)).text.includes(`${home}#people`)); assert.equal((await eve.get(home)).status, 404, 'saying yes doesn\'t open the home');
});

test('the opening stays up after the lease is signed, and goes when the deal does', async () => {
  const s = await agreed(), eve = await s.join('Eve'), up = async () => (await eve.get('/listings?roommate=1')).text.includes(`${s.place}"`); await s.step(s.dan, s.at, 'confirm'); const home = (await s.step(s.may, s.at, 'confirm')).to; assert.ok(await up());
  assert.ok((await s.may.get(home)).text.includes(`href="${s.at}"`)); const a = await s.want(eve); await s.may.post(`${home}/changes`, { close: '1' }); await s.dan.post((await s.dan.get(home)).text.match(/\/h\/\d+\/changes\/\d+\/yes/)[0]); assert.ok(!(await up())); assert.equal((await s.may.post(`${a}/yes`)).status, 400);
});
test('either person can take the opening down, and stepping back does too', async () => {
  const s = await agreed(), eve = await s.join('Eve'), up = async () => (await eve.get('/listings?roommate=1')).text.includes(`${s.place}"`), a = await s.want(eve); assert.equal((await eve.post(`${s.open}/close`)).status, 400);
  await s.dan.post(`${s.open}/close`); assert.ok(!(await up())); assert.match((await eve.get(a)).text, /opening has closed/); assert.ok(s.sent.some((m) => m.to === 'may@example.test' && /closed the roommate opening/.test(m.body)));
  await s.may.post(s.open, OPEN); await s.yes(); assert.ok(await up()); assert.equal(await s.want(eve), a, 'they can ask again'); await s.may.post(`${a}/no`); assert.match((await eve.get(a)).text, /won&#39;t work out this time/);
  await s.step(s.dan, s.at, 'retract'); assert.ok(!(await up())); await s.step(s.dan, s.at, 'rent', { rent: '2200', rent_day: '1' }); await s.step(s.may, s.at, 'agree'); assert.ok(!(await up()), 'a new deal needs a new yes');
  await s.may.post(s.open, OPEN); await s.dan.post(`${s.open}/no`, { seq: s.seq() }); assert.ok(!(await up())); assert.match((await s.may.get(s.at)).text, /would rather not show/);
});
test('a reported person can be stopped, and everything goes with an account', async () => {
  const s = await agreed({ moderator: 'mod@example.test' }), mod = await s.join('Mod'), eve = await s.join('Eve'), a = await s.want(eve, 'Send me a deposit'); await s.may.post(`${a}/report`, { reason: 'It looks like a scam', note: 'Asked for money' }); assert.equal((await eve.post(`${a}/messages`, { body: 'x' })).status, 400);
  assert.equal((await s.may.get('/reports')).status, 404); const page = (await mod.get('/reports')).text, go = page.match(/\/reports\/roommates\/\d+\/\d+\/remove/)[0]; assert.match(page, /About Eve Smith[^]*Send me a deposit/); assert.equal((await eve.post(go)).status, 404); assert.equal((await mod.post(go)).status, 303); assert.doesNotMatch((await mod.get('/reports')).text, /Eve Smith/);
  await s.dan.post(`${s.open}/close`); await s.may.post(s.open, OPEN); await s.yes(); assert.match((await eve.post(`${s.place}/roommate`, { message: 'Again' })).text, /after a report/);
  const lou = await s.join('Lou'); await s.want(lou); const data = JSON.parse((await s.may.get('/account/export')).text); assert.equal(data.roommate_openings[0].share_cents, 90000); assert.equal(JSON.parse((await lou.get('/account/export')).text).roommate_messages_sent.length, 1);
  for (const p of [lou, s.may, s.dan, eve]) assert.equal((await p.post('/account/delete', { password: 'long enough 1' })).status, 303); for (const t of ['openings', 'opening_asks', 'opening_messages', 'opening_reports', 'opening_blocks', 'enquiries', 'listings']) assert.equal(s.db.get(`SELECT count(*) n FROM ${t}`).n, 0, t);
});
test('an opening lasts as long as both agreed, then the renter keeps the whole place', async () => {
  const s = await agreed(undefined, { shown: false }), eve = await s.join('Eve'), up = async () => (await eve.get('/listings?roommate=1')).text.includes(`${s.place}"`), run = () => runJobs({ core: s.core, mailer: s.mailer, appUrl: URL_ });
  await s.may.post(s.open, { ...OPEN, days: '7' }); s.days(3); await s.yes(); assert.ok(await up()); const a = await s.want(eve); assert.match((await eve.get(s.place)).text, /Open until<\/dt><dd>Thu, Jan 21/, 'counted from the yes');
  s.days(7); await run(); assert.ok(await up(), 'the last day counts'); s.days(1); assert.ok(!(await up())); await run(); await run(); assert.match((await eve.get(a)).text, /opening has closed/);
  assert.equal(s.sent.filter((m) => m.to === 'may@example.test' && /opening has ended/.test(m.subject)).length, 1); const page = (await s.may.get(s.at)).text; assert.match(page, /Your opening ended on Thu, Jan 21\. The whole place is yours/); assert.match(page, /Yes, it.{1,5}s rented/, 'the deal still stands');
  await s.may.post(s.open, { ...OPEN, days: '30' }); assert.ok(!(await up()), 'longer needs both again'); await s.yes(); assert.ok(await up()); await s.may.post(`${s.open}/close`); assert.ok(!(await up())); await s.step(s.dan, s.at, 'confirm'); assert.match((await s.step(s.may, s.at, 'confirm')).to, /^\/h\/\d+$/, 'and they rent the whole place');
});
