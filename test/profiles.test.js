import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLACE, market, setup } from './people.js';

const RENTER = { move_in: '2027-02-01', stay: 'More than a year', budget: '2400', about: 'I like a quiet building', promises: 'rent', so_far: '1', legal: 'SECRET Mayumi Smith', phone: '416 555 0101 x71', email: 'secret-may@example.test', adults: 'SECRET Sam', emergency: 'SECRET Ann' };
const LANDLORD = { homes: '2', since: '2019', manages: 'I look after it myself', about: 'I live nearby', choose: 'The first person who has seen it', promises: 'repair', so_far: '1', legal: 'SECRET Daniel Smith', phone: '416 555 0202 x72', email: 'secret-dan@example.test', notices: 'SECRET 5 Office Road', urgent: 'SECRET plumber', pay: 'SECRET transfer' };
const AGREED = /SECRET|0101|0202|secret-(may|dan)/, HOME = /SECRET (Ann|plumber|transfer)/;
const both = async () => { const s = await market(); assert.equal((await s.may.post('/profile/renter', RENTER)).status, 303); assert.equal((await s.dan.post('/profile/landlord', LANDLORD)).status, 303); return s; };

test('each step reveals only what it should', async () => {
  const s = await both(), eve = await s.join('Eve'), at = await s.ask(s.may), other = await s.ask(eve);
  const hidden = async (when, pages) => { for (const [p, path] of pages) { const r = await p.get(path); assert.equal(r.status, 200, path); assert.ok(!AGREED.test(r.text), `${when}: ${path}`); } };
  const all = [[s.may, '/listings'], [s.may, s.place], [s.may, at], [s.may, '/listings/yours'], [s.dan, at], [s.dan, '/listings/yours'], [s.dan, s.place], [eve, s.place], [eve, other]];
  await hidden('asking', all); let page = (await s.dan.get(at)).text; for (const x of [/quiet building/, /Up to \$2,400/, /Pay rent by the due date/, /New here/]) assert.match(page, x);
  page = (await eve.get(s.place)).text; for (const x of [/2 homes/, /2019/, /first person who has seen it/, /Finish repairs/]) assert.match(page, x);
  await s.step(s.dan, at, 'accept', { slot: 0 }); await hidden('viewing', all);
  await s.step(s.dan, at, 'rent', { rent: '2300', rent_day: '1' }); await hidden('offer waiting', all);
  await s.step(s.may, at, 'agree'); page = (await s.dan.get(at)).text; for (const x of [/SECRET Mayumi/, /0101/, /secret-may/, /SECRET Sam/]) assert.match(page, x); assert.ok(!HOME.test(page));
  page = (await s.may.get(at)).text; for (const x of [/SECRET Daniel/, /0202/, /5 Office Road/]) assert.match(page, x); assert.ok(!HOME.test(page));
  await hidden('someone else', [[eve, s.place], [eve, other], [s.may, s.place], [s.dan, other]]);
  await s.step(s.dan, at, 'retract'); await hidden('taken back', all);
  await s.step(s.dan, at, 'rent', { rent: '2300', rent_day: '1' }); await s.step(s.may, at, 'agree'); await s.step(s.may, at, 'confirm'); const home = (await s.step(s.dan, at, 'confirm')).to;
  assert.match((await s.may.get(home)).text, /SECRET plumber[^]*SECRET transfer/); assert.match((await s.dan.get(home)).text, /SECRET Ann/); assert.ok(!(await s.dan.get(at)).text.includes('SECRET'));
  assert.equal((await eve.get(home)).status, 404); assert.ok(!s.sent.some((x) => AGREED.test(x.subject + x.body)), 'never in an email');
  const change = async (p) => (await p.get(home)).text.match(/changes\/(\d+)\/yes/)?.[1]; await s.dan.post(`${home}/changes`, { close: '1' }); await s.may.post(`${home}/changes/${await change(s.may)}/yes`);
  for (const p of [s.may, s.dan]) { const x = (await p.get(home)).text; assert.match(x, /This home is closed/); assert.ok(!/SECRET/.test(x), 'hidden once the home is closed'); }
});
test('stepping back hides details again', async () => {
  const s = await both(), at = await s.ask(s.may); await s.step(s.dan, at, 'accept', { slot: 0 }); await s.step(s.dan, at, 'rent', { rent: '2300', rent_day: '1' }); await s.step(s.may, at, 'agree');
  await s.step(s.may, at, 'withdraw'); for (const p of [s.may, s.dan]) { const x = (await p.get(at)).text; assert.ok(!AGREED.test(x)); assert.ok(!/quiet building|I live nearby/.test(x), 'the profile goes too'); }
});
test('profiles are private to their owner, and public text cannot carry contact details', async () => {
  const s = await both(); assert.match((await s.may.get('/profile/renter')).text, /SECRET Ann/); assert.equal((await s.dan.get('/profile/renter')).to, '/profile/renter/edit'); assert.equal((await s.person().get('/profile/renter')).status, 303); assert.equal((await s.may.get('/profile/admin')).status, 404);
  for (const about of ['call 416-555-0199', 'me@example.test', 'see www.example.test', '(416) 555 0199']) assert.equal((await s.may.post('/profile/renter', { ...RENTER, about })).status, 400, about);
  assert.equal((await s.dan.post('/profile/landlord', { ...LANDLORD, choose: 'text 4165550199' })).status, 400);
  for (const bad of [{ stay: 'Forever' }, { budget: 'lots' }, { move_in: 'soon' }, { email: 'nope' }, { phone: '12' }, { about: 'x'.repeat(301) }]) assert.equal((await s.may.post('/profile/renter', { ...RENTER, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await s.may.post('/profile/renter', { about: 'I moved here in 2019, up to $2,400', promises: ['rent', 'made-up'] })).status, 303); const page = (await s.may.get('/profile/renter')).text; assert.ok(!/made-up|So far on Good Terms/.test(page));
  assert.equal((await s.may.post('/profile/renter', { next: 'https://evil.test' })).to, '/profile/renter'); await s.may.post('/profile/renter', { about: '<script>x</script>' }); assert.ok(!(await s.may.get('/profile/renter')).text.includes('<script>x'));
});
test('viewings and answers build a picture without stars', async () => {
  const s = await both(), at = await s.ask(s.may); await s.step(s.dan, at, 'offer', s.times(2)); await s.step(s.may, at, 'pick', { slot: 0 });
  assert.equal((await s.dan.post(`${at}/viewing/came`)).status, 400, 'not before the viewing'); s.days(3); assert.match((await s.dan.get(at)).text, /Did May come/);
  await s.dan.post(`${at}/viewing/came`); assert.match((await s.dan.get(at)).text, /Answered on time 1 of 1 time\.[^]*Came to 1 of 1 viewing\./); assert.equal((await s.dan.post(`${at}/viewing/missed`)).status, 400);
  await s.may.post(`${at}/viewing/missed`); assert.match((await s.dan.get('/homes')).text, /Listings \(1\)/); assert.ok(!/Came to/.test((await s.may.get(s.place)).text), 'nothing counts yet');
  assert.equal((await s.may.post(`${at}/viewing/right`)).status, 400, 'only the person it is about'); await s.dan.post(`${at}/viewing/wrong`); s.days(9); await s.may.post('/login', { email: 'may@example.test', password: 'long enough 1' });
  assert.ok(!/Came to/.test((await s.may.get(s.place)).text), 'a disagreement never counts');
});
test('a missed viewing counts when agreed or left unanswered, and late answers count', async () => {
  const s = await both(), eve = await s.join('Eve'), at = await s.ask(s.may), two = await s.ask(eve); await eve.post('/profile/renter', { so_far: '1' });
  await s.step(s.dan, at, 'accept', { slot: 0 }); await s.step(s.dan, two, 'accept', { slot: 0 }); s.days(3); await s.dan.post(`${at}/viewing/missed`); await s.dan.post(`${two}/viewing/missed`);
  await s.may.post(`${at}/viewing/right`); assert.match((await s.dan.get(at)).text, /Came to 0 of 1/); assert.ok(!/Came to/.test((await s.dan.get(two)).text)); s.days(8); assert.match((await s.dan.get(two)).text, /Came to 0 of 1/); assert.equal((await eve.post(`${two}/viewing/wrong`)).status, 400);
  await s.step(s.dan, two, 'offer', s.times(9)); s.days(3); assert.match((await s.dan.get(two)).text, /on time 0 of 1/); await s.step(eve, two, 'pick', { slot: 0 }); assert.match((await s.dan.get(two)).text, /on time 0 of 1/, 'counted once');
});
test('promises come along to the shared home and stay as they were', async () => {
  const s = await both(), at = await s.ask(s.may); await s.step(s.dan, at, 'accept', { slot: 0 }); await s.step(s.dan, at, 'rent', { rent: '2300', rent_day: '1' }); await s.step(s.may, at, 'agree'); await s.step(s.may, at, 'confirm'); const home = (await s.step(s.dan, at, 'confirm')).to;
  await s.dan.post('/profile/landlord', { promises: 'write' }); const page = (await s.may.get(`${home}/record`)).text; assert.match(page, /What you promised each other[^]*Pay rent by the due date[^]*Finish repairs on the day we agree/); assert.ok(!/in writing/.test(page));
  await s.dan.post('/account/delete', { password: 'long enough 1' }); const after = (await s.may.get(home)).text; assert.ok(!/SECRET/.test(after)); assert.equal(s.db.get('SELECT count(*) n FROM profiles').n, 1);
  assert.match((await s.may.get('/account/export')).text, /SECRET Mayumi/);
});
test('people who joined by invitation see each other\'s details too', async () => {
  const s = setup(), { d, m, home } = await s.pair(); assert.ok(!/contact details/.test((await m.get(home)).text)); await d.post('/profile/landlord', LANDLORD); assert.match((await m.get(home)).text, /SECRET plumber/); assert.ok(!/SECRET/.test((await d.get(home)).text));
});
test('references are off unless switched on', async () => {
  const s = await both(); assert.equal((await s.may.post('/profile/renter/reference/ask')).status, 404); assert.ok(!/reference/i.test((await s.may.get('/profile/renter')).text));
});
test('one reference, answered privately and shown only by choice', async () => {
  const s = await market({ references: true }); await s.may.post('/profile/renter', RENTER); await s.may.post('/profile/renter/reference/ask'); const link = (await s.may.get('/profile/renter')).text.match(/\/reference\/[\w-]{20,}/)[0], past = s.person(), at = await s.ask(s.may), yes = { length: '1 to 2 years', rent: 'yes', care: 'skip', again: 'yes' };
  const ask = (await past.get(link)).text; assert.match(ask, /May asked you/); assert.ok(!AGREED.test(ask)); assert.equal((await s.may.post(link, yes)).status, 400, 'not about yourself'); assert.equal((await past.post(link, { ...yes, again: '' })).status, 400);
  assert.equal((await past.post(link, yes)).status, 200); assert.equal((await past.get(link)).status, 404, 'works once'); assert.ok(!/private link May sent/.test((await s.dan.get(at)).text)); assert.match((await s.may.get('/profile/renter')).text, /Only you can see this/);
  await s.may.post('/profile/renter/reference/show'); assert.match((await s.dan.get(at)).text, /private link May sent[^]*Preferred not to say/); await s.may.post('/profile/renter/reference/delete'); assert.ok(!/private link May sent/.test((await s.dan.get(at)).text));
  await s.may.post('/profile/renter/reference/ask'); const late = (await s.may.get('/profile/renter')).text.match(/\/reference\/[\w-]{20,}/)[0]; s.days(31); assert.equal((await past.get(late)).status, 404);
});
