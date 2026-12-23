// The public front page, for people who aren't signed in.
import { fmtSlot } from './dates.js';
import { openProvinces } from './rules.js';
import { HOUSE, html } from './views.js';

const maple = (x, y, s) => html`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-5 0h10l-2-70h-6z" fill="#4a1a10"/><circle cy="-92" r="38" fill="#e07a24"/><circle cx="-26" cy="-70" r="26" fill="#d96a1c"/><circle cx="27" cy="-72" r="27" fill="#c95a14"/><circle cx="-10" cy="-106" r="18" fill="#f29a3a"/></g>`;
/** One person, facing right. Their arm reaches out at chest height. */
const person = (x, flip, skin, hair, coat, legs) => html`<g transform="translate(${x} 0) scale(${flip ? -1 : 1} 1)"><path d="M-13 344h11l1 50h-11zM3 344h11l1 50H4z" fill="${legs}"/><path d="M-13 390h15v7h-15zM3 390h16v7H3z" fill="#241612"/><path d="M-17 292q17-14 34 0l3 58h-40z" fill="${coat}"/><path d="M2 285q10 1 15 7l3 58H6z" fill="#0002"/><circle cx="1" cy="270" r="14" fill="${skin}"/><path d="M-14 272q-3-19 14-19 14 0 15 11-10 4-19 0-1 7-6 13z" fill="${hair}"/><path d="M8 300q17 8 34 5" fill="none" stroke="${coat}" stroke-width="10" stroke-linecap="round"/><circle cx="46" cy="305" r="5.5" fill="${skin}"/></g>`;
const row = [['#8f3220', '#14558f'], ['#7c2a1b', '#ffc83d'], ['#963522', '#f3d9cc'], ['#87301f', '#6a2c70']];
/** A key changing hands on the front walk, with the sun behind the roofs. */
const SCENE = html`<svg class="scene" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice" role="img" aria-label="A landlord hands a renter the key outside a row of brick houses">
<circle cx="720" cy="200" r="192" fill="#ffc83d"/><g opacity=".45">${[...Array(12)].map((_, i) => html`<path d="M${i * 124 - 20} 400V${212 + (i % 3) * 14}l40-44 40 44h44v190z" fill="#a03c28"/>`)}</g>
${[[-100, 0], [160, 1], [920, 2], [1180, 3]].map(([x, i]) => html`<g transform="translate(${x} 175) scale(1.45)">${HOUSE(0, ...row[i])}</g>`)}
<path d="M520 160h400v240H520z" fill="#a03c28"/><path d="M500 166 720 44l220 122z" fill="#5a2114"/><path d="M548 160 720 65l172 95z" fill="#8f3220"/><circle cx="720" cy="122" r="17" fill="#ffe9b8"/><path d="M703 122h34M720 105v34" stroke="#5a2114" stroke-width="4"/>
${[[552, 194], [810, 194]].map(([x, y]) => html`<path d="M${x} ${y}h78v92h-78z" fill="#ffe9b8"/><path d="M${x} ${y + 46}h78M${x + 39} ${y}v92" stroke="#5a2114" stroke-width="5"/><path d="M${x - 6} ${y + 92}h90v9h-90z" fill="#f3d9cc"/><path d="M${x + 4} ${y + 116}h70v20h-70z" fill="#5a2114"/><path d="M${x + 8} ${y + 116}q8-20 16 0 8-22 16 0 8-20 16 0 7-16 14 0z" fill="#e07a24"/>`)}
<path d="M640 176h160l-14-18H654z" fill="#5a2114"/><path d="M668 190h104v210H668z" fill="#5a2114"/><path d="M677 199h86v201h-86z" fill="#ffe9b8"/><path d="M677 199 646 212v196l31-8z" fill="#14558f"/><circle cx="654" cy="312" r="3.5" fill="#fff"/>
${maple(470, 400, 1.5)}${maple(968, 400, 1.25)}
<path d="M0 396h1440v24H0z" fill="#f3d9cc"/><path d="M650 396h140l24 24H626z" fill="#ffe9b8"/>
${person(672, false, '#8d5a3a', '#241612', '#14558f', '#2b221f')}${person(778, true, '#f0c3a0', '#5a2114', '#6a2c70', '#2b221f')}
<g transform="translate(725 302)"><circle r="8" fill="none" stroke="#241612" stroke-width="4"/><path d="M0 8v22M0 21h7M0 29h7" stroke="#241612" stroke-width="4" fill="none"/></g></svg>`;

const steps = (n) => html`<div class="steps">${[1, 2, 3, 4, 5].map((i) => html`<i class="${i <= n ? 'on' : ''}"></i>`)}</div>`;
const mock = (role, name, line, badge, body) => html`<figure class="panel app ${role}"><div class="top"><div><b>King Street condo</b><p>${line}</p></div><span class="badge">${badge}</span></div><div class="body">${body}</div><figcaption>What ${name} sees</figcaption></figure>`;
const tap = (turn, msg, more = '') => html`<div class="item${turn ? ' turn' : ''}"><h3>Kitchen tap drips</h3>${steps(2)}<p>${msg}</p>${more}</div>`;
const times = [['2027-01-16', '09:00', '11:00'], ['2027-01-19', '17:00', '19:00']].map(([date, start, end]) => fmtSlot({ date, start, end }));

const RENTER = [['No chasing', "You always see whose turn it is, and the date they should answer by."], ['Visits at times you pick', 'Your landlord suggests times. You choose the one that suits you.'], ['Safe to speak up', 'Reporting a repair never counts against you.'], ['Places and roommates that fit', 'Say what you need, and see why each one fits. Names stay hidden until you both say yes.']];
const LANDLORD = [['Everything in one place', 'Repairs, visits, messages, files and rent dates for each home.'], ['A good name you can show', 'Reply and fix things on time, and your listings can say so.'], ['Help with the rules', "Visit times fit your province, with plain reminders about notice and deposits."], ['Reach renters who fit', 'Invite people your place suits. They choose whether to answer.']];
const points = (list) => list.map(([t, p]) => html`<div><h3>${t}</h3><p>${p}</p></div>`);

const FAIR = [['Actions count, opinions don\'t', 'It shows what each person agreed to do, and whether it happened by the date. There are no stars.'], ['Both people are measured', 'Landlords on replies, repairs and visits. Renters on rent dates, replies and access.'], ['A new date is not a miss', 'Life happens. Agree on another day before the old one passes, and nothing is lost.'], ['It belongs to you', 'Nobody can search for you. You choose what to share, and when to stop.']];
const dots = (name, kept, total) => html`<div class="cat"><div class="head"><b>${name}</b><span class="small">${kept} of ${total} kept</span></div><div class="dots">${[...Array(total)].map((_, i) => html`<i class="${i === 2 && kept < total ? 'no' : ''}"></i>`)}</div></div>`;

/** A door that opens a little more at each step. */
const door = (open) => { const edge = 74 - open * 54; return html`<svg viewBox="0 0 100 116" aria-hidden="true"><path d="M8 4h84v112H8z" fill="#5a2114"/><path d="M18 14h64v102H18z" fill="#ffc83d"/>${open < 1 ? html`<path d="M18 14h${edge - 10}v102H18z" fill="#8f3220"/><path d="M18 14h${edge - 10}v102H18z" fill="#6a2c70"/><circle cx="${edge - 1}" cy="68" r="3.5" fill="#fff"/>` : html`<path d="M18 14 4 22v94h14z" fill="#6a2c70"/><circle cx="8" cy="70" r="2.5" fill="#fff"/>`}</svg>`; };
const OPENS = [[0, 'You ask about a place', 'Your profile: your plans, a short note and what you promise.'], [0.35, 'A viewing is booked', 'The street address.'], [0.65, 'You accept an offer', 'Legal names and contact details, so you can write the lease.'], [1, 'You both confirm', 'Your shared home opens, for repairs, rent dates and messages.']];

export const homePage = ({ code = false } = {}) => {
  const join = html`<a class="btn go" href="/signup">Create an account</a>`, testing = code ? html`<p class="small">We're testing with a small group. You'll need a sign-up code, or an invitation from your landlord or renter.</p>` : '';
  return html`<section class="opening"><div class="in"><h1>Rent on good terms</h1><p>One shared place for a renter and a landlord. Find a home, sort out repairs, and get credit for the promises you keep.</p><div class="acts">${join}<a class="btn" href="#how">See how it works</a></div>${testing}</div>${SCENE}</section>
<section class="plainly" id="how"><div class="in"><div class="lead"><h2>You both see the same thing</h2><p>A tap drips. Maya reports it, Daniel offers times, and Maya picks one. Nobody has to wonder what happens next.</p></div>
<div class="pairs">${mock('renter', 'Maya, the renter,', "You're renting from Daniel", '1 for you', tap(true, 'Pick a time that suits you by Thu, Jan 14.', html`<div class="choices">${times.map((t) => html`<span class="btn">${t}</span>`)}</div>`))}${mock('landlord', 'Daniel, the landlord,', "You're renting to Maya", 'All clear', html`${tap(false, 'Maya is picking a time, by Thu, Jan 14.')}<p class="note">Nothing is waiting on you.</p>`)}</div><p class="small">An example, with made-up people.</p></div></section>
<section class="sides"><div class="purple"><div><h2>If you're renting</h2>${points(RENTER)}</div></div><div class="blue"><div><h2>If you're a landlord</h2>${points(LANDLORD)}</div></div></section>
<section class="credit"><div class="in"><div class="lead"><h2>Keep your promises, and take the credit with you</h2><p>Good renters and good landlords have few fair ways to prove it. Here, each kept promise adds to a record you can show next time.</p></div>
<div class="proof"><figure class="panel landlord"><p><b class="big">14 of 15</b> kept by Daniel as a landlord</p><div>${dots('Replies on time', 6, 6)}${dots('Repairs on the agreed day', 4, 5)}${dots('Visits at agreed times', 4, 4)}</div><figcaption class="small">An example record</figcaption></figure><div class="reasons">${points(FAIR)}</div></div></div></section>
<section class="plainly"><div class="in"><div class="lead"><h2>Share more only as you agree on more</h2><p>Browse places without being browsed. Each step opens a little more to the other person.</p></div><ol class="doors">${OPENS.map(([o, t, p]) => html`<li>${door(o)}<div><h3>${t}</h3><p>${p}</p></div></li>`)}</ol></div></section>
<section class="closing"><div class="in"><div class="lead"><h2>Made for renting in Canada</h2><p>Visit times, notice and lease reminders follow the province the home is in.</p></div><ul class="where">${openProvinces.map(([, name]) => html`<li>${name}</li>`)}</ul><p>Quebec and the territories aren't open yet.</p>
<div class="acts">${join}<a class="btn" href="/login">Sign in</a></div>${testing}</div></section>
<footer><div class="in"><b class="brand">Good Terms</b><p>Good Terms gives general information, not legal advice. It doesn't replace a lease or an official notice, and it doesn't check anyone's identity.</p></div></footer>`;
};
