// Deadlines are whole calendar days in the home's local time, stored as YYYY-MM-DD.
export const ZONE = 'America/Toronto';

const zones = new Map();
const partsIn = (zone) => {
  if (!zones.has(zone)) zones.set(zone, new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  return zones.get(zone);
};

/** Local wall-clock time as YYYY-MM-DDTHH:MM, which sorts and compares as text. */
export function localStamp(ms, zone = ZONE) {
  const p = Object.fromEntries(partsIn(zone).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export const localDay = (ms, zone) => localStamp(ms, zone).slice(0, 10);

const utc = (day) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day, n) => new Date(utc(day) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 864e5);
export const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(utc(s)) && addDays(s, 0) === s;
export const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s ?? '');

/** The day rent is due in a YYYY-MM period. Day 31 becomes the last day of a short month. */
export function rentDue(period, dayOfMonth) {
  const [y, m] = period.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${period}-${String(Math.min(dayOfMonth, last)).padStart(2, '0')}`;
}

const show = (options) => {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', ...options });
  return (day) => f.format(new Date(utc(day)));
};
export const fmtDay = show({ weekday: 'short', month: 'short', day: 'numeric' });
export const fmtLong = show({ month: 'long', day: 'numeric', year: 'numeric' });
export const fmtMonth = (period) => show({ month: 'long', year: 'numeric' })(`${period}-01`);
export function fmtTime(t) {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}
export const fmtSlot = (s) => `${fmtDay(s.date)}, ${fmtTime(s.start)} to ${fmtTime(s.end)}`;
export const fmtWhen = (ms, zone) => { const s = localStamp(ms, zone); return `${fmtDay(s.slice(0, 10))}, ${fmtTime(s.slice(11))}`; };
