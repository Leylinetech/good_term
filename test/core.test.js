import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './host.js';
import { createCore, UserError } from '../src/core.js';
import { addDays, localStamp, rentDue } from '../src/dates.js';

const START = Date.parse('2027-01-11T15:00:00Z'); // Monday 10 am in Toronto
function setup({ joined = true } = {}) {
  let t = START;
  const db = openDb(), core = createCore(db, () => t);
  const user = (name) => Number(db.run('INSERT INTO users(email,name,created) VALUES(?,?,?)', `${name}@example.test`, name, t).lastInsertRowid);
  const maya = user('Maya'), daniel = user('Daniel'), eve = user('Eve');
  const details = { label: 'Condo', address: '', rent: '2,350', rent_day: 1, lease_end: '2027-04-30' };
  const home = core.createHome(daniel, 'landlord', details);
  if (joined) core.acceptInvite(core.inviteFor(home).token, maya);
  const slot = (n, start = '09:00', end = '11:00') => ({ date: addDays(core.today(), n), start, end });
  const item = (id) => core.items(home).find((i) => i.id === id);
  const act = (who, id, action, f = {}) => core.act(home, who, id, action, { seq: item(id).seq, ...f });
  const area = (who, role, key) => { const a = core.record(who, role, home).areas.find((x) => x.key === key); return [a.kept, a.total]; };
  const report = (f = {}) => core.addItem(home, maya, { title: 'Tap drips', room: 'Kitchen', ...f });
  return { db, core, maya, daniel, eve, home, details, slot, item, act, area, report, days: (n) => { t += n * 864e5; }, hours: (n) => { t += n * 36e5; } };
}
const refuses = (fn, re) => assert.throws(fn, (e) => e instanceof UserError && re.test(e.message));

test('a repair done on time counts for both people', () => {
  const s = setup(), id = s.report();
  assert.equal(s.item(id).due, '2027-01-14');
  s.act(s.daniel, id, 'offer', { slots: [s.slot(2), s.slot(3)] });
  s.act(s.maya, id, 'pick', { slot: 0 });
  assert.deepEqual(s.area(s.daniel, 'landlord', 'repair'), [0, 0], 'not counted before the renter confirms');
  s.days(2); s.act(s.daniel, id, 'done'); s.act(s.maya, id, 'confirm');
  assert.equal(s.item(id).stage, 'closed');
  for (const k of ['reply', 'repair', 'visit']) assert.deepEqual(s.area(s.daniel, 'landlord', k), [1, 1], k);
  assert.deepEqual(s.area(s.maya, 'renter', 'reply'), [2, 2]);
  assert.deepEqual(s.area(s.maya, 'renter', 'access'), [1, 1]);
});
test('silence is a miss, once, and acting later updates how late it was', () => {
  const s = setup(), id = s.report({ urgent: '1' });
  s.days(1); assert.equal(s.core.sweep(s.home).length, 0, 'the due day itself is still on time');
  s.days(1); assert.equal(s.core.sweep(s.home).length, 1); assert.equal(s.core.sweep(s.home).length, 0);
  assert.deepEqual(s.area(s.daniel, 'landlord', 'reply'), [0, 1]);
  s.days(3); s.act(s.daniel, id, 'offer', { slots: [s.slot(1)] });
  const [miss] = s.core.record(s.daniel, 'landlord').areas[0].list;
  assert.equal(miss.days_late, 4); assert.deepEqual(s.area(s.daniel, 'landlord', 'reply'), [0, 1]);
});
test('moving a visit before its day is not a miss, after it is', () => {
  const s = setup(), id = s.report();
  s.act(s.daniel, id, 'offer', { slots: [s.slot(3)] }); s.act(s.maya, id, 'pick', { slot: 0 });
  s.act(s.daniel, id, 'move', { slots: [s.slot(4)] }); assert.deepEqual(s.area(s.daniel, 'landlord', 'repair'), [0, 0]);
  s.act(s.maya, id, 'pick', { slot: 0 }); s.days(5);
  s.act(s.daniel, id, 'move', { slots: [s.slot(2)] }); assert.deepEqual(s.area(s.daniel, 'landlord', 'repair'), [0, 1]);
});
test('a late repair stays a miss after the renter confirms it', () => {
  const s = setup(), id = s.report();
  s.act(s.daniel, id, 'offer', { slots: [s.slot(2)] }); s.act(s.maya, id, 'pick', { slot: 0 });
  s.days(4); s.act(s.daniel, id, 'done'); s.act(s.maya, id, 'confirm');
  assert.deepEqual(s.area(s.daniel, 'landlord', 'repair'), [0, 1]);
});
test('a repair that needs another look is not counted yet', () => {
  const s = setup(), id = s.report();
  s.act(s.daniel, id, 'offer', { slots: [s.slot(2)] }); s.act(s.maya, id, 'pick', { slot: 0 });
  s.days(2); s.act(s.daniel, id, 'done'); s.act(s.maya, id, 'notyet', { note: 'Still drips' });
  assert.equal(s.item(id).stage, 'reply'); assert.deepEqual(s.area(s.daniel, 'landlord', 'repair'), [0, 0]);
});
test('an unanswered finished repair closes itself and counts for the landlord', () => {
  const s = setup(), id = s.report();
  s.act(s.daniel, id, 'offer', { slots: [s.slot(2)] }); s.act(s.maya, id, 'pick', { slot: 0 });
  s.days(2); s.act(s.daniel, id, 'done'); s.days(9); s.core.sweep(s.home); assert.equal(s.item(id).stage, 'confirm');
  s.days(1); s.core.sweep(s.home); assert.equal(s.item(id).stage, 'closed');
  assert.deepEqual(s.area(s.daniel, 'landlord', 'repair'), [1, 1]); assert.deepEqual(s.area(s.maya, 'renter', 'reply'), [1, 2]);
});
test('a claim about the other person counts only if they agree', () => {
  const s = setup(), id = s.report();
  s.act(s.daniel, id, 'offer', { slots: [s.slot(2)] }); s.act(s.maya, id, 'pick', { slot: 0 });
  refuses(() => s.act(s.daniel, id, 'noaccess'), /on or after/);
  s.days(3); s.act(s.daniel, id, 'noaccess');
  assert.deepEqual(s.area(s.maya, 'renter', 'access'), [0, 0]); assert.deepEqual(s.area(s.daniel, 'landlord', 'repair'), [0, 0]);
  const [c] = s.core.record(s.maya, 'renter').open;
  refuses(() => s.core.answerCommitment(s.home, s.daniel, c.id, 'accept'), /not available/);
  s.core.answerCommitment(s.home, s.maya, c.id, 'dispute'); assert.deepEqual(s.area(s.maya, 'renter', 'access'), [0, 0]);
  s.core.claimVisit(s.home, s.maya, s.core.today());
  const [v] = s.core.record(s.daniel, 'landlord').open; s.core.answerCommitment(s.home, s.daniel, v.id, 'accept');
  assert.deepEqual(s.area(s.daniel, 'landlord', 'visit'), [1, 2]);
});
test('visit times need a day of notice, daytime hours and a sensible order', () => {
  const s = setup(), id = s.report();
  refuses(() => s.act(s.daniel, id, 'offer', { slots: [s.slot(1)] }), /24 hours/);
  refuses(() => s.act(s.daniel, id, 'offer', { slots: [s.slot(2, '07:00', '09:00')] }), /8 am/);
  refuses(() => s.act(s.daniel, id, 'offer', { slots: [s.slot(2, '11:00', '10:00')] }), /end after/);
  refuses(() => s.act(s.daniel, id, 'offer', { slots: [] }), /at least one/);
  const u = s.report({ urgent: '1' }); s.act(s.daniel, u, 'offer', { slots: [s.slot(0, '12:00', '14:00')] });
  s.hours(5); refuses(() => s.act(s.maya, u, 'pick', { slot: 0 }), /passed/);
});
test('people act only on their own turn, on the latest version, in their own home', () => {
  const s = setup(), id = s.report();
  refuses(() => s.act(s.maya, id, 'offer', { slots: [s.slot(2)] }), /landlord's turn/);
  refuses(() => s.core.act(s.home, s.daniel, id, 'offer', { seq: 9, slots: [s.slot(2)] }), /updated/);
  refuses(() => s.act(s.maya, id, 'constructor'), /not available/);
  refuses(() => s.core.act(s.home, s.eve, id, 'offer', { seq: 1 }), /not available/);
  assert.equal(s.core.view(s.home, s.eve), null);
  const other = s.core.createHome(s.eve, 'renter', s.details);
  refuses(() => s.core.act(other, s.eve, id, 'withdraw', { seq: 1 }), /not available/);
  refuses(() => s.act(s.daniel, id, 'withdraw'), /started/);
});
test('deadlines start when the second person joins', () => {
  const s = setup({ joined: false });
  const h = s.core.createHome(s.maya, 'renter', s.details), id = s.core.addItem(h, s.maya, { title: 'Fan', room: 'Bathroom' });
  s.days(9); assert.equal(s.core.sweep(h).length, 0);
  s.core.acceptInvite(s.core.newInvite(h, s.maya), s.daniel);
  assert.equal(s.db.get('SELECT due FROM items WHERE id=?', id).due, '2027-01-23');
});
test('invitations are single use, expire, and not for yourself', () => {
  const s = setup({ joined: false }), t = s.core.inviteFor(s.home).token;
  refuses(() => s.core.acceptInvite(t, s.daniel), /You made/);
  s.core.acceptInvite(t, s.maya); refuses(() => s.core.acceptInvite(t, s.eve), /expired/);
  const h = s.core.createHome(s.maya, 'renter', s.details), t2 = s.core.inviteFor(h).token; s.days(15); refuses(() => s.core.acceptInvite(t2, s.eve), /expired/);
});
test('rent counts once both agree on the date', () => {
  const s = setup(); s.days(22); // Feb 2
  assert.deepEqual(s.core.rentRows(s.home).map((r) => r.period), ['2027-02']);
  s.core.setRent(s.home, s.maya, '2027-02', '2027-02-01');
  refuses(() => s.core.agreeRent(s.home, s.maya, '2027-02', '2027-02-01'), /updated/);
  s.core.setRent(s.home, s.daniel, '2027-02', '2027-02-02');
  refuses(() => s.core.agreeRent(s.home, s.maya, '2027-02', '2027-02-01'), /updated/);
  assert.deepEqual(s.area(s.maya, 'renter', 'rent'), [0, 0]);
  s.core.agreeRent(s.home, s.maya, '2027-02', '2027-02-02'); assert.deepEqual(s.area(s.maya, 'renter', 'rent'), [0, 1]);
  refuses(() => s.core.setRent(s.home, s.maya, '2027-02', '2027-02-01'), /already agreed/);
  assert.equal(rentDue('2027-02', 31), '2027-02-28');
});
test('lease answers stay private until both have replied', () => {
  const s = setup(); s.core.answerLease(s.home, s.maya, 'change');
  const seen = s.core.lease(s.home, s.daniel); assert.deepEqual(seen.theirs, []); assert.equal(seen.waiting, true);
  s.core.answerLease(s.home, s.daniel, 'year'); assert.deepEqual(s.core.lease(s.home, s.daniel).theirs.map((x) => x.answer), ['change']);
  refuses(() => s.core.answerLease(s.home, s.daniel, 'month'), /both answered/);
});
test('changing the home details takes both people', () => {
  const s = setup(); refuses(() => s.core.propose(s.home, s.daniel, { ...s.details, rent: '2400' }), /official written notice.*90 days/); s.core.propose(s.home, s.daniel, { ...s.details, rent: '2300' });
  s.core.propose(s.home, s.daniel, { ...s.details, rent: '2400', notice: '1' });
  const c = s.core.change(s.home); refuses(() => s.core.answerChange(s.home, s.daniel, c.id, true), /other person/);
  assert.equal(s.core.view(s.home, s.maya).home.rent_cents, 235000);
  s.core.propose(s.home, s.daniel, { ...s.details, rent: '2900', notice: '1' });
  refuses(() => s.core.answerChange(s.home, s.maya, c.id, true), /updated/);
  const old = s.core.change(s.home).id; s.core.answerChange(s.home, s.maya, old, false);
  s.core.propose(s.home, s.daniel, { ...s.details, rent: '2900', notice: '1' }); refuses(() => s.core.answerChange(s.home, s.maya, old, true), /updated/);
  s.core.answerChange(s.home, s.maya, s.core.change(s.home).id, true); assert.equal(s.core.view(s.home, s.maya).home.rent_cents, 290000);
  s.core.propose(s.home, s.maya, { close: '1' }); s.core.answerChange(s.home, s.daniel, s.core.change(s.home).id, true);
  refuses(() => s.report(), /closed/);
});
test('a shared record says what was left out, and stops', () => {
  const s = setup(), id = s.report(); s.act(s.daniel, id, 'offer', { slots: [s.slot(2)] });
  const t = s.core.share(s.daniel, 'landlord', ['repair']), v = s.core.shared(t);
  assert.deepEqual([v.kept, v.total, v.name], [1, 1, 'Daniel']); assert.deepEqual(v.hidden, ['Finished repairs on the agreed day']);
  refuses(() => s.core.share(s.daniel, 'landlord', ['reply', 'repair', 'visit']), /at least one/);
  s.core.stopShare(s.maya, 1); assert.ok(s.core.shared(t), 'only the owner can stop it'); s.core.stopShare(s.daniel, 1); assert.equal(s.core.shared(t), null);
  const t2 = s.core.share(s.daniel, 'landlord', []); s.days(15); assert.equal(s.core.shared(t2), null);
});
test('the waiting count and unread messages match what a person has to do', () => {
  const s = setup(); s.report(); s.core.addMessage(s.home, s.maya, 'Hello'); s.core.answerLease(s.home, s.maya, 'year');
  assert.equal(s.core.waiting(s.home, s.daniel), 2); assert.equal(s.core.waiting(s.home, s.maya), 0);
  assert.equal(s.core.unread(s.home, s.daniel), 1); s.core.messages(s.home, s.daniel); assert.equal(s.core.unread(s.home, s.daniel), 0);
});
test('local time follows Toronto, including daylight saving', () => {
  assert.equal(localStamp(Date.parse('2027-01-12T04:30:00Z')), '2027-01-11T23:30'); assert.equal(localStamp(Date.parse('2027-07-12T04:30:00Z')), '2027-07-12T00:30');
});
