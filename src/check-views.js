// The move-in and move-out checks, room by room.
import { KINDS, PHOTOS, STATES } from './checks.js';
import { daysBetween, fmtLong, localDay } from './dates.js';
import { checkRules } from './rules.js';
import { button, field, first, html, join, post } from './views.js';

export const slug = (room) => `room-${[...room.toLowerCase()].map((ch) => (/[a-z0-9]/.test(ch) ? ch : '-')).join('')}`;
const when = (ms, v) => fmtLong(localDay(ms, v.home.zone)), who = (v, x) => `${x.name}${x.user_id === v.me.user_id ? ' (you)' : ''}`, names = (list) => join(list.map((p) => first(p.name)));

/** What the province says. Our check never replaces an official report. */
function rules({ place: province, id }) {
  if (!province) return html`<p class="note">Some provinces require an official report. <a href="/h/${id}">Choose your province</a> to see what yours says.</p>`;
  const r = checkRules(province), at = r.form ?? r.office;
  return html`<div class="note"><p><b>In ${r.name}:</b> ${r.text}</p><p>${r.form ? (r.needed ? "This check doesn't replace the official report. Use it to agree on what to write there." : "This check isn't the official report, but it can help you fill one in.") : 'This check is your own shared record, not a legal form.'} <a href="${at[1]}">${at[0]}</a></p></div>`;
}
const photo = (v, room) => (id, n) => html`<a href="/h/${v.home.id}/files/${id}"><img src="/h/${v.home.id}/files/${id}" alt="${room}, photo ${n + 1}" loading="lazy"></a>`;
const entry = (v, e, open) => html`<div class="seen"><p><span class="state ${e.state}">${STATES[e.state]}</span></p>${e.note ? html`<p class="pre">${e.note}</p>` : ''}${e.photos.length ? html`<div class="photos">${e.photos.map(photo(v, e.room))}</div>` : ''}<p class="small">${who(v, e)}, ${when(e.at, v)}</p>${open && !e.kept && e.user_id === v.me.user_id ? button(`/h/${v.home.id}/check/notes/${e.id}/delete`, 'Take this back', 'quiet', {}, 'Take this note and its photos back?') : ''}</div>`;
const addForm = (at, room) => html`<form method="post" enctype="multipart/form-data" action="${at}/rooms">${room ? html`<input type="hidden" name="room" value="${room}">` : field('Which room or area?', html`<input name="room" required maxlength="40" placeholder="Second bedroom">`)}
<fieldset><legend>How does it look?</legend>${Object.entries(STATES).map(([k, t]) => html`<label class="check"><input type="radio" name="state" value="${k}" required>${t}</label>`)}</fieldset>
${field('What do you see?', html`<textarea name="note" rows="2" maxlength="1000"></textarea>`, 'Optional if it looks good')}${field('Photos', html`<input type="file" name="photos" accept="image/*" multiple data-shrink="${PHOTOS}">`, `Optional, up to ${PHOTOS} at a time. Leave people and private things out.`)}<button class="go">Add</button></form>`;

function answers(v, k, at) {
  const { me } = v, open = !k.done && !v.home.closed;
  const list = k.answers.length ? html`<ul class="rows">${k.answers.map((a) => html`<li><p><b>${who(v, a)}</b> ${a.agree ? 'agreed' : 'saw something differently'} on ${when(a.at, v)}${a.current ? '' : ', before the latest changes'}.</p>${a.note ? html`<p class="pre">${a.note}</p>` : ''}</li>`)}</ul>` : '';
  if (k.done) return html`<div class="item"><h2>Everyone agreed</h2>${list}<p>This check is locked, so nothing in it can change.</p></div>`;
  if (!open) return html`<div class="item"><h2>Not agreed by everyone</h2>${list}<p>This home is closed, so the check stays as it is.</p></div>`;
  const rest = k.missing.filter((p) => p.user_id !== me.user_id), differ = k.answers.some((a) => a.current && !a.agree), no = html`<details><summary>I see something differently</summary>${post(`${at}/differ`, html`<input type="hidden" name="seq" value="${k.seq}">${field('What do you see differently?', html`<textarea name="note" rows="2" maxlength="1000" required></textarea>`, 'Everyone on the lease can read this. Both views are kept.')}<button>Send</button>`)}</details>`;
  return html`<div class="item${k.turn ? ' turn' : ''}"><h2>${k.mine ? (k.mine.agree ? 'You agreed' : 'You see something differently') : 'Does this look right?'}</h2>${list}
${k.mine ? html`<p>${rest.length ? `Waiting for ${names(rest)}.` : !v.other ? `Waiting for the ${me.role === 'renter' ? 'landlord' : 'renter'} to join.` : differ ? "You don't all agree yet. You can add to a room and answer again, or leave both views as they are." : ''} If anything is added, you'll each be asked again.</p>${k.mine.agree ? no : button(`${at}/agree`, 'I agree now', '', { seq: k.seq })}`
    : html`<p>Answer once you've looked at every room. After someone answers, the notes above stay, and you can only add to them.</p><div class="acts">${button(`${at}/agree`, 'Yes, I agree', 'go', { seq: k.seq })}</div>${no}`}</div>`;
}

export function page({ v, kind, in: start, out, today }) {
  const { home } = v, k = kind === 'in' ? start : out, at = `/h/${home.id}/check/${kind}`, moveOut = kind === 'out', open = k && !k.done && !home.closed;
  const tabs = html`<nav class="acts" aria-label="Checks">${Object.entries(KINDS).map(([x, t]) => html`<a class="btn${x === kind ? ' go' : ''}" href="/h/${home.id}/check/${x}"${x === kind ? html` aria-current="page"` : ''}>${t}</a>`)}</nav>`;
  const dayForm = (label, go) => post(at, html`${field('The day you look around together', html`<input type="date" name="day" value="${k?.day ?? today}" required>`)}<button class="${go}">${label}</button>`);
  if (!k) return html`${tabs}<h2>${moveOut ? 'Check it together when you leave' : 'Check it together when you start'}</h2>${home.closed ? html`<p class="note">This home is closed, and this check wasn't done.</p>` : html`<p>${moveOut ? 'Go room by room again. Your move-in notes and photos show beside the new ones, so you can both see what changed.' : 'Go room by room, and write down what you each see, with photos. It helps you both if there is ever a question about damage.'}</p>
<p>Once everyone on the lease agrees, it locks.${moveOut || daysBetween(localDay(home.created, home.zone), today) < 30 ? '' : ' Already settled in? You can still do this. Everything you add shows its own date.'}</p>${dayForm(`Start the ${KINDS[kind].toLowerCase()}`, 'go')}`}${rules(home)}`;
  const seen = (list, room) => (list ?? []).filter((e) => e.room === room), rooms = k.rooms.filter((r) => open || seen(k.entries, r).length || (moveOut && seen(start?.entries, r).length));
  const room = (r) => { const now = seen(k.entries, r), before = seen(start?.entries, r);
    return html`<section class="item" id="${slug(r)}"><h3>${r}</h3>${moveOut && before.length ? html`<div class="then"><div><h4>Moving in</h4>${before.map((e) => entry(v, e, false))}</div><div><h4>Moving out</h4>${now.length ? now.map((e) => entry(v, e, open)) : html`<p class="small">Nothing yet</p>`}</div></div>` : now.map((e) => entry(v, e, open))}${open ? html`<details><summary>${now.length ? 'Add more' : 'Add what you see'}</summary>${addForm(at, r)}</details>` : ''}</section>`; };
  return html`${tabs}<h2 class="paper">${KINDS[kind]}: ${home.label}</h2><dl><dt>Day</dt><dd>${fmtLong(k.day)}</dd>${home.address ? html`<dt>Address</dt><dd>${home.address}</dd>` : ''}<dt>On the lease</dt><dd>${join(v.people.filter((p) => p.lease).map((p) => p.name))}</dd></dl>${open ? html`<details><summary>Change the day</summary>${dayForm('Save', '')}</details>` : ''}
${moveOut ? html`<p class="small">${start ? (start.done ? '' : "The move-in check wasn't agreed by everyone, so read it as each person's own view. ") : "There's no move-in check to compare with. "}Normal wear from living somewhere usually isn't damage. Good Terms doesn't decide who pays for anything.</p>` : ''}
${rooms.map(room)}${open ? html`<details><summary>Add another room or area</summary>${addForm(at)}</details>` : ''}${k.entries.length ? answers(v, k, at) : html`<p class="note">Once you've added a room, you can each say whether it looks right.</p>`}
${k.entries.length ? html`<div class="acts"><button type="button" data-print>Print or save a copy</button></div>` : ''}${rules(home)}`;
}

const status = (k) => (k.done ? 'Everyone agreed' : k.turn ? 'Waiting for your answer' : k.mine ? "Not agreed by everyone yet" : 'In progress');
/** On the Lease tab. */
export const summary = (v, both, leaving) => html`<h2>Condition of the home</h2><ul class="list">${Object.entries(KINDS).filter(([x]) => x === 'in' || both.out || leaving || v.home.closed).map(([x, t]) => html`<li><a href="/h/${v.home.id}/check/${x}"><b>${t}</b><span class="small">${both[x] ? status(both[x]) : v.home.closed ? "Wasn't done" : 'Not started'}</span></a></li>`)}</ul>`;
/** On the Home tab, while there is something to do. */
export function card(v, both, today) {
  if (v.home.closed || !v.me.lease) return '';
  const at = (x) => `/h/${v.home.id}/check/${x}`, live = ['out', 'in'].filter((x) => both[x] && !both[x].done), fresh = daysBetween(localDay(v.home.created, v.home.zone), today) < 30;
  if (live.length) return live.map((x) => { const k = both[x], said = k.answers.filter((a) => a.current && a.user_id !== v.me.user_id); return html`<div class="item${k.turn ? ' turn' : ''}"><h2>${KINDS[x]}</h2><p>${k.turn ? `${names(said)} ${said.length > 1 ? 'have' : 'has'} answered. Take a look and see if you agree.` : k.mine ? 'You have answered. It finishes once everyone on the lease agrees.' : 'In progress. Anyone on the lease can add what they see.'}</p><div class="acts"><a class="btn${k.turn ? ' go' : ''}" href="${at(x)}">${k.turn ? 'Take a look' : 'Open it'}</a></div></div>`; });
  return !both.in && fresh ? html`<div class="item"><h2>Moving in? Check the home together</h2><p>Take photos of each room and agree on how it looks, so nobody has to argue about it later.</p><div class="acts"><a class="btn" href="${at('in')}">Start the move-in check</a></div></div>` : '';
}
