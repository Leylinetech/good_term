import { isOpen, turnRole } from './core.js';
import { fmtDay, localStamp } from './dates.js';
import { createListings, isSigning, turnsOf } from './listings.js';

/** Runs hourly. Records missed deadlines and sends each reminder once, not overnight. */
export async function runJobs({ core, mailer, appUrl, places }) {
  const { db } = core, night = (hour) => hour < 8 || hour >= 21;
  for (const { id } of db.all('SELECT id FROM homes WHERE closed=0')) {
    core.sweep(id); const today = core.dayAt(id);
    if (night(Number(localStamp(core.now(), core.zoneAt(id)).slice(11, 13)))) continue;
    const people = db.all('SELECT m.role, u.name, u.email FROM members m JOIN users u ON u.id=m.user_id WHERE m.home_id=?', id);
    if (people.length < 2) continue;
    for (const it of db.all('SELECT * FROM items WHERE home_id=? AND due<=?', id, today)) {
      if (!isOpen(it)) continue;
      const late = it.due < today, to = people.find((p) => p.role === turnRole(it));
      const added = db.run('INSERT OR IGNORE INTO mail_log(ref,at) VALUES(?,?)', `${late ? 'late' : 'due'}:${it.id}:${it.seq}`, core.now()).changes;
      if (added && to) await mailer.send(to.email, late ? `Still open: ${it.title}` : `Due today: ${it.title}`,
        `Hi ${to.name},\n\n"${it.title}" ${late ? `was due ${fmtDay(it.due)}. It's not too late to sort it out` : 'needs your answer today'}.\n\n${appUrl}/h/${id}\n`);
    }
  }
  const listings = createListings(core); if (places) await listings.explore(places);
  for (const e of listings.dueNow()) {
    if (night(e.hour)) continue;
    for (const role of turnsOf(e)) {
      const late = e.due < e.today, to = db.get('SELECT name, email FROM users WHERE id=?', role === 'landlord' ? e.owner_id : e.renter_id);
      if (db.run('INSERT OR IGNORE INTO mail_log(ref,at) VALUES(?,?)', `ask${late ? 'late' : 'due'}:${e.id}:${e.seq}${isSigning(e) ? `:${role}` : ''}`, core.now()).changes)
        await mailer.send(to.email, `${late ? 'Still waiting for you' : 'Answer due today'}: ${e.title}`, `Hi ${to.name},\n\nSomeone is waiting to hear from you about "${e.title}".\n\n${appUrl}/enquiries/${e.id}\n`);
    }
  }
}
