import { isOpen, turnRole } from './core.js';
import { fmtDay, localStamp } from './dates.js';

/** Runs hourly. Records missed deadlines and sends each reminder once, not overnight. */
export async function runJobs({ core, mailer, appUrl }) {
  const { db } = core, hour = Number(localStamp(core.now()).slice(11, 13));
  for (const { id } of db.all('SELECT id FROM homes WHERE closed=0')) {
    core.sweep(id);
    if (hour < 8 || hour >= 21) continue;
    const people = db.all('SELECT m.role, u.name, u.email FROM members m JOIN users u ON u.id=m.user_id WHERE m.home_id=?', id);
    if (people.length < 2) continue;
    for (const it of db.all('SELECT * FROM items WHERE home_id=? AND due<=?', id, core.today())) {
      if (!isOpen(it)) continue;
      const late = it.due < core.today(), to = people.find((p) => p.role === turnRole(it));
      const added = db.run('INSERT OR IGNORE INTO mail_log(ref,at) VALUES(?,?)', `${late ? 'late' : 'due'}:${it.id}:${it.seq}`, core.now()).changes;
      if (added && to) await mailer.send(to.email, late ? `Still open: ${it.title}` : `Due today: ${it.title}`,
        `Hi ${to.name},\n\n"${it.title}" ${late ? `was due ${fmtDay(it.due)}. It's not too late to sort it out` : 'needs your answer today'}.\n\n${appUrl}/h/${id}\n`);
    }
  }
}
