import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from '../src/jobs.js';
import { RULES, isHoliday, shutsOut, visitProblem } from '../src/rules.js';
import { PLACE, URL_, market, setup } from './people.js';

const slot = (date, start = '09:00', end = '11:00') => ({ date, start, end }), at = (iso) => { const t = Date.parse(iso); return { now: () => t }; };
let n = 0;
/** A landlord and renter who share a home in one province. */
async function shared(province, options) {
  const s = setup(options), { db, core } = s, user = (name) => Number(db.run('INSERT INTO users(email,name,created) VALUES(?,?,?)', `${name}${++n}@example.test`, name, core.now()).lastInsertRowid), dan = user('Dan'), may = user('May');
  const home = core.createHome(dan, 'landlord', { label: 'Home', rent: '2000', rent_day: 1, province }); core.acceptInvite(core.inviteFor(home).token, may);
  const visit = (...a) => core.addItem(home, dan, { title: 'Check alarms', room: 'Kitchen', slots: [slot(...a)] });
  return { ...s, dan, may, home, visit };
}
test('every province has complete rules, inside the hours the law allows', () => {
  assert.deepEqual(Object.keys(RULES).sort(), ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'ON', 'PE', 'QC', 'SK']); assert.equal(RULES.QC.open, false);
  for (const [p, r] of Object.entries(RULES)) {
    for (const k of ['name', 'zone', 'entry', 'deposit', 'increase', 'lease']) assert.ok(r[k], `${p} ${k}`);
    assert.ok(r.sources.length > 1 && [...r.sources, r.office[1]].every((u) => u.startsWith('https://')), p); assert.ok(r.hours[0] >= (p === 'PE' || p === 'QC' ? 9 : 8) && r.hours[1] <= 20, p);
    assert.ok(Intl.DateTimeFormat('en-CA', { timeZone: r.zone }));
  }
});
test('holidays are worked out for any year', () => {
  for (const d of ['2027-01-01', '2027-02-15', '2027-03-26', '2027-05-24', '2026-05-18', '2027-07-01', '2027-08-02', '2027-09-06', '2027-10-11', '2027-12-25']) assert.ok(isHoliday(d), d);
  for (const d of ['2027-01-12', '2027-05-17', '2027-05-25']) assert.ok(!isHoliday(d), d);
});
test('visits follow the province: hours, Sundays, holidays, length and how far ahead', async () => {
  const sunday = '2027-01-17', refuses = async (p, re, ...a) => { const s = await shared(p); assert.throws(() => s.visit(...a), re, p); }, allows = async (p, ...a) => (await shared(p)).visit(...a);
  for (const p of ['AB', 'NB', 'SK']) await refuses(p, /Sundays/, sunday); for (const p of ['ON', 'BC', 'NS']) await allows(p, sunday);
  for (const p of ['AB', 'NB']) await refuses(p, /holidays/, '2027-02-15'); await refuses('PE', /9 am/, '2027-01-14', '08:00', '09:30'); await allows('ON', '2027-01-14', '08:00', '09:30');
  await refuses('SK', /4 hours/, '2027-01-14', '09:00', '14:00'); await allows('SK', '2027-01-14', '09:00', '13:00');
  await refuses('SK', /7 days/, '2027-01-19'); await allows('SK', '2027-01-18'); await refuses('MB', /14 days/, '2027-01-26'); await refuses('BC', /30 days/, '2027-02-11'); await allows('ON', '2027-02-11');
  assert.equal(visitProblem('AB', slot(sunday), { urgent: true }), null, 'an emergency can not wait'); assert.equal(visitProblem('AB', slot(sunday), { visit: false }), null);
});
test('days and deadlines follow the clock where the home is', async () => {
  const late = at('2027-01-12T06:30:00Z'), bc = await shared('BC', late), ns = await shared('NS', late); // 10:30 pm on the 11th in Vancouver, 2:30 am on the 12th in Halifax
  assert.equal(bc.core.dayAt(bc.home), '2027-01-11'); assert.equal(ns.core.dayAt(ns.home), '2027-01-12');
  const due = (s) => { s.core.addItem(s.home, s.may, { title: 'Tap', room: 'Kitchen' }); return s.core.items(s.home)[0].due; }; assert.equal(due(bc), '2027-01-14'); assert.equal(due(ns), '2027-01-15');
  assert.throws(() => ns.visit('2027-01-13', '02:00', '03:00'), /8 am/); ns.visit('2027-01-13', '08:00', '09:00');
});
test('reminders wait for morning where the home is', async () => {
  let t = Date.parse('2027-01-14T13:00:00Z'); const early = await shared('BC', { now: () => t }); early.core.addItem(early.home, early.may, { title: 'Tap', room: 'Kitchen', urgent: 1 }); t += 864e5; early.sent.length = 0;
  await runJobs({ core: early.core, mailer: early.mailer, appUrl: URL_ }); assert.equal(early.sent.length, 0, '5 am in Vancouver'); t += 4 * 36e5; await runJobs({ core: early.core, mailer: early.mailer, appUrl: URL_ }); assert.equal(early.sent.length, 1);
});
test('a listing carries its province into the lease step and the shared home', async () => {
  const s = await market(); await s.dan.post(`${s.place}/edit`, { ...PLACE, province: 'NS', area: 'Halifax' });
  const page = (await s.may.get(s.place)).text; assert.match(page, /Halifax, Nova Scotia/); assert.match(page, /half a month&#39;s rent/); assert.ok(!page.includes('Ontario'));
  const ask = await s.ask(s.may); assert.match((await s.dan.post(`${s.place}/edit`, PLACE)).text, /already asking/);
  await s.step(s.dan, ask, 'accept', { slot: 0 }); await s.step(s.dan, ask, 'rent', { rent: '2300', rent_day: '1' }); await s.step(s.may, ask, 'agree');
  const signing = (await s.may.get(ask)).text; assert.match(signing, /Sign Nova Scotia&#39;s standard form of lease/); assert.ok(!signing.includes('Ontario'));
  await s.step(s.may, ask, 'confirm'); const home = (await s.step(s.dan, ask, 'confirm')).to; const lease = (await s.may.get(`${home}/lease`)).text;
  assert.match(lease, /Renting in Nova Scotia/); assert.ok(!lease.includes('month to month if nobody')); assert.ok(!(await s.may.get(home)).text.includes('Which province'));
});
test('older homes are asked for their province once, and later changes need both people', async () => {
  const s = await shared(undefined), { core, home, dan, may } = s; assert.equal(core.view(home, may).home.province, 'ON'); assert.equal(core.view(home, may).home.place, null);
  for (const p of ['QC', 'YT', '', 'constructor']) assert.throws(() => core.choosePlace(home, may, p), /Quebec|choose/); core.choosePlace(home, may, 'AB'); assert.throws(() => core.choosePlace(home, dan, 'BC'), /already/);
  core.propose(home, dan, { label: 'Home', rent: '2000', rent_day: 1, province: 'BC' }); assert.equal(core.view(home, may).home.province, 'AB'); core.answerChange(home, may, core.change(home).id, true); assert.equal(core.view(home, may).home.province, 'BC');
  const web = setup(), { m, home: at_ } = await web.pair(); assert.match((await m.get(`${at_}/lease`)).text, /Renting in Ontario/); web.db.run('DELETE FROM home_places');
  assert.match((await m.get(at_)).text, /Which province/); assert.equal((await m.post(`${at_}/place`, { province: 'MB' })).status, 303); assert.match((await m.get(`${at_}/lease`)).text, /Renting in Manitoba/);
  assert.equal((await m.post('/account/delete', { password: 'long enough 2' })).status, 303);
});
test('listings and landlord profiles refuse wording that turns people away', async () => {
  for (const bad of ['No kids please', 'Adults only', 'professionals only', 'no students or welfare'.replace('students or ', ''), 'only for Canadians', 'Females only']) assert.ok(shutsOut(bad), bad);
  for (const fine of ['No smoking', 'No pets', 'Family-sized kitchen', 'White cabinets', 'Children love the park nearby', 'Only 5 minutes to the subway', 'Women and men both welcome']) assert.ok(!shutsOut(fine), fine);
  const s = await market(), r = await s.dan.post('/listings/new', { ...PLACE, details: 'Bright. No kids.' }); assert.equal(r.status, 400); assert.match(r.text, /reword/);
  assert.equal((await s.dan.post('/profile/landlord', { choose: 'Professionals only' })).status, 400); assert.equal((await s.dan.post('/profile/landlord', { choose: 'First to apply' })).status, 303);
});
