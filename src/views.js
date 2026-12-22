import { CATEGORIES, LEASE_ANSWERS, PRAISE, REPLY_DAYS, ROOMS, isOpen, turnRole } from './core.js';
import { addDays, daysBetween, fmtDay, fmtLong, fmtMonth, fmtSlot, fmtWhen, localDay } from './dates.js';
import { CHECKED, daysAhead, openProvinces, rulesFor, timesHint } from './rules.js';

// ---- A tiny template: every value is escaped unless it is already markup ----
class Markup { constructor(s) { this.s = s; } toString() { return this.s; } }
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const put = (v) => (v == null || v === false || v === true ? '' : v instanceof Markup ? v.s : Array.isArray(v) ? v.map(put).join('') : escape(v));
export const html = (parts, ...vals) => new Markup(parts.reduce((out, p, i) => out + put(vals[i - 1]) + p));

export const money = (cents) => (cents / 100).toLocaleString('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: cents % 100 ? 2 : 0 });
export const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
const roleName = { renter: 'renter', landlord: 'landlord' };
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const first = (name) => name.split(' ')[0];

const house = (x, wall, door) => html`<g transform="translate(${x} 0)"><path d="M0 150V62h180v88z" fill="${wall}"/><path d="M8 64 50 12l42 52z" fill="${wall}"/><path d="M50 12 92 64H78L50 28z" fill="#0003"/><path d="M0 62h180v7H0z" fill="#0003"/><path d="M14 70h70v80H14z" fill="#ffffff17"/><path d="M24 82h20v38H24zM54 82h20v38H54z" fill="#ffe9b8"/><path d="M24 100h20M54 100h20" stroke="#5a2114" stroke-width="3"/><circle cx="50" cy="46" r="9" fill="#ffe9b8"/><path d="M118 74h16v26h-16zM146 74h16v26h-16z" fill="#ffe9b8"/><path d="M106 108h66l-7-9h-52z" fill="#0004"/><path d="M124 112h30v38h-30z" fill="${door}"/><circle cx="148" cy="132" r="2.5" fill="#fff"/></g>`;
const STREET = html`<svg class="street" aria-hidden="true" preserveAspectRatio="xMidYMax slice" viewBox="0 0 1440 150">${[['#8f3220', '#ffc83d'], ['#a03c28', '#14558f'], ['#7c2a1b', '#f3d9cc'], ['#963522', '#6a2c70'], ['#87301f', '#ffc83d'], ['#a03c28', '#f3d9cc'], ['#7c2a1b', '#14558f'], ['#8f3220', '#6a2c70']].map(([w, d], i) => house(i * 180, w, d))}</svg>`;

/** The whole page. `role` tints the panel; `poll` makes the page watch for the other person's changes. */
export function page({ title, body, user, role = '', flash, version = '', street = false, poll, waiting = 0 }) {
  return html`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Good Terms</title>
<link rel="stylesheet" href="/assets/style.css?v=${version}"><script src="/assets/app.js?v=${version}" defer></script></head>
<body class="${role}"${poll ? html` data-poll="${poll.url}" data-rev="${poll.rev}"` : ''}>
<header class="bar"><div class="wrap"><a class="brand" href="/">Good Terms</a>${user ? html`<nav aria-label="Account"><a href="/homes">Homes</a><a href="/listings">Listings${waiting ? ` (${waiting})` : ''}</a><a href="/account">${first(user.name)}</a></nav>` : html`<nav aria-label="Account"><a href="/login">Sign in</a></nav>`}</div></header>
${street && STREET}<main class="wrap${street ? ' under' : ''}">${flash && html`<p class="flash" role="status">${flash}</p>`}${body}</main></body></html>`.s;
}
export const field = (label, input, hint) => html`<label>${label}${hint && html`<span class="small">${hint}</span>`}${input}</label>`;
export const post = (action, body, cls = '') => html`<form method="post" action="${action}" class="${cls}">${body}</form>`;
export const button = (action, label, cls = '', hidden = {}, sure = '') => post(action, html`${Object.entries(hidden).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<button class="${cls}"${sure && html` data-confirm="${sure}"`}>${label}</button>`, 'inline');

// ---- Before signing in ----
export const landing = () => html`<section class="panel hero"><h1>Look after the home together</h1><p>One shared place for a renter and a landlord. Find a place, sort out repairs, agree on dates, and build a track record from promises you both kept.</p>
<div class="acts"><a class="btn go" href="/signup">Create an account</a><a class="btn" href="/login">Sign in</a></div></section>
<section class="fair"><h2>How the track record stays fair</h2>${RULES}</section>`;
const RULES = html`<ul class="rules"><li><h3>Actions count, opinions don't</h3><p>Your record shows what each person agreed to do, and whether it happened by the date.</p></li>
<li><h3>Both people are measured</h3><p>Landlords on replies, repairs and visits. Renters on rent dates, replies and access.</p></li>
<li><h3>Asking for help never hurts you</h3><p>Reporting a repair isn't scored. Agreeing on a new date before the old one passes isn't a miss.</p></li>
<li><h3>Your record belongs to you</h3><p>Listings show places, not people, and nobody can search for you. You choose what to share, and when to stop.</p></li></ul>`;
export const signUp = (next, askCode) => html`<section class="panel narrow"><h1>Create an account</h1>${post('/signup', html`<input type="hidden" name="next" value="${next}">
${field('Your name', html`<input name="name" autocomplete="name" required maxlength="60">`)}${field('Email', html`<input name="email" type="email" autocomplete="email" required maxlength="200">`)}
${field('Password', html`<input name="password" type="password" autocomplete="new-password" required minlength="10" maxlength="200">`, 'At least 10 characters')}
${askCode ? field('Sign-up code', html`<input name="code" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="64">`, 'This is a private test. Ask the person who told you about it.') : ''}<button class="go">Create account</button>`)}
<p>Already have one? <a href="/login${next && `?next=${encodeURIComponent(next)}`}">Sign in</a></p></section>`;
export const signIn = (next) => html`<section class="panel narrow"><h1>Sign in</h1>${post('/login', html`<input type="hidden" name="next" value="${next}">
${field('Email', html`<input name="email" type="email" autocomplete="email" required>`)}${field('Password', html`<input name="password" type="password" autocomplete="current-password" required>`)}<button class="go">Sign in</button>`)}
<p><a href="/forgot">Forgot your password?</a></p><p>New here? <a href="/signup${next && `?next=${encodeURIComponent(next)}`}">Create an account</a></p></section>`;
export const forgot = (enabled) => html`<section class="panel narrow"><h1>Reset your password</h1>${enabled ? post('/forgot', html`${field('Email', html`<input name="email" type="email" autocomplete="email" required>`)}<button class="go">Email me a link</button>`)
  : html`<p>Email isn't set up on this server yet, so passwords can't be reset here. Please contact whoever runs it.</p>`}</section>`;
export const reset = (token) => html`<section class="panel narrow"><h1>Choose a new password</h1>${post(`/reset/${token}`, html`${field('New password', html`<input name="password" type="password" autocomplete="new-password" required minlength="10" maxlength="200">`, 'At least 10 characters')}<button class="go">Save and sign in</button>`)}</section>`;
export const problem = (title, message, back) => html`<section class="panel narrow"><h1>${title}</h1><p>${message}</p><p><a class="btn" href="${back ?? '/'}">Go back</a></p></section>`;

// ---- Homes ----
export const homes = (list) => html`<section class="panel"><h1>Your homes</h1>${list.length ? html`<ul class="list">${list.map((h) => html`<li><a href="/h/${h.id}"><b>${h.label}</b><span class="small">You're the ${roleName[h.role]}${h.closed ? ', closed' : ''}</span></a>${h.waiting ? html`<span class="badge">${h.waiting} for you</span>` : ''}</li>`)}</ul>` : html`<p>Add the home you rent, or one you rent out. You'll get a link to invite the other person.</p>`}
<p><a class="btn go" href="/homes/new">Add a home</a></p></section>`;
/** Where a home is decides its rules. Quebec and the territories come later. */
export const provinceField = (chosen) => field('Province', html`<select name="province" required><option value="">Choose</option>${openProvinces.map(([k, t]) => html`<option value="${k}"${k === chosen ? html` selected` : ''}>${t}</option>`)}</select>`, "Good Terms isn't ready for Quebec or the territories yet.");
/** The basics of renting in one province, with a link to the official source. */
export const rulesCard = (p) => { const r = rulesFor(p), about = (title, t) => (t ? html`<p><b>${title}</b><br>${t}</p>` : ''); return html`<details><summary>Renting in ${r.name}: the basics</summary>${about('Deposits', r.deposit)}${about('Lease', `${/^the (lease|rental agreement)$/.test(r.lease) ? 'Put it in writing, and each keep a signed copy' : `Use ${r.lease}`}. ${r.leaseNote ?? ''}`)}${about('Landlord visits', r.entry)}${about('Rent increases', r.increase)}${about('When it ends', r.end)}<p class="small">Exceptions exist, and rules change. This is general information, checked ${fmtLong(CHECKED)}, not legal advice. <a href="${r.office[1]}">${r.office[0]}</a></p></details>`; };
/** Beside a form where a landlord suggests coming over. */
const entryNote = (p) => html`<p class="small"><b>In ${rulesFor(p).name}:</b> ${rulesFor(p).entry} Agreeing on a time here doesn't replace that notice.</p>`;
const homeFields = (h = {}) => html`${provinceField(h.province)}${field('Name for this home', html`<input name="label" required maxlength="60" value="${h.label}" placeholder="King Street condo">`)}
${field('Address', html`<input name="address" maxlength="160" autocomplete="off" value="${h.address}">`, 'Optional. Only the two of you see it.')}
<div class="two">${field('Monthly rent', html`<input name="rent" inputmode="decimal" required value="${h.rent_cents ? (h.rent_cents / 100).toFixed(h.rent_cents % 100 ? 2 : 0) : ''}" placeholder="2350">`)}${field('Due day of the month', html`<input name="rent_day" type="number" min="1" max="31" required value="${h.rent_day ?? 1}">`)}</div>
${field('Lease end date', html`<input name="lease_end" type="date" value="${h.lease_end}">`, 'Leave empty if it is month to month')}`;
export const newHome = () => html`<section class="panel narrow"><h1>Add a home</h1>${post('/homes/new', html`<fieldset><legend>You are the</legend><label class="check"><input type="radio" name="role" value="renter" required>Renter</label><label class="check"><input type="radio" name="role" value="landlord" required>Landlord</label></fieldset>${homeFields()}<button class="go">Add home</button>`)}</section>`;
export const invitation = (i, user, token) => html`<section class="panel"><h1>${i.inviter} invited you to ${i.label}</h1><p>You'd join as the <b>${roleName[i.role]}</b>.</p>
<dl><dt>Rent</dt><dd>${money(i.rent_cents)}, due on the ${ordinal(i.rent_day)}</dd><dt>Lease ends</dt><dd>${i.lease_end ? fmtLong(i.lease_end) : 'Month to month'}</dd></dl>
<h2>What you're both agreeing to</h2><ul class="plain"><li>The landlord replies to a repair within ${plural(REPLY_DAYS.normal, 'day')}, or ${plural(REPLY_DAYS.urgent, 'day')} if it's urgent.</li><li>Visits happen at a time the renter has picked.</li><li>Kept and missed dates go on each person's own record. Both of you can see it for this home.</li></ul>${RULES}
${user ? button(`/invite/${token}`, `Join as the ${roleName[i.role]}`, 'go') : html`<div class="acts"><a class="btn go" href="/signup?next=${encodeURIComponent(`/invite/${token}`)}">Create an account to join</a><a class="btn" href="/login?next=${encodeURIComponent(`/invite/${token}`)}">I have an account</a></div>`}</section>`;

/** The frame around every tab of one home. */
export function homeFrame({ v, tab, unread, waiting, invite, origin }, body) {
  const { home, me, other } = v, base = `/h/${home.id}`;
  const tabs = [['', 'Home'], ['/messages', unread ? `Messages (${unread})` : 'Messages'], ['/lease', 'Lease'], ['/record', 'Record']];
  return html`<section class="panel app"><div class="top"><div><h1>${home.label}</h1><p>${other ? `You're ${me.role === 'renter' ? 'renting from' : 'renting to'} ${other.name}` : `You're the ${roleName[me.role]}`}</p></div><span class="badge">${home.closed ? 'Closed' : waiting ? `${waiting} for you` : 'All clear'}</span></div>
<nav class="tabs" aria-label="This home">${tabs.map(([p, t]) => html`<a href="${base}${p}"${tab === p ? html` aria-current="page"` : ''}>${t}</a>`)}</nav><div class="body">
${!other && !home.closed ? html`<div class="item turn"><h2>Invite your ${me.role === 'renter' ? 'landlord' : 'renter'}</h2><p>Send them this private link. It works once and lasts 14 days. Deadlines start when they join.</p>${invite ? html`<div class="copy"><input readonly aria-label="Invitation link" value="${origin}/invite/${invite.token}"><button type="button" data-copy>Copy link</button></div>` : ''}${button(`${base}/invite`, 'Make a new link')}</div>` : ''}${body}</div></section>`;
}

const ORDER = ['reply', 'choose', 'booked', 'confirm', 'closed'];
const steps = (it) => html`<div class="steps" role="img" aria-label="Step ${ORDER.indexOf(it.stage) + 1} of 5">${ORDER.map((_, n) => html`<i class="${n <= ORDER.indexOf(it.stage) ? 'on' : ''}"></i>`)}</div>`;
const slotRow = (today, n, far, [from, to]) => html`<fieldset class="slot"><legend>${n ? `Time ${n + 1}, optional` : 'A time that works'}</legend><input type="date" name="date${n}" aria-label="Date" min="${today}" max="${addDays(today, far)}"${n ? '' : html` required`}><input type="time" name="start${n}" aria-label="From" value="09:00" min="${from}" max="${to}"><input type="time" name="end${n}" aria-label="To" value="11:00" min="${from}" max="${to}"></fieldset>`;
/** visit: a landlord coming to a renter's home, not someone viewing a listing. */
export const slotRows = (today, province, { urgent = false, visit = true } = {}) => { const row = (n) => slotRow(today, n, daysAhead(province, visit), rulesFor(province).hours.map((h) => `${String(h).padStart(2, '0')}:00`));
  return html`${row(0)}<details><summary>Add more times</summary><div class="more">${row(1)}${row(2)}</div></details><p class="small">${timesHint(province, { urgent, visit })}</p>`; };
export const noteField = (label = 'Add a note, optional') => field(label, html`<textarea name="note" rows="2" maxlength="1000"></textarea>`);

function itemCard(it, v, today, ended) {
  const { me, other, home } = v, mine = turnRole(it) === me.role && !ended, open = isOpen(it) && !ended, who = other ? first(other.name) : `the ${me.role === 'renter' ? 'landlord' : 'renter'}`;
  const visit = it.kind === 'visit', at = (a) => `/h/${home.id}/items/${it.id}/${a}`, seq = { seq: it.seq }, hid = html`<input type="hidden" name="seq" value="${it.seq}">`;
  const booked = it.slot && fmtSlot(it.slot), by = it.due && fmtDay(it.due);
  const offer = (a, label) => post(at(a), html`${hid}${slotRows(today, home.province, { urgent: it.urgent })}${entryNote(home.province)}${noteField()}<button class="go">${label}</button>`);
  let msg, acts = '';
  if (it.stage === 'closed') msg = 'Finished.';
  else if (it.stage === 'withdrawn') msg = 'Cancelled.';
  else if (ended) msg = 'This was still open when the home was closed.';
  else if (!other) msg = `Ready for ${who} once they join.`;
  else if (mine) {
    if (it.stage === 'reply') { msg = `Reply by ${by}. Offer times that work for you.`; acts = offer('offer', 'Send these times'); }
    if (it.stage === 'choose') { msg = `Pick a time that suits you by ${by}.`; acts = html`<div class="choices">${it.slots.map((s, n) => button(at('pick'), fmtSlot(s), '', { ...seq, slot: n }))}</div><details><summary>None of these work</summary>${post(at('others'), html`${hid}${noteField('When would work better?')}<button>Ask for other times</button>`)}</details>`; }
    if (it.stage === 'booked') { msg = `Booked for ${booked}.`; acts = html`${button(at('done'), visit ? 'The visit is done' : 'The repair is done', 'go', seq)}<details><summary>Suggest new times</summary>${offer('move', 'Send new times')}</details>${today >= it.due ? html`<details><summary>I couldn't get in</summary><p class="small">${who} will be asked whether they agree. It only counts if they do.</p>${post(at('noaccess'), html`${hid}${noteField('What happened?')}<button>Send</button>`)}</details>` : ''}`; }
    if (it.stage === 'confirm') { msg = visit ? `${who} says the visit is done. Did it go as agreed?` : `${who} says this is fixed. Is it working? Please answer by ${by}.`; acts = html`${button(at('confirm'), visit ? 'Yes, all good' : 'Yes, it works', 'go', seq)}<details><summary>It needs another look</summary>${post(at('notyet'), html`${hid}${noteField('What still needs doing?')}<button>Send</button>`)}</details>`; }
  } else msg = { reply: `${who} will reply by ${by}. You don't need to chase.`, choose: `${who} is picking a time, by ${by}.`, booked: `Booked for ${booked}.`, confirm: `Waiting for ${who} to confirm, by ${by}.` }[it.stage];
  if (open && other && it.overdue) msg = mine ? `This was due ${by}. It's not too late to sort it out.${it.stage === 'booked' ? ` It was booked for ${booked}.` : ''}` : `${who} was due to act by ${by}. This has gone on the record, and they can still sort it out.`;
  const said = it.praise.find((p) => p.from_id === me.user_id);
  const starter = me.role === (visit ? 'landlord' : 'renter');
  return html`<article class="item${mine && other ? ' turn' : ''}"><div class="head"><h3>${it.title}</h3>${it.urgent && open ? html`<span class="tag">Urgent</span>` : ''}</div>${it.stage === 'withdrawn' ? '' : steps(it)}
<p class="small">${visit ? 'Visit' : 'Repair'}, ${it.room.toLowerCase()}</p>${it.details && html`<p class="pre">${it.details}</p>`}${photos(it.files, home.id)}<p>${msg}</p>${acts}
${it.stage === 'closed' && other && !ended ? (said ? html`<p class="small">You called ${who} ${said.word.toLowerCase()}.</p>` : html`<p class="small">What went well with ${who}? This is optional.</p><div class="acts">${PRAISE.map((w) => button(at('praise'), w, '', { word: w }))}</div>`) : ''}
<details><summary>What happened so far</summary><ol class="log">${it.events.map((e) => html`<li><b>${e.user_id ? (e.user_id === me.user_id ? 'You' : who) : 'This'}</b> ${e.text} <span class="small">${fmtWhen(e.at, home.zone)}</span>${e.note && html`<p class="pre">${e.note}</p>`}</li>`)}</ol>
${open ? html`${post(at('note'), html`${hid}${field('Add a note', html`<textarea name="note" rows="2" maxlength="1000" required></textarea>`)}<button>Add note</button>`)}${upload(home.id, it.id)}${starter && it.stage !== 'confirm' ? button(at('withdraw'), 'Cancel this request', 'quiet', seq) : ''}` : ''}</details></article>`;
}
const upload = (homeId, itemId) => html`<form method="post" enctype="multipart/form-data" action="/h/${homeId}/files"><input type="hidden" name="item" value="${itemId ?? ''}">${itemId ? field('Add a photo', html`<input type="file" name="file" accept="image/jpeg,image/png,image/webp" required>`) : field('Add a file', html`<input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" required>`, 'PDF or photo, up to 10 MB')}<button>${itemId ? 'Add photo' : 'Add file'}</button></form>`;
const photos = (files, homeId) => files.length ? html`<div class="photos">${files.map((f) => html`<a href="/h/${homeId}/files/${f.id}"><img src="/h/${homeId}/files/${f.id}" alt="Photo: ${f.name}" loading="lazy"></a>`)}</div>` : '';

export function homeTab({ v, items, claims, change, today, leaseWaiting }) {
  const { home, me, other } = v, ended = home.closed, mine = items.filter((i) => turnRole(i) === me.role && !ended && other), openTheirs = items.filter((i) => isOpen(i) && !mine.includes(i) && !ended), done = items.filter((i) => !isOpen(i) || ended).sort((a, b) => b.updated - a.updated);
  const card = (i) => itemCard(i, v, today, ended), base = `/h/${home.id}`, renter = me.role === 'renter';
  const yourTurn = [...claims, ...(change && change.by_id !== me.user_id ? [change] : []), ...mine];
  return html`${home.place || ended ? '' : html`<div class="item turn"><h2>Which province is this home in?</h2><p>Visit times, notice and other rules depend on it. Until you choose, we use Ontario's.</p>${post(`${base}/place`, html`${provinceField()}<button class="go">Save</button>`)}</div>`}${yourTurn.length ? html`<h2>Your turn</h2>${change && change.by_id !== me.user_id ? changeCard(change, v) : ''}${claims.map((c) => claimCard(c, base, other))}${mine.map(card)}` : other && !ended && !leaseWaiting ? html`<p class="note">Nothing is waiting on you.</p>` : ''}${leaseWaiting && !ended ? html`<p class="note"><a href="${base}/lease">${plural(leaseWaiting, 'thing')} for you in the Lease tab</a></p>` : ''}
${other && !ended && !items.length ? html`<div class="item"><h2>You and ${first(other.name)} share this home</h2><p>You both see the same things here. A few ways to start:</p><ul class="plain"><li><a href="${base}/messages">Say hello to ${first(other.name)}</a></li><li><a href="${base}/lease">Check the rent and lease dates</a></li><li><a href="${base}/record">See how your track record works</a></li></ul></div>` : ''}${ended ? html`<p class="note">This home is closed. Its history stays here for both of you.</p>` : html`<details class="new"><summary class="btn go">${renter ? 'Report something' : 'Ask to visit'}</summary><form class="item" method="post" action="${base}/items" enctype="multipart/form-data">
${field(renter ? 'What needs attention?' : 'Why do you need to visit?', html`<input name="title" required maxlength="80" placeholder="${renter ? 'Bathroom fan is noisy' : 'Yearly smoke alarm check'}">`)}${field('Where', html`<select name="room">${ROOMS.map((r) => html`<option>${r}</option>`)}</select>`)}
${field('Details', html`<textarea name="details" rows="3" maxlength="2000"></textarea>`, 'Optional')}${renter ? html`${field('Photo', html`<input type="file" name="file" accept="image/jpeg,image/png,image/webp">`, 'Optional, up to 10 MB')}<label class="check"><input type="checkbox" name="urgent" value="1">Urgent: heat, water, power or safety</label><p class="small">If anyone is in danger, call 911 first.</p>` : html`${slotRows(today, home.province)}${entryNote(home.province)}`}<button class="go">Send</button></form></details>`}
${openTheirs.length ? html`<h2>${other ? `With ${first(other.name)}` : 'Waiting for them to join'}</h2>${openTheirs.map(card)}` : ''}${done.length ? html`<h2>Finished</h2>${done.map((i) => (i.stage === 'closed' && other && !ended && !i.praise.some((p) => p.from_id === me.user_id) ? card(i) : html`<details class="past"><summary><b>${i.title}</b><span class="small">${i.stage === 'withdrawn' ? 'Cancelled' : i.stage === 'closed' ? 'Finished' : 'Left open'} ${fmtDay(localDay(i.updated, home.zone))}</span></summary>${card(i)}</details>`))}` : ''}
${renter && other && !ended ? html`<details><summary>${first(other.name)} came by without agreeing a time</summary>${post(`${base}/claims`, html`<p class="small">${first(other.name)} will be asked whether they agree. It only counts if they do.</p>${field('Which day?', html`<input type="date" name="day" max="${today}" min="${addDays(today, -30)}" required>`)}<button>Send</button>`)}</details>` : ''}`;
}
const claimCard = (c, base, other) => html`<article class="item turn"><h3>${c.label}</h3><p>${first(other.name)} says this happened. It goes on your record only if you agree.</p><div class="acts">${button(`${base}/record/${c.id}/accept`, "Yes, that's right", 'go')}${button(`${base}/record/${c.id}/dispute`, 'I see it differently')}</div></article>`;
const NAMES = { label: 'Name', province: 'Province', address: 'Address', rent_cents: 'Rent', rent_day: 'Rent due day', lease_end: 'Lease ends' };
const showField = (k, x) => (k === 'province' ? rulesFor(x).name : k === 'rent_cents' ? money(x) : k === 'rent_day' ? ordinal(x) : k === 'lease_end' ? (x ? fmtLong(x) : 'Month to month') : x || 'None');
const changeCard = (c, v) => { const mine = c.by_id === v.me.user_id, at = `/h/${v.home.id}/changes/${c.id}`;
  return html`<article class="item${mine ? '' : ' turn'}"><h3>${c.data.closed ? `${mine ? 'You' : first(v.other.name)} suggested closing this home` : `${mine ? 'You' : first(v.other.name)} suggested a change`}</h3>${c.data.closed ? html`<p>Close it when the tenancy has ended. The history stays, and nothing new can be added.</p>` : html`<dl>${Object.entries(c.data).map(([k, x]) => html`<dt>${NAMES[k]}</dt><dd>${showField(k, v.home[k])} to ${showField(k, x)}</dd>`)}</dl><p class="small">This updates the shared details here. It isn't a legal notice or a lease amendment.</p>`}
<div class="acts">${mine ? button(`${at}/no`, 'Take it back') : html`${button(`${at}/yes`, 'I agree', 'go')}${button(`${at}/no`, 'Not right')}`}</div></article>`; };

export const messagesTab = ({ v, list }) => { const { home, me, other } = v;
  const tips = me.role === 'renter' ? ['Thanks for sorting that out.', 'Could we find another time?'] : ['Thanks for letting me know.', 'Is everything working well?'];
  return html`<div class="msgs">${list.length ? list.map((m) => html`<div class="msg${m.user_id === me.user_id ? ' me' : ''}"><p class="pre">${m.body}</p><span class="small">${fmtWhen(m.at, home.zone)}</span></div>`) : html`<p class="note">No messages yet. For repairs, use the Home tab so dates are tracked.</p>`}</div>
${home.closed ? '' : html`<form method="post" action="/h/${home.id}/messages" id="compose">${field(`Message ${other ? first(other.name) : ''}`, html`<textarea name="body" id="body" rows="3" maxlength="2000" required></textarea>`)}<button class="go">Send</button></form><div class="acts">${tips.map((t) => html`<button type="button" data-fill="body" data-text="${t}">${t}</button>`)}</div>`}`; };

export function leaseTab({ v, lease, rents, files, change, today }) {
  const { home, me, other } = v, base = `/h/${home.id}`, mineSet = LEASE_ANSWERS[me.role], theirSet = LEASE_ANSWERS[me.role === 'renter' ? 'landlord' : 'renter'], who = other && first(other.name), left = home.lease_end && daysBetween(today, home.lease_end);
  const say = (a, t) => button(`${base}/lease`, t, '', { answer: a });
  const check = !other ? html`<p class="note">You can both do this once they've joined.</p>` : html`<div class="item${!lease.mine && lease.waiting ? ' turn' : ''}">${!lease.mine ? html`<p>${lease.waiting ? `${who} has answered. ` : ''}Your answer stays private until you've both replied, so nobody has to go first.</p><div class="choices">${Object.entries(mineSet).map(([k, t]) => say(k, t))}</div>`
    : !lease.both ? html`<p>You chose <b>${mineSet[lease.mine]}</b>. ${who} hasn't answered yet, so this is still private.</p>${say('', 'Change my answer')}`
      : html`<p>You: <b>${mineSet[lease.mine]}</b><br>${who}: <b>${theirSet[lease.theirs]}</b></p><p>${lease.mine === lease.theirs && lease.mine !== 'change' ? 'You both want the same thing. The next step is to confirm the details in writing.' : 'You have different plans right now. Talking early gives you both time.'}</p><div class="acts"><a class="btn go" href="${base}/messages">Start the conversation</a>${button(`${base}/lease/clear`, 'Ask again')}</div>`}</div>`;
  return html`${home.closed ? '' : html`<h2>${home.lease_end ? (left >= 0 ? `What happens after ${fmtLong(home.lease_end)}?` : 'What would you both like next?') : 'What would you both like next?'}</h2>${check}<p class="small">${rulesFor(home.province).end ? `In ${rulesFor(home.province).name}: ${rulesFor(home.province).end} ` : ''}This check-in is not a legal notice.</p>`}${rulesCard(home.province)}
<h2>Rent dates</h2>${rents.length ? html`<p class="small">One of you enters the day it was paid, and the other agrees. No money moves through Good Terms.</p><ul class="rows">${rents.map((r) => rentRow(r, v, base, today))}</ul>` : html`<p class="note">Months appear here after you've both joined.</p>`}
<h2>Shared files</h2>${files.length ? html`<ul class="list">${files.map((f) => html`<li><a href="${base}/files/${f.id}"><b>${f.name}</b><span class="small">Added by ${f.user_id === me.user_id ? 'you' : who}, ${fmtDay(localDay(f.at, home.zone))}</span></a></li>`)}</ul>` : html`<p class="note">Keep the signed lease and move-in photos here, where you can both find them.</p>`}${home.closed ? '' : upload(home.id)}
<h2>Home details</h2>${change ? changeCard(change, v) : ''}<dl>${Object.keys(NAMES).slice(1).map((k) => html`<dt>${NAMES[k]}</dt><dd>${showField(k, home[k])}</dd>`)}</dl>
${home.closed ? '' : html`<details><summary>Suggest a change</summary>${post(`${base}/changes`, html`${homeFields(home)}${other ? html`<label class="check"><input type="checkbox" name="notice" value="1">If the rent is going up: the official written notice was given, and the increase follows the rules</label><p class="small">In ${rulesFor(home.province).name}: ${rulesFor(home.province).increase}</p>` : ''}<button>${other ? `Send to ${who}` : 'Save'}</button>`)}</details><details><summary>The tenancy has ended</summary>${post(`${base}/changes`, html`<p>${other ? `${who} will be asked to agree. ` : ''}The history stays for both of you, and nothing new can be added.</p><input type="hidden" name="close" value="1"><button data-confirm="Close this home?">Close this home</button>`)}</details>`}`;
}
function rentRow(r, v, base, today) {
  const mine = r.by_id === v.me.user_id, who = v.other && first(v.other.name), late = r.paid_on ? daysBetween(r.due, r.paid_on) : 0, at = `${base}/rent/${r.period}`;
  const enter = (label) => post(at, html`${field(label, html`<input type="date" name="day" max="${today}" value="${r.paid_on ?? (today < r.due ? today : r.due)}" required>`)}<button>Save</button>`, 'row');
  return html`<li><div class="head"><b>${fmtMonth(r.period)}</b><span class="small">Due ${fmtDay(r.due)}</span></div>${r.agreed ? html`<p>Paid ${fmtDay(r.paid_on)}${late > 0 ? `, ${plural(late, 'day')} late` : ', on time'}. You both agreed.</p>`
    : v.home.closed ? html`<p>Not agreed.</p>` : r.paid_on ? (mine ? html`<p>You said it was paid ${fmtDay(r.paid_on)}. Waiting for ${who}.</p><details><summary>Correct the date</summary>${enter('Day it was paid')}</details>`
      : html`<div class="item turn"><p>${who} says it was paid ${fmtDay(r.paid_on)}.</p><div class="acts">${button(`${at}/agree`, 'I agree', 'go', { day: r.paid_on })}</div><details><summary>I have a different date</summary>${enter('Day it was paid')}</details></div>`) : html`<details><summary>Enter the day it was paid</summary>${enter('Day it was paid')}</details>`}</li>`;
}

// ---- The record ----
const missLine = (c) => `${c.label}${c.days_late ? `, ${plural(c.days_late, 'day')} late` : ''}.`;
export const area = (a, extra) => html`<div class="cat"><div class="head"><b>${a.name}</b><span>${a.total ? `${a.kept} of ${a.total}` : 'Nothing yet'}</span></div><div class="dots" aria-hidden="true">${a.list.slice(-60).map((c) => html`<i class="${c.kept ? '' : 'no'}"></i>`)}</div>${a.list.filter((c) => !c.kept).map(extra)}</div>`;
export const praiseChips = (list) => !list.some((p) => p.n) ? html`<p>Nothing yet</p>` : html`<div class="chips">${list.filter((p) => p.n).map((p) => html`<span>${p.word} ${p.n}</span>`)}</div>`;
export function recordTab({ v, mine, theirs, all, shares, origin }) {
  const { home, me, other } = v, base = `/h/${home.id}`, who = other && first(other.name), acc = `/share/${me.role}`;
  const own = (c) => html`<div class="note"><p>${missLine(c)}${c.excused ? html` <b>${who} said this was fine.</b>` : ''}${c.reason ? html` You said: ${c.reason}` : ''}</p><details><summary>${c.reason ? 'Edit your explanation' : 'Explain what happened'}</summary>${post(`${base}/record/${c.id}/reason`, html`<input name="reason" aria-label="What happened" maxlength="200" required value="${c.reason}"><button>Save</button>`, 'row')}</details></div>`;
  const their = (c) => html`<div class="note"><p>${missLine(c)}${c.reason ? ` ${who} said: ${c.reason}` : ''}</p>${c.excused ? html`<p class="small">You said this was fine.</p>` : button(`${base}/record/${c.id}/excuse`, 'This was fine with me')}</div>`;
  const disputed = mine.open.filter((c) => c.status === 'disputed');
  return html`<div>${mine.total ? html`<p class="big">${mine.kept} of ${mine.total}</p><p>commitments you kept in this home</p>` : html`<h2>Your record starts here</h2><p>It fills in as you reply, agree on times and keep dates.</p>`}</div><div>${mine.areas.map((a) => area(a, own))}</div>
${disputed.length ? html`<div class="note"><b>You see these differently, so they don't count:</b> ${disputed.map((c) => c.label).join('; ')}</div>` : ''}
${other ? html`<div><p class="small">${who} says you are</p>${praiseChips(mine.praise)}</div><details><summary>${who} kept ${theirs.kept} of ${theirs.total}</summary>${theirs.areas.map((a) => area(a, their))}</details>` : ''}
<h2>Share your record</h2><div class="item"><p>Take your history to your next ${me.role === 'renter' ? 'home' : 'renter'}. A link shows your record as a ${roleName[me.role]} across every home: <b>${all.kept} of ${all.total}</b> kept.</p>
${post(acc, html`<input type="hidden" name="home" value="${home.id}"><fieldset><legend>What to include</legend>${Object.entries(CATEGORIES[me.role]).map(([k, t]) => html`<label class="check"><input type="checkbox" name="show" value="${k}" checked>${t}</label>`)}</fieldset><p class="small">They'll see your first name, dates missed, your explanations, and which areas you left out. They won't see addresses, titles or messages.</p><button class="go">Make a 14-day link</button>`)}
${shares.map((s) => html`<div class="note"><div class="copy"><input readonly aria-label="Share link" value="${origin}/s/${s.token}"><button type="button" data-copy>Copy link</button></div><p class="small">Works until ${fmtDay(localDay(s.expires))}${s.hidden.length ? `, with ${plural(s.hidden.length, 'area')} left out` : ''}</p>${button(`/share/${s.id}/stop`, 'Stop sharing', '', { home: home.id })}</div>`)}</div>`;
}
export const sharedRecord = (s) => html`<section class="panel"><h1>${s.name} shared a ${roleName[s.role]} record with you</h1>${s.total ? html`<p class="big">${s.kept} of ${s.total}</p><p>commitments kept across ${plural(s.homes, 'home')}</p>` : html`<p>There's nothing on this record yet.</p>`}
<div>${s.areas.map((a) => area(a, (c) => html`<p class="note">${c.days_late ? `${plural(c.days_late, 'day')} late` : 'Missed'}.${c.excused ? ' The other person said this was fine.' : ''}${c.reason ? ` ${s.name} said: ${c.reason}` : ''}</p>`))}</div>
${s.hidden.length ? html`<p class="note"><b>Left out by ${s.name}:</b> ${s.hidden.join('; ')}</p>` : ''}<div><p class="small">What the other person said</p>${praiseChips(s.praise)}</div>
<p class="small">This link works until ${fmtDay(localDay(s.expires))}. ${s.name} chose to share it and can stop at any time. Good Terms doesn't check anyone's identity, and this is not a credit report or a tenant screening report.</p></section>`;

export const account = (user, moderator) => html`<section class="panel narrow"><h1>Your account</h1><p>${user.email}</p>${post('/account/name', html`${field('Your name', html`<input name="name" required maxlength="60" value="${user.name}">`)}<button>Save name</button>`)}
<h2>Your profiles</h2><p>What people see before you agree, and what stays private until you do.</p><p><a class="btn" href="/profile">Open your profiles</a></p>
<h2>Your data</h2><p><a class="btn" href="/account/export">Download my data</a></p>${moderator ? html`<p><a href="/reports">Moderator page</a></p>` : ''}${button('/logout', 'Sign out')}
<details><summary>Delete my account</summary>${post('/account/delete', html`<p>This removes your name, email, password, profiles and share links, and closes your homes. It also deletes your listings and enquiries. Shared history, such as repairs, messages and files, stays with the other person without your name.</p>${field('Your password', html`<input name="password" type="password" autocomplete="current-password" required>`)}<button class="danger">Delete my account</button>`)}</details></section>`;
