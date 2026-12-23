// Pages for matching: places that fit a renter, roommates, and renters for a landlord's place.
import { addDays, fmtDay, fmtWhen } from './dates.js';
import { INCLUDED } from './listings.js';
import { options, placeCard, tabs } from './listing-views.js';
import { HABITS, PLANS, PROBLEMS } from './matching.js';
import { LIVING, rulesFor, sharing } from './rules.js';
import { button, field, first, html, join, money, plural, post, provinceField } from './views.js';

const head = (title, n, up = true) => html`<h1>${title}</h1>${tabs('/matches', n)}${up ? html`<p><a href="/matches">All matches</a></p>` : ''}`;
const dollars = (n) => money(n * 100);
const until = (c) => html`<p class="small">Showing until ${fmtDay(c.expires)}. Save again to keep going for 45 more days.</p>`;
const areasField = (v) => field('Cities or areas', html`<input name="areas" maxlength="130" required value="${v?.join(', ')}" placeholder="Dartmouth, Halifax">`, 'Up to 3, with commas between them');
const moveField = (v, today) => field('Move-in date', html`<input name="move" type="date" required min="${today}" max="${addDays(today, 365)}" value="${v && v >= today ? v : ''}">`);

export function overview({ search, fits, invites, card, roommates, hellos, talks, renters }, n) {
  const item = (turn, title, text, to, label) => html`<div class="item${turn ? ' turn' : ''}"><h2>${title}</h2><p>${text}</p><p><a class="btn${turn ? ' go' : ''}" href="${to}">${label}</a></p></div>`;
  const fresh = talks.filter((t) => t.fresh).length, off = (x) => (x ? 'Your details have expired. Save them again to keep going.' : null);
  return html`<section class="panel">${head('Matches', n, false)}<p>Say what you need, and see what fits and why. Nobody can search for you, and no person gets a score.</p>
${item(invites.length, 'Find a place', search?.on ? `${invites.length ? `${plural(invites.length, 'landlord')} invited you to ask about a place. ` : ''}${fits ? `${plural(fits, 'place')} fit${fits === 1 ? 's' : ''} what you need.` : 'Nothing fits yet.'}` : off(search) ?? 'Tell us your budget, dates and must-haves, and see the places that fit.', '/matches/places', search ? 'See your places' : 'Find places')}
${item(hellos.in.length || fresh, 'Find a roommate', hellos.in.length ? `${plural(hellos.in.length, 'person')} said hello.`.replace('persons', 'people') : fresh ? `You have a new message from ${join(talks.filter((t) => t.fresh).map((t) => t.name))}.` : card?.on ? (roommates ? `${roommates} ${roommates === 1 ? 'person fits' : 'people fit'} how you live.` : 'Nobody fits yet.') : off(card) ?? 'Meet people with similar plans and habits. Names stay hidden until you both say yes.', '/matches/roommates', card ? 'See roommates' : 'Find a roommate')}
${item(false, 'Find a renter', renters ? 'Invite renters who fit your place. You see who they are only if they ask about it.' : 'List a place first, then invite renters it fits.', renters ? '/matches/renters' : '/listings/new', renters ? 'Invite renters' : 'List a place')}</section>`;
}

// ---- Places ----
const searchForm = (s, today, hint = {}) => post('/matches/places', html`<div class="two">${provinceField(s?.province)}${field('Cities or areas', html`<input name="areas" maxlength="130" value="${s?.areas.join(', ')}" placeholder="Dartmouth, Halifax">`, 'Up to 3, with commas between them. Leave empty for the whole province.')}</div>
<div class="two">${field('Most you want to pay a month', html`<input name="max" inputmode="numeric" required value="${s?.max ?? hint.budget}" placeholder="1800">`)}${field('Bedrooms', html`<select name="beds" required>${options([[0, 'Any'], ...[1, 2, 3, 4].map((x) => [x, `${x} or more`])], s?.beds)}</select>`)}</div>${moveField(s?.move ?? hint.move_in, today)}
<fieldset><legend>Must have</legend><div class="checks">${INCLUDED.map((x) => html`<label class="check"><input type="checkbox" name="needs" value="${x}"${s?.needs.includes(x) ? html` checked` : ''}>${x}</label>`)}</div></fieldset>
<label class="check"><input type="checkbox" name="landlords" value="1"${s?.landlords ? html` checked` : ''}>Let landlords invite me when their place fits</label><p class="small">They write one message to everyone who fits. They never see your name or your details, or exactly how many people fit. You decide whether to answer.</p>
<label class="check"><input type="checkbox" name="alerts" value="1"${s?.alerts ? html` checked` : ''}>Email me about new places that fit</label><p class="small">At most one email a day about new places, plus any invitations. Turn it off here any time.</p><button class="go">${s ? 'Save and show places' : 'Show places that fit'}</button>`);
const reasons = (list) => html`<ul class="why">${[...list].sort((a, b) => a.ok - b.ok).map((c) => html`<li class="${c.ok ? '' : 'off'}">${c.ok ? c.yes : c.no}</li>`)}</ul>`;
const fit = (l, today) => html`<div class="fit">${placeCard(l, today, reasons(l.checks))}${l.note ? html`<p class="note"><b>${first(l.owner)} invited you:</b> ${l.note}</p>` : l.note === '' ? html`<p class="note"><b>${first(l.owner)} invited you</b> to ask about this place.</p>` : ''}${button(`/matches/places/${l.id}/pass`, 'Not for me', 'quiet')}</div>`;
export function places({ s, fits, close, invites, today, hint }, n) {
  if (!s?.on) return html`<section class="panel narrow">${head('Places that fit you', n)}<p>${s ? 'These details have expired. Check them and save again.' : 'Fill this in once. You\'ll see each place that fits, with the reasons.'}</p>${searchForm(s, today, hint)}</section>`;
  const grid = (list) => html`<div class="cards">${list.map((l) => fit(l, today))}</div>`, rest = fits.filter((l) => !invites.some((i) => i.id === l.id));
  return html`<section class="panel">${head('Places that fit you', n)}<p>${rulesFor(s.province).name}${s.areas.length ? `, around ${join(s.areas, 'or')}` : ''}. Up to ${dollars(s.max)} a month${s.beds ? `, ${s.beds} or more bedrooms` : ''}, from about ${fmtDay(s.move)}.</p>
<details><summary>Change what you need</summary>${searchForm(s, today)}${until(s)}${button('/matches/places/stop', 'Stop and delete this', 'quiet', {}, 'Delete what you told us about the place you need?')}</details>
${invites.length ? html`<h2>Landlords who invited you</h2><p class="small">They don't know who you are unless you ask about the place.</p>${grid(invites)}` : ''}
<h2>Everything fits</h2>${rest.length ? grid(rest) : html`<p class="note">${invites.length ? 'Nothing else fits yet.' : 'Nothing fits yet. Try a wider area or a different date.'}</p>`}
${close.length ? html`<h2>One thing is off</h2>${grid(close)}` : ''}</section>`;
}

// ---- Roommates ----
const cardForm = (c, today) => post('/matches/roommates', html`<fieldset><legend>What are you looking for?</legend>${Object.entries(PLANS).map(([k, t]) => html`<label class="check"><input type="radio" name="plan" value="${k}" required${c?.plan === k ? html` checked` : ''}>${t}</label>`)}</fieldset>
<div class="two">${provinceField(c?.province)}${areasField(c?.areas)}</div><div class="two">${field('One share of the rent, a month', html`<input name="share" inputmode="numeric" required value="${c?.share}" placeholder="900">`, "The most you'd pay, or what the room costs")}${moveField(c?.move, today)}</div>
<fieldset><legend>How you live</legend><div class="habits">${Object.entries(HABITS).map(([k, h]) => field(h.name, html`<select name="${k}" required>${options(Object.entries(h.options), c?.[k], 'Choose')}</select>`))}</div></fieldset>
${field('Anything else about sharing a home with you', html`<textarea name="about" rows="3" maxlength="300">${c?.about}</textarea>`, `Optional. ${LIVING}`)}
<label class="check"><input type="checkbox" name="allowed" value="1"${c?.plan === 'room' ? html` checked` : ''}>If I'm filling a room, I live there and I'm allowed to have a roommate</label>
<label class="check"><input type="checkbox" name="agree" value="1" required${c ? html` checked` : ''}>Show these answers to people who fit</label><p class="small">They don't see your name, and landlords never see this. Your first name appears only once you both say yes.</p><button class="go">${c ? 'Save' : 'Find roommates'}</button>`);
const habitName = (p, k) => html`<b>${HABITS[k].name}:</b> ${HABITS[k].options[p.habits[k]].toLowerCase().replace(/\bi\b/g, 'I')}`;
const about = (p) => html`<p class="small">${p.plan === 'room' ? 'Around' : 'Looking around'} ${join(p.areas, 'or')}, ${rulesFor(p.province).name}. From about ${fmtDay(p.move)}. ${p.plan === 'room' ? `The room is ${dollars(p.share)} a month.` : `Up to ${dollars(p.share)} a month each.`}</p>${p.about && html`<p class="pre">${p.about}</p>`}
${p.same.length ? html`<h3>You live alike</h3><ul class="why">${p.same.map((k) => html`<li>${habitName(p, k)}</li>`)}</ul>` : ''}${p.talk.length ? html`<h3>${p.same.length ? 'Worth talking about' : 'Different from you, so worth talking about'}</h3><ul class="why">${p.talk.map((k) => html`<li class="off">${habitName(p, k)}</li>`)}</ul>` : ''}`;
const SAFE = html`<p class="note"><b>Stay safe:</b> meet in a public place first and tell someone where you'll be. Never send money or ID to hold a room. Good Terms doesn't check anyone's identity.</p>`;
export function roommates({ c, list, hellos, talks, today }, n) {
  const chats = talks.length ? html`<h2>Conversations</h2><ul class="list">${talks.map((t) => html`<li><a href="/matches/roommates/${t.id}"><b>${t.name}</b><span class="small">You both said yes</span></a>${t.fresh ? html`<span class="badge">New message</span>` : ''}</li>`)}</ul>` : '';
  if (!c?.on) return html`<section class="panel narrow">${head('Find a roommate', n)}${chats}<p>${c ? 'Your answers have expired. Check them and save again.' : "Answer a few questions about how you live. You'll see people with similar plans, and what you have in common."}</p>${cardForm(c, today)}</section>`;
  const title = (p) => (p.plan === 'room' ? 'Has a room to fill' : 'Wants to find a place together');
  return html`<section class="panel">${head('Find a roommate', n)}${hellos.in.map((p) => html`<div class="item turn"><h2>Someone said hello</h2><p><b>${title(p)}</b></p>${about(p)}<div class="acts">${button(`/matches/roommates/${p.id}/yes`, 'Yes, let\'s talk', 'go')}${button(`/matches/roommates/${p.id}/no`, 'No, thank you')}</div><p class="small">Yes shows you each other's first names. If you say no, they aren't told.</p></div>`)}${chats}
<h2>People who fit</h2><p class="small">People who live most like you come first. If you say hello and they say yes, you can message each other.</p>
${list.length ? list.map((p) => html`<div class="item"><h3>${title(p)}</h3>${about(p)}${button('/matches/roommates/hello', 'Say hello', 'go', { key: p.key })}</div>`) : html`<p class="note">Nobody new fits yet. Try another area or date.</p>`}
${hellos.out ? html`<p class="small">You said hello to ${hellos.out === 1 ? '1 person' : `${hellos.out} people`} in the last two weeks. You'll hear if someone says yes.</p>` : ''}
<details><summary>Change your answers</summary>${cardForm(c, today)}${until(c)}${button('/matches/roommates/stop', 'Stop showing me', 'quiet', {}, 'Stop showing you to other people? Conversations you already have stay open.')}</details>${SAFE}<p class="small">${sharing}</p></section>`;
}
export function talk(p, today, zone) {
  const at = (a) => `/matches/roommates/${p.id}/${a}`, on = p.stage === 'talking';
  return html`<section class="panel"><h1>You and ${p.name}</h1><p><a href="/matches/roommates">All roommates</a></p>${on ? '' : html`<p class="note">This conversation has ended.</p>`}
${on && p.card ? html`<details><summary>What ${p.name} said about sharing a home</summary>${about(p.card)}</details>` : ''}
<h2>Messages</h2>${p.messages.length ? html`<div class="msgs">${p.messages.map((m) => html`<div class="msg${m.user_id === p.them ? '' : ' me'}"><p class="pre">${m.body}</p><p class="small">${fmtWhen(m.at, zone)}</p></div>`)}</div>` : on ? html`<p>You both said yes. Say hi, and ask what matters most to you.</p>` : ''}
${on ? html`${post(at('messages'), html`${field(`Message ${p.name}`, html`<textarea name="body" rows="3" maxlength="1500" required></textarea>`)}<button class="go">Send</button>`)}${SAFE}` : ''}
${p.places.length ? html`<h2>Places that could fit you both</h2><p class="small">Two or more bedrooms, within what you'd each pay. One of you asks, and says there are two of you.</p><div class="cards">${p.places.map((l) => placeCard(l, today))}</div>` : ''}
${on ? html`<details><summary>Moving in together</summary><p>If you're taking a new place, decide who will be on the lease before anyone signs. Once it's rented here, use "Add a co-renter or roommate" in your shared home to add the other person.</p><p>${sharing}</p></details>
<details><summary>End this conversation</summary><p>${p.name} will see that it ended. You won't be matched again.</p>${button(at('end'), 'End conversation')}</details>` : ''}
<details><summary>Report ${p.name}</summary>${post(at('report'), html`<p class="small">This ends the conversation. The person who runs Good Terms can read your messages to look into it. ${p.name} sees that the conversation ended, not that you reported it.</p>${field("What's wrong?", html`<select name="reason" required>${options(PROBLEMS.map((x) => [x, x]), '', 'Choose')}</select>`)}${field('Anything else', html`<textarea name="note" rows="2" maxlength="500"></textarea>`, 'Optional')}<button>Send report</button>`)}</details></section>`;
}

// ---- Renters for a place ----
export const renters = (list, n) => html`<section class="panel">${head('Invite renters who fit', n)}<p>Some renters ask to hear from landlords. We compare your listing with what they need, and show your invitation to everyone it fits. You see who they are only if they ask about your place.</p>
${list.length ? list.map((l) => html`<div class="item"><h2><a href="/listings/${l.id}">${l.title}</a></h2><p>${l.many ? 'At least 5 renters who fit want to hear from landlords.' : 'Fewer than 5 renters fit right now. We don\'t say exactly how many, to protect them.'}</p>
${l.call ? html`<p class="note"><b>Your invitation is on.</b> Renters who fit see it for as long as the listing is open.</p>` : ''}${post(`/matches/renters/${l.id}`, html`${field('Your message', html`<textarea name="note" rows="2" maxlength="300">${l.call?.note}</textarea>`, 'Optional. Everyone who fits gets the same one.')}<button class="${l.call ? '' : 'go'}">${l.call ? 'Save message' : 'Invite renters who fit'}</button>`)}${l.call ? button(`/matches/renters/${l.id}/stop`, 'Take the invitation back', 'quiet') : ''}</div>`) : html`<p class="note">You don't have an open listing. <a href="/listings/new">List a place</a></p>`}
<p class="small">Only facts about the place are compared: rent, bedrooms, dates, area and what's included. Good Terms doesn't choose or recommend a renter.</p></section>`;

export const reports = (list) => html`<h2>Reported roommate conversations</h2>${list.length ? list.map((r) => html`<div class="item"><h3>About ${r.about}</h3><p>${r.reason}${r.note ? `: ${r.note}` : ''}</p>${r.messages.length ? html`<details><summary>Read the messages</summary><ul class="log">${r.messages.map((m) => html`<li><b>${m.theirs ? r.about : 'The person who reported'}:</b> ${m.body}</li>`)}</ul></details>` : ''}<div class="acts">${button(`/matches/reports/${r.pair_id}/${r.user_id}/keep`, 'It looks fine')}${button(`/matches/reports/${r.pair_id}/${r.user_id}/remove`, 'Remove from matching', 'danger', {}, `Stop ${r.about} from using roommate matching?`)}</div></div>`) : html`<p>Nothing to look at.</p>`}`;
