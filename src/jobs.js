import { isOpen, turnRole } from './core.js';
import { fmtDay, localStamp } from './dates.js';
import { createListings, isSigning, turnsOf } from './listings.js';
import { createMatching } from './matching.js';
import { rulesFor } from './rules.js';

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
  // New places that fit, for people who asked for this email. At most one a day.
  const matching = createMatching(core, listings);
  for (const a of matching.alerts()) {
    if (night(Number(localStamp(core.now(), rulesFor(a.province).zone).slice(11, 13)))) continue;
    if (!db.run('INSERT OR IGNORE INTO mail_log(ref,at) VALUES(?,?)', `match:${a.user_id}:${core.today()}`, core.now()).changes) continue;
    matching.alerted(a.user_id, a.last);
    await mailer.send(a.email, 'New places that fit', `Hi ${a.name},\n\n${a.count === 1 ? 'A new place fits' : `${a.count} new places fit`} what you need.\n\n${appUrl}/matches/places\n\nTo stop these emails, turn them off on that page.\n`);
  }
}
