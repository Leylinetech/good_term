import { addDays, fmtDay, fmtLong, fmtSlot, fmtWhen } from './dates.js';
import { AREAS, INCLUDED, KINDS, MAX_PHOTOS, REASONS, isActive, isSigning } from './listings.js';
import { area, button, field, first, html, money, noteField, ordinal, plural, post, praiseChips, slotRows } from './views.js';

const beds = (n) => (n ? plural(n, 'bedroom') : 'Studio');
const from = (day, today) => (day <= today ? 'Available now' : `Available ${fmtDay(day)}`);
const picture = (l, n = 0) => (l.photos[n] ? html`<img src="/listings/photos/${l.photos[n]}" alt="Photo ${n + 1} of ${l.title}" loading="lazy">` : html`<div class="nophoto">No photo yet</div>`);
const options = (list, chosen, blank) => html`${blank ? html`<option value="">${blank}</option>` : ''}${list.map(([v, t]) => html`<option value="${v}"${String(v) === String(chosen ?? '') ? html` selected` : ''}>${t}</option>`)}`;
const same = (list) => list.map((x) => [x, x]);
const BEDS = [0, 1, 2, 3, 4, 5].map((n) => [n, n === 5 ? '5 or more bedrooms' : beds(n)]);
const tabs = (on, waiting) => html`<nav class="acts" aria-label="Listings">${[['/listings', 'Browse'], ['/listings/yours', waiting ? `Yours (${waiting})` : 'Yours'], ['/listings/new', 'List a place']].map(([p, t]) => html`<a class="btn${on === p ? ' go' : ''}" href="${p}"${on === p ? html` aria-current="page"` : ''}>${t}</a>`)}</nav>`;

export function browse({ list, page, more }, f, today, waiting) {
  const to = (n) => `/listings?${new URLSearchParams({ area: f.area ?? '', max: f.max ?? '', beds: f.beds ?? '', page: n })}`, filtered = f.area || f.max || f.beds;
  return html`<section class="panel"><h1>Places to rent</h1>${tabs('/listings', waiting)}
<form method="get" action="/listings" class="filters">${field('Area', html`<select name="area">${options(same(AREAS), f.area, 'Anywhere')}</select>`)}${field('Up to, a month', html`<input name="max" type="number" min="0" step="50" inputmode="numeric" value="${f.max}" placeholder="2500">`)}${field('Bedrooms', html`<select name="beds">${options([1, 2, 3, 4].map((n) => [n, `${n} or more`]), f.beds, 'Any')}</select>`)}<button>Search</button></form>
${list.length ? html`<div class="cards">${list.map((l) => html`<a class="card" href="/listings/${l.id}">${picture(l)}<div><b>${money(l.rent_cents)}</b> a month<h2>${l.title}</h2>${l.sample ? html`<p class="small"><b>Sample, not a real place</b></p>` : ''}<p class="small">${beds(l.bedrooms)}, ${l.area}</p><p class="small">${from(l.available, today)}</p></div></a>`)}</div>` : html`<p class="note">${filtered ? 'Nothing matches yet. Try a wider search.' : 'No places are listed yet. If you have one, you could be the first.'}</p>`}
${page > 1 || more ? html`<div class="acts">${page > 1 ? html`<a class="btn" href="${to(page - 1)}">Newer</a>` : ''}${more ? html`<a class="btn" href="${to(page + 1)}">Older</a>` : ''}</div>` : ''}</section>`;
}

const photoInput = (left, required) => field(left === MAX_PHOTOS ? 'Photos' : 'Add photos', html`<input type="file" name="photos" accept="image/*" multiple data-shrink="${left}"${required ? html` required` : ''}>`, `Up to ${left}. We remove hidden details such as location.`);
export function form({ l = {}, today, id }) {
  const inc = l.included ?? [];
  return html`<section class="panel narrow"><h1>${id ? 'Edit your listing' : 'List a place'}</h1><form method="post" enctype="multipart/form-data" action="${id ? `/listings/${id}/edit` : '/listings/new'}">
${field('Title', html`<input name="title" required maxlength="60" value="${l.title}" placeholder="Bright one-bedroom near the park">`)}
<div class="two">${field('Kind of place', html`<select name="kind" required>${options(same(KINDS), l.kind, 'Choose')}</select>`)}${field('Bedrooms', html`<select name="bedrooms" required>${options(BEDS, l.bedrooms, 'Choose')}</select>`)}</div>
<div class="two">${field('Monthly rent', html`<input name="rent" inputmode="decimal" required value="${l.rent_cents ? l.rent_cents / 100 : ''}" placeholder="2350">`)}${field('Available from', html`<input name="available" type="date" required max="${addDays(today, 365)}" value="${l.available}">`)}</div>
${field('Area', html`<select name="area" required>${options(same(AREAS), l.area, 'Choose')}</select>`)}${field('Close to', html`<input name="near" maxlength="60" value="${l.near}" placeholder="Christie station">`, 'Optional. Everyone can see this.')}
${field('Street address', html`<input name="address" required maxlength="160" autocomplete="off" value="${l.address}">`, 'Only people with a booked viewing can see this.')}
<fieldset><legend>What's included</legend><div class="checks">${INCLUDED.map((x) => html`<label class="check"><input type="checkbox" name="included" value="${x}"${inc.includes(x) ? html` checked` : ''}>${x}</label>`)}</div></fieldset>
${field('Description', html`<textarea name="details" rows="5" maxlength="3000">${l.details}</textarea>`, 'Describe the place, not the person you want. Ontario\'s Human Rights Code protects people from being turned away for things like family, age, origin or receiving assistance.')}
${id ? '' : photoInput(MAX_PHOTOS)}
<label class="check"><input type="checkbox" name="show_record" value="1"${l.show_record ? html` checked` : ''}>Show my landlord track record</label><p class="small">People see your first name, every area, dates missed, and how many enquiries you answered on time. Leave it off and nothing is said about it.</p>
<button class="go">${id ? 'Save changes' : 'Publish'}</button></form></section>`;
}

const recordBlock = (r, name, role) => html`<div class="kept">${r.total ? html`<p><b>${name} kept ${r.kept} of ${r.total} commitments</b> as a ${role}, across ${plural(r.homes, 'home')}.</p>${r.areas.map((a) => area(a, (c) => html`<p class="note">${c.days_late ? `${plural(c.days_late, 'day')} late` : 'Missed'}.${c.excused ? ' The other person said this was fine.' : ''}${c.reason ? ` ${name} said: ${c.reason}` : ''}</p>`))}<p class="small">What the other person said</p>${praiseChips(r.praise)}` : html`<p>${name} is new here, so there's no track record yet.</p>`}<p class="small">Good Terms doesn't check anyone's identity. This isn't a credit report or a tenant screening report.</p></div>`;
const facts = (l, today) => html`<dl><dt>Rent</dt><dd>${money(l.rent_cents)} a month</dd><dt>Home</dt><dd>${beds(l.bedrooms)}, ${l.kind.toLowerCase()}</dd><dt>Area</dt><dd>${l.area}${l.near ? `, near ${l.near}` : ''}</dd>${l.address ? html`<dt>Address</dt><dd>${l.address}</dd>` : ''}<dt>Move in</dt><dd>${from(l.available, today)}</dd></dl>`;
const STATUS = { offered: 'Offered to someone', rented: 'Rented', closed: 'Taken down', removed: 'Removed after a report' };
const state = (l, today) => STATUS[l.status] ?? (l.held ? 'Hidden while a report is checked' : l.expires < today ? 'Hidden until you renew it' : `Showing until ${fmtDay(l.expires)}`);

export function listing(l, { today, record, moderator }) {
  const at = `/listings/${l.id}`, who = first(l.owner), going = ['open', 'offered'].includes(l.status);
  const ask = l.enquiry ? html`<p><a class="btn go" href="/enquiries/${l.enquiry.id}">Go to your conversation with ${who}</a></p>` : html`<div class="item"><h2>Ask about this place</h2>${post(`${at}/ask`, html`${field(`Message ${who}`, html`<textarea name="message" rows="3" maxlength="1500" required placeholder="Hi, I'd like to see it. I'm hoping to move in on the 1st."></textarea>`)}
<p>When could you see it?</p>${slotRows(today)}<p class="small">At least 24 hours from now, between 8 am and 8 pm.</p>
${record.total ? html`<label class="check"><input type="checkbox" name="share_record" value="1">Include my renter track record, ${record.kept} of ${record.total} kept</label><p class="small">Optional. ${who} sees it while you're talking, and isn't told if you leave it out.</p>` : ''}<button class="go">Send</button>`)}<p class="small">${who} has 3 days to answer. The address appears once a viewing is booked.</p></div>`;
  return html`<section class="panel"><div class="head"><h1>${l.title}</h1>${l.mine ? html`<span class="badge">${state(l, today)}</span>` : ''}</div>
${l.sample ? html`<p class="flash">This is a made-up sample for testing. It isn't a real place.</p>` : ''}
${l.photos.length ? html`<div class="gallery" tabindex="0" role="group" aria-label="Photos">${l.photos.map((_, n) => picture(l, n))}</div>` : ''}${facts(l, today)}
${l.included.length ? html`<div><h2>Included</h2><div class="chips">${l.included.map((x) => html`<span>${x}</span>`)}</div></div>` : ''}${l.details && html`<p class="pre">${l.details}</p>`}
<div><h2>Listed by ${who}</h2>${l.record ? html`${l.answers.total ? html`<p>Answered ${l.answers.kept} of ${l.answers.total} ${l.answers.total === 1 ? 'enquiry' : 'enquiries'} on time.</p>` : ''}${recordBlock(l.record, who, 'landlord')}` : l.mine ? html`<p class="small">Your track record isn't shown. You can change that when you edit the listing.</p>` : html`<p class="small">Good Terms doesn't check anyone's identity.</p>`}</div>
${l.mine ? (going ? html`<h2>Manage</h2><div class="acts"><a class="btn go" href="${at}/edit">Edit</a>${button(`${at}/renew`, 'Show for 45 more days')}${button(`${at}/close`, 'Take it down', 'quiet', {}, 'Take this listing down? Everyone who asked will be told.')}</div>
${l.photos.length ? html`<details><summary>Remove a photo</summary><div class="photos">${l.photos.map((p, n) => html`<div>${picture(l, n)}${button(`${at}/photos/${p}/delete`, 'Remove')}</div>`)}</div></details>` : ''}${l.photos.length < MAX_PHOTOS ? html`<form method="post" enctype="multipart/form-data" action="${at}/photos">${photoInput(MAX_PHOTOS - l.photos.length, true)}<button>Add photos</button></form>` : ''}` : '')
  : l.visible || l.enquiry ? html`<p class="note"><b>Stay safe:</b> never send money or ID before you've seen the place and signed a lease.</p>${ask}<details><summary>Report this listing</summary>${post(`${at}/report`, html`${field("What's wrong?", html`<select name="reason" required>${options(same(REASONS), '', 'Choose')}</select>`)}${field('Anything else', html`<textarea name="note" rows="2" maxlength="500"></textarea>`, 'Optional')}<button>Send report</button>`)}</details>` : ''}
${moderator && !l.mine ? html`<p><a href="/reports">Back to reports</a></p>` : ''}</section>`;
}

const STAGE = { reply: 'Waiting for an answer', choose: 'Picking a time', viewing: 'Viewing booked', offered: 'Offered', joined: 'Rented', declined: 'Not this time', withdrawn: 'No longer looking', gone: 'No longer available' };
const stageName = (e) => (isSigning(e) ? 'Signing the lease' : STAGE[e.stage]);
const row = (e, title, who) => html`<li><a href="/enquiries/${e.id}"><b>${title}</b><span class="small">${who}. ${stageName(e)}${e.stage === 'viewing' ? ` for ${fmtSlot(JSON.parse(e.slot))}` : ''}</span></a>${e.waits ? html`<span class="badge">For you</span>` : ''}</li>`;
export const yours = ({ asked, listed }, today, waiting) => html`<section class="panel"><h1>Your listings and enquiries</h1>${tabs('/listings/yours', waiting)}
<h2>Places you asked about</h2>${asked.length ? html`<ul class="list">${asked.map((e) => row(e, e.title, first(e.owner)))}</ul>` : html`<p>Nothing yet. <a href="/listings">Browse places</a></p>`}
<h2>Places you listed</h2>${listed.length ? listed.map((l) => html`<div class="item"><div class="head"><h3><a href="/listings/${l.id}">${l.title}</a></h3><span class="small">${state(l, today)}</span></div>${l.enquiries.length ? html`<ul class="list">${l.enquiries.map((e) => row(e, first(e.renter), 'Renter'))}</ul>` : html`<p class="small">Nobody has asked yet.</p>`}</div>`) : html`<p>Nothing yet. <a href="/listings/new">List a place</a></p>`}</section>`;

const terms = (o) => html`<dl><dt>Rent</dt><dd>${money(o.rent_cents)}, due on the ${ordinal(o.rent_day)}</dd><dt>Lease ends</dt><dd>${o.lease_end ? fmtLong(o.lease_end) : 'Month to month'}</dd></dl>`;
const promise = (landlord, who) => html`<h3>What you're both agreeing to here</h3><p>${landlord ? 'You reply' : `${who} replies`} to repairs within 3 days, or 1 day if urgent. Visits happen at times ${landlord ? `${who} picks` : 'you pick'}. Kept and missed dates go on each person's own record.</p>`;
export function enquiry(e, today) {
  const l = e.listing, who = first(e.other.name), at = (a) => `/enquiries/${e.id}/${a}`, seq = { seq: e.seq }, hid = html`<input type="hidden" name="seq" value="${e.seq}">`, landlord = e.role === 'landlord', by = e.due && fmtDay(e.due), active = isActive(e);
  const slots = (step) => html`<div class="choices">${e.slots.map((s, n) => button(at(step), fmtSlot(s), '', { ...seq, slot: n }))}</div>`;
  const other = (step, label) => html`<details><summary>${label}</summary>${post(at(step), html`${hid}${slotRows(today)}<p class="small">At least 24 hours from now, between 8 am and 8 pm.</p>${noteField()}<button>Send these times</button>`)}</details>`;
  let msg, acts = '';
  if (e.stage === 'joined') { msg = 'You now share a home in Good Terms.'; acts = html`<p><a class="btn go" href="/h/${e.home_id}">Open your home</a></p>`; }
  else if (!active) msg = { declined: landlord ? `You told ${who} it won't work out.` : `${who} said it won't work out this time.`, withdrawn: landlord ? `${who} is no longer looking at this place.` : "You're no longer looking at this place.", gone: 'This place is no longer available.' }[e.stage];
  else if (e.stage === 'reply') { msg = landlord ? `${who} would like to see it. Pick a time by ${by}.` : `${who} will answer by ${by}. You don't need to chase.`; if (landlord) acts = html`${slots('accept')}${other('offer', 'None of these work')}`; }
  else if (e.stage === 'choose') { msg = landlord ? `${who} is picking a time, by ${by}.` : `${who} suggested other times. Pick one by ${by}.`; if (!landlord) acts = html`${slots('pick')}${other('others', 'None of these work')}`; }
  else if (e.stage === 'viewing') {
    msg = html`Viewing booked for <b>${fmtSlot(e.slot)}</b>${l.address ? html` at ${l.address}` : ''}.`;
    acts = landlord ? html`<details><summary>Rent to ${who}</summary>${post(at('rent'), html`${hid}<p>${who} gets these terms to look over. If they accept, you sign the lease together. Once you've both confirmed it's rented, your shared home opens and the listing closes.</p><div class="two">${field('Monthly rent', html`<input name="rent" inputmode="decimal" required value="${l.rent_cents / 100}">`)}${field('Due day of the month', html`<input name="rent_day" type="number" min="1" max="31" required value="1">`)}</div>${field('Lease end date', html`<input name="lease_end" type="date" min="${today}" value="${addDays(l.available > today ? l.available : today, 364)}">`, 'Leave empty if it is month to month')}${noteField()}<button class="go">Offer the place to ${who}</button>`)}</details>${other('offer', 'Suggest new times')}` : other('others', 'Suggest new times');
  } else if (e.signing) {
    const mineDone = Boolean(e.offer[e.role]), theirsDone = Boolean(e.offer[landlord ? 'renter' : 'landlord']), done = (x) => (x ? 'Confirmed' : 'Not yet');
    msg = mineDone ? `You've confirmed. Once ${who} does too, you'll both be taken to your shared home.` : theirsDone ? `${who} confirmed it's rented. Confirm too, and you'll both be taken to your shared home.` : "You've agreed on the terms. Sign Ontario's standard lease together, then each confirm here. Your shared home opens for you both.";
    acts = html`${terms(e.offer)}<dl><dt>You</dt><dd>${done(mineDone)}</dd><dt>${who}</dt><dd>${done(theirsDone)}</dd></dl>${mineDone ? '' : html`${promise(landlord, who)}${button(at('confirm'), "Yes, it's rented", 'go', seq)}<p class="small">Only confirm once the lease is signed. Good Terms doesn't check the lease or replace it.</p>`}${landlord ? button(at('retract'), 'Take the offer back', '', seq, `Take the offer back? ${who} will be told.`) : ''}`;
  } else { msg = landlord ? `You offered the place to ${who}. They can answer until ${by}, or later if you leave it open.` : `${who} offered you this place. Please answer by ${by}.`;
    acts = html`${terms(e.offer)}${landlord ? button(at('retract'), 'Take the offer back', '', seq) : html`${button(at('agree'), 'Accept the offer', 'go', seq)}<p class="small">Next, you sign the lease together and both confirm it's rented. Accepting here isn't a lease.</p>`}`; }
  if (active && e.overdue && e.stage !== 'offered') msg = e.myTurn ? `This was due ${by}. It's not too late to answer.` : `${who} was due to answer by ${by}. They still can.`;
  const mine = e.myTurn;
  return html`<section class="panel app"><div class="top"><div><h1>${l.title}</h1><p>${landlord ? `${who} asked about this place` : `Listed by ${who}`}</p></div><span class="badge">${mine ? 'Your turn' : stageName(e)}</span></div><div class="body">
<div class="item${mine ? ' turn' : ''}"><p>${msg}</p>${acts}</div>
${!landlord && active ? html`<p class="note"><b>Stay safe:</b> never send money or ID before you've seen the place and signed a lease.</p>` : ''}
${e.record ? html`<details><summary>${who} included a track record</summary>${recordBlock(e.record, who, 'renter')}</details>` : ''}
<h2>Messages</h2><div class="msgs">${e.messages.map((m) => { const me = m.user_id !== e.other.id; return m.step ? html`<p class="step small">${me ? 'You' : who} ${me ? m.body.replace(/^is /, 'are ') : m.body}<br>${fmtWhen(m.at)}</p>` : html`<div class="msg${me ? ' me' : ''}"><p class="pre">${m.body}</p><p class="small">${fmtWhen(m.at)}</p></div>`; })}</div>
${active ? html`${post(at('messages'), html`${field(`Message ${who}`, html`<textarea name="body" rows="3" maxlength="1500" required></textarea>`)}<button class="go">Send</button>`)}
<details><summary>${landlord ? "It won't work out" : "I'm no longer interested"}</summary>${post(at(landlord ? 'decline' : 'withdraw'), html`${hid}<p>${who} will be told right away, so they aren't left waiting.</p>${noteField('Add a kind note, optional')}<button>${landlord ? `Tell ${who}` : 'End this enquiry'}</button>`)}</details>` : ''}
<p><a href="/listings/${l.id}">See the listing</a></p></div></section>`;
}
export const moderator = (list, samples) => html`<section class="panel"><h1>Moderator</h1><h2>Sample listings</h2><p>${samples ? `There are ${samples} made-up listings, marked as samples.` : 'Add 12 made-up places, marked as samples, so there is something to browse while testing. You will be their landlord, so you can answer enquiries.'}</p>${samples ? button('/samples/remove', 'Remove the samples', '', {}, 'Remove all sample listings and their enquiries?') : button('/samples/add', 'Add sample listings', 'go')}
<h2>Reported listings</h2>${list.length ? list.map((l) => html`<div class="item"><h2><a href="/listings/${l.id}">${l.title}</a></h2><p>Listed by ${l.owner}${l.held ? '. Hidden for now' : ''}</p><ul class="plain">${l.reports.map((r) => html`<li>${r.reason}${r.note ? `: ${r.note}` : ''}</li>`)}</ul><div class="acts">${button(`/reports/${l.id}/keep`, 'It looks fine')}${button(`/reports/${l.id}/remove`, 'Remove it', 'danger', {}, 'Remove this listing? Everyone who asked will be told.')}</div></div>`) : html`<p>Nothing to look at.</p>`}</section>`;
