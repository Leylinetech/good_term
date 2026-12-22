// Fills an empty database with two sample people, so there is something to click on. Refuses to run on real data.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createAuth } from '../src/auth.js';
import { createCore } from '../src/core.js';
import { addDays, localDay } from '../src/dates.js';
import { openDb } from '../src/db.js';

if (process.env.NODE_ENV === 'production') { console.error('Sample data is not for production.'); process.exit(1); }
const dir = process.env.DATA_DIR ?? './data'; mkdirSync(dir, { recursive: true });
const db = openDb(join(dir, 'good-terms.db'));
if (db.get('SELECT 1 FROM users')) { console.error('This database already has people in it, so nothing was added.'); process.exit(1); }
let t = Date.now() - 100 * 864e5; const later = (n) => { t += n * 864e5; };
const core = createCore(db, () => t), auth = createAuth(db, () => t), today = () => localDay(t);
await auth.signUp({ name: 'Maya', email: 'maya@example.test', password: 'good-terms-demo' }); await auth.signUp({ name: 'Daniel', email: 'daniel@example.test', password: 'good-terms-demo' });
const maya = 1, daniel = 2, end = addDays(today(), 170);
const h = core.createHome(daniel, 'landlord', { label: 'King Street condo', address: '', rent: '2350', rent_day: 1, lease_end: end }); core.acceptInvite(core.inviteFor(h).token, maya);
const act = (who, id, a, f = {}) => core.act(h, who, id, a, { seq: db.get('SELECT seq FROM items WHERE id=?', id).seq, ...f });
const slot = (n) => ({ date: addDays(today(), n), start: '09:00', end: '11:00' });
const job = (title, room, wait = 1, late = 0) => {
  const id = core.addItem(h, maya, { title, room }); later(wait); act(daniel, id, 'offer', { slots: [slot(2), slot(3)] }); later(1); act(maya, id, 'pick', { slot: 0 });
  later(1 + late); act(daniel, id, 'done'); later(1); act(maya, id, 'confirm'); core.praise(h, maya, id, 'Clear'); core.praise(h, daniel, id, 'Respectful'); later(6);
};
job('Hallway light flickers', 'Whole home'); job('Dishwasher leaks', 'Kitchen', 2, 3); job('Bathroom fan is noisy', 'Bathroom', 5); job('Bedroom window sticks', 'Bedroom');
const miss = db.get("SELECT id FROM commitments WHERE category='repair' AND kept=0"); core.answerCommitment(h, daniel, miss.id, 'reason', 'The part was back-ordered.'); core.answerCommitment(h, maya, miss.id, 'excuse');
t = Date.now();
for (const r of core.rentRows(h).filter((x) => x.due <= today()).slice(1)) { core.setRent(h, maya, r.period, r.due); core.agreeRent(h, daniel, r.period, r.due); }
const tap = core.addItem(h, maya, { title: 'Kitchen tap drips', room: 'Kitchen', details: 'It drips about once a second, even when fully off.' }); act(daniel, tap, 'offer', { slots: [slot(2), slot(6), slot(7)] });
core.addItem(h, maya, { title: 'Bedroom radiator is cold', room: 'Bedroom', urgent: '1' });
core.addMessage(h, daniel, 'Morning Maya. I saw the note about the tap, sorry about that. I sent over a few times.');
db.run('DELETE FROM sessions'); db.close();
console.log('Added two sample people. Sign in as maya@example.test or daniel@example.test with the password: good-terms-demo');
