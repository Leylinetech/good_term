import { isOpen, turnRole } from './core.js';
import { fmtDay, localStamp } from './dates.js';
import { createListings, isSigning, turnsOf } from './listings.js';

/** Runs hourly. Records missed deadlines and sends each reminder once, not overnight. */
export async function runJobs({ core, mailer, appUrl, places }) {
  const { db } = core, night = (hour) => hour < 8 || hour >= 21;
  for (const { id } of db.all('SELECT id FROM homes WHERE closed=0')) {
    core.sweep(id); const today = core.dayAt(id);
    if (night(Number(localStamp(core.now(), core.zoneAt(id)).slice(11, 13)))) continue;
    const people = core.peopleIn(id).filter((p) => p.lease && p.email);
    if (new Set(people.map((p) => p.role)).size < 2) continue;
    for (const it of db.all('SELECT * FROM items WHERE home_id=? AND due<=?', id, today)) {
      if (!isOpen(it)) continue;
      const late = it.due < today, to = people.filter((p) => p.role === turnRole(it));
      const added = db.run('INSERT OR IGNORE INTO mail_log(ref,at) VALUES(?,?)', `${late ? 'late' : 'due'}:${it.id}:${it.seq}`, core.now()).changes;
      if (added) for (const p of to) await mailer.send(p.email, late ? `Still open: ${it.title}` : `Due today: ${it.title}`,
        `Hi ${p.name},\n\n"${it.title}" ${late ? `was due ${fmtDay(it.due)}. It's not too late to sort it out` : 'needs your answer today'}.\n\n${appUrl}/h/${id}\n`);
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
  for (const o of listings.openings.sweep()) {
    const to = db.get('SELECT name, email FROM users WHERE id=?', o.renter_id);
    if (to.email) await mailer.send(to.email, `Your roommate opening has ended: ${o.title}`, `Hi ${to.name},\n\nThe time you agreed on is over, so the listing no longer shows it. You keep the whole place, and there's nothing you need to do. If you'd still like a roommate, you can ask to show it again.\n\n${appUrl}/enquiries/${o.enquiry_id}\n`);
  }
}
