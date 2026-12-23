// Rental rules by province. The one place the app looks them up. General information, not legal advice.
// When you change a fact here, check it on the official source listed beside it and update CHECKED.
import { addDays } from './dates.js';

export const CHECKED = '2026-12-23';
const ONT = 'https://www.ontario.ca/', BC = 'https://www2.gov.bc.ca/gov/content/housing-tenancy/residential-tenancies/', MB = 'https://www.gov.mb.ca/cca/rtb/', NB = 'https://www.gnb.ca/en/topic/family-home-community/housing-property/', NS = 'https://www.novascotia.ca/sites/default/files/documents/', PE = 'https://peirentaloffice.ca/', SK = 'https://www.saskatchewan.ca/', QC = 'https://www.tal.gouv.qc.ca/en/';
/**
 * hours: when the app lets a landlord offer to come, always inside what the law allows. rest: no landlord visits on Sundays or holidays.
 * shared: an official source says each renter on one lease can be asked for all of the rent. leaving: what one renter's notice does to the others, where a source says so.
 * check: what the province says about move-in and move-out reports. needed: the report is compulsory. form: the official one.
 * window: longest visit window in hours. ahead: furthest a landlord's notice may reach, in days. open: people can use the app there.
 */
export const RULES = {
  AB: { name: 'Alberta', zone: 'America/Edmonton', hours: [8, 20], rest: 'Sundays or public holidays', holidays: true, open: true,
    entry: 'Written notice at least 24 hours ahead, with the reason. Between 8 am and 8 pm, and not on a holiday or a Sunday unless the renter agrees. A renter can name a different day of worship in writing.',
    deposit: "Up to one month's rent. It can't go up later.", increase: 'Three full months of written notice for a monthly tenancy, and at least 365 days since the last increase or the start. Not during a fixed term.',
    lease: 'the lease', leaseNote: 'Alberta has no single official lease. Move-in and move-out inspection reports are required.', end: 'A fixed term ends on its last day, and no notice is needed.', shared: true, leaving: 'Taking one person off a shared lease needs the landlord and the other renters to agree.',
    check: { needed: true, text: 'A written report is required within one week before or after moving in, and again when moving out. It needs set wording and signatures, and the renter gets a copy right away. Without it, a landlord can\'t keep deposit money for damage or cleaning.', form: ['Alberta\'s inspection report guide', 'https://www.alberta.ca/system/files/custom_downloaded_images/sa-inspection-reports.pdf'] },
    office: ['Renting in Alberta', 'https://www.alberta.ca/starting-a-tenancy'], sources: ['https://www.alberta.ca/starting-a-tenancy', 'https://www.alberta.ca/during-a-tenancy', 'https://open.alberta.ca/dataset/b20cb59c-1727-42e5-a1e6-bc253f2c904f/resource/3a353c8b-d656-49e7-aa11-4a3d9595002d/download/sartr-rta-handbook-2025-06.pdf', 'https://www.landlordandtenant.org/shared-accommodation/'] },
  BC: { name: 'British Columbia', zone: 'America/Vancouver', hours: [8, 20], ahead: 30, open: true,
    entry: 'Written notice 24 hours to 30 days ahead, with the reason. Between 8 am and 9 pm.', deposit: "Up to half a month's rent, plus up to half a month for a pet. Not first and last month's rent.",
    increase: 'Three months of notice on the official form, at most once every 12 months, and no more than the yearly limit.', lease: 'a written tenancy agreement', leaseNote: "The province's own form is RTB-1.", shared: true, leaving: "One renter's notice ends the tenancy for everyone on the lease. Anyone staying needs a new written agreement with the landlord.",
    check: { needed: true, text: 'You must inspect together and make a written report when moving in and when moving out. The landlord offers at least two times, and gives the renter a signed copy within 7 days of moving in. Skipping it can cost either of you your claim to the deposit.', form: ['Condition Inspection Report (RTB-27)', 'https://www2.gov.bc.ca/assets/gov/housing-and-tenancy/residential-tenancies/forms/rtb27.pdf'] },
    office: ['Residential tenancies in BC', BC.slice(0, -1)], sources: ['https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/02078_01', `${BC}starting-a-tenancy/deposits-fees`, `${BC}rent-rtb/rent-increases`, 'https://www2.gov.bc.ca/assets/gov/housing-and-tenancy/residential-tenancies/policy-guidelines/gl13.pdf'] },
  MB: { name: 'Manitoba', zone: 'America/Winnipeg', hours: [8, 20], ahead: 14, open: true,
    entry: 'Written notice 24 hours to two weeks ahead, with the reason, at a reasonable time.', deposit: "Up to half a month's rent, plus up to one month for a pet.",
    increase: 'Three months of written notice, normally once every 12 months, and no more than the yearly limit unless approved.', lease: "Manitoba's standard tenancy agreement", end: 'The landlord must offer a renewal three months before the end.',
    check: { text: 'A written report is required if either of you asks for one, at the start or at the end. You both sign it and keep a copy.', form: ['Condition reports in Manitoba', `${MB}resource_list/conditionrpt.pdf`] },
    office: ['Residential Tenancies Branch', `${MB}faqsrent.html`], sources: ['https://web2.gov.mb.ca/laws/statutes/archive/r119(2024-06-03).php?df=2023-05-30&lang=en', `${MB}resource_list/what_mb_ll_need_to_know.pdf`, 'https://web2.gov.mb.ca/laws/regs/current/forms/071_2010/form_1e.pdf'] },
  NB: { name: 'New Brunswick', zone: 'America/Moncton', hours: [8, 20], rest: 'Sundays or public holidays', holidays: true, open: true,
    entry: 'At least 24 hours of notice to visit or show the home, and normally seven days in writing for routine repairs. Between 8 am and 8 pm, and not on a Sunday or holiday.', deposit: "Up to one month's rent. The landlord must send it to Service New Brunswick within 15 days.",
    increase: 'Six months of written notice, at most once every 12 months, not in the first 12 months, and within the current limit.', lease: "New Brunswick's standard form of lease", end: 'A fixed-term lease ends at the end of the agreed period.', shared: true,
    check: { text: 'The province advises you to inspect together at the start and the end, write down what you find, sign it, and keep a copy each.', form: ['Accommodation Inspection Report', `${NB}inspections.html`] },
    office: ['Renting in New Brunswick', `${NB}landlords.html`], sources: ['https://laws.gnb.ca/en/document/cs/r-10.2', `${NB}landlord-entry.html`, `${NB}increase.html`, `${NB}lease.html`] },
  NL: { name: 'Newfoundland and Labrador', zone: 'America/St_Johns', hours: [8, 20], open: true,
    entry: 'Written notice at least 24 hours ahead, at a reasonable time.', deposit: "Up to three quarters of a month's rent.",
    increase: 'Six months of written notice for a monthly tenancy, at most once every 12 months. Not during a fixed term.', lease: 'the rental agreement', end: "To end a fixed term, a landlord gives at least three months' notice before the last day, and a renter two.", leaving: "One renter's notice can end the agreement for everyone on it.",
    check: { text: 'The province says a condition report should be done at the start and at the end. The home should be empty for it, unless you both agree otherwise.', form: ['Rental Premises Condition Report', 'https://www.gov.nl.ca/gs/faq/landlord-faq/'] },
    office: ['Landlord and tenant questions', 'https://www.gov.nl.ca/gs/faq/landlord-faq/'], sources: ['https://www.assembly.nl.ca/legislation/sr/statutes/r14-2.htm', 'https://www.gov.nl.ca/gs/files/landlord-guide-for-landlords-tenants.pdf'] },
  NS: { name: 'Nova Scotia', zone: 'America/Halifax', hours: [8, 20], ahead: 30, open: true,
    entry: 'Written notice 24 hours to 30 days ahead, with the date and time. Between 8 am and 8 pm.', deposit: "Up to half a month's rent. No application fees.",
    increase: 'Four months of written notice, at most once every 12 months. A temporary limit applies to people staying in the same home.', lease: "Nova Scotia's standard form of lease (Form P)", end: 'A fixed term does not renew by itself. Ask your landlord for written consent if you plan to stay.', shared: true, leaving: "One renter's notice ends the lease for everyone on it. Anyone staying can ask for a new lease.",
    check: { text: 'A signed report within 7 days of the start, and again of the end, is recommended. If you make one, it becomes part of the lease.', form: ['Rental Unit Condition Report', 'https://novascotia.ca/sns/pdf/ans-residential-tenancies-rental-unit-conditiion-report.pdf'] },
    office: ['Renting guide', `${NS}1-1764/residential-tenancies-guides-renting-en.pdf`], sources: ['https://novascotia.ca/just/regulations/regs/rtsflease.htm', 'https://nslegislature.ca/sites/default/files/legc/statutes/residential%20tenancies.pdf', `${NS}1-1764/residential-tenancies-guides-renting-en.pdf`, `${NS}1-1763/residential-tenancies-guides-ending-tenancy-en.pdf`, 'https://www.novascotia.ca/documents/multiple-tenants-policy-residential-tenancies'] },
  ON: { name: 'Ontario', zone: 'America/Toronto', hours: [8, 20], open: true,
    entry: 'Written notice at least 24 hours ahead, with the reason. Between 8 am and 8 pm.', deposit: "Up to one month's rent, used only for the last month. No damage or pet deposits. A key deposit can't be more than the cost of the keys.",
    increase: '90 days of written notice, normally once every 12 months. A yearly limit covers most homes.', lease: "Ontario's standard lease", end: 'A lease normally continues month to month if nobody signs a new one.', shared: true, leaving: 'A notice to end a shared lease normally has to come from all the renters together.',
    check: { text: 'We found no rule that makes a report compulsory, but it helps if you ever disagree. A landlord can\'t take a damage deposit, or use the rent deposit to pay for damage.' },
    office: ["Ontario's renting rules", `${ONT}page/renting-ontario-your-rights`], sources: [`${ONT}laws/statute/06r17`, 'https://tribunalsontario.ca/documents/ltb/Brochures/Guide%20to%20RTA%20(English).html', 'https://stepstojustice.ca/questions/housing-law/do-i-have-pay-deposit-when-i-rent-new-place/', 'https://tribunalsontario.ca/documents/ltb/Interpretation%20Guidelines/21%20-%20Landlords%20Tenants%20Occupants%20and%20Residential%20Tenancies.html', 'https://tribunalsontario.ca/documents/ltb/Brochures/How%20a%20Tenant%20Can%20End%20Their%20Tenancy%20(EN).html'] },
  PE: { name: 'Prince Edward Island', zone: 'America/Halifax', hours: [9, 20], open: true,
    entry: 'Written notice at least 24 hours ahead. Between 9 am and 9 pm.', deposit: "Up to one month's rent, kept in an account that earns interest.",
    increase: 'Three months of notice on the official form, at most once every 12 months, and no more than the yearly limit unless approved.', lease: "PEI's standard tenancy agreement (Form 1)", leaseNote: 'The agreement must say what the last renter paid.', shared: true,
    check: { needed: true, text: 'The landlord must offer at least two times to inspect together when the renter moves in, and complete the official report. You both sign it, and the renter gets a copy. Do the same when moving out.', form: ['Landlord Condition Inspection Report (Form 5)', PE] },
    office: ['Rental Office', `${PE}faqs/`], sources: ['https://www.princeedwardisland.ca/sites/default/files/legislation/r-13-11-_residential_tenancy_act.pdf', `${PE}faqs/`, `${PE}rent-increases/`, `${PE}security-deposits-faqs/`, 'https://irac.pe.ca/wp-content/uploads/Order-LR24-08.pdf'] },
  QC: { name: 'Quebec', zone: 'America/Toronto', hours: [9, 19], open: false,
    entry: "At least 24 hours of notice. Visits between 9 am and 9 pm, and work between 7 am and 7 pm.", deposit: "None. A landlord can only ask for the first month's rent. Postdated cheques can't be required either.",
    increase: 'Only when the lease renews, with written notice. For a lease of a year or more, that is three to six months before it ends.', lease: 'the mandatory lease form from the Tribunal administratif du logement', end: 'The lease renews automatically.',
    office: ['Tribunal administratif du logement', `${QC}the-dwelling/access-to-the-dwelling-and-visiting-rights`], sources: [`${QC}the-dwelling/access-to-the-dwelling-and-visiting-rights`, `${QC}renewal-of-the-lease-and-fixing-of-rent/changing-a-condition-of-the-lease`, 'https://educaloi.qc.ca/en/legal-news/rental-security-deposits-a-common-yet-illegal-practice/'] },
  SK: { name: 'Saskatchewan', zone: 'America/Regina', hours: [8, 20], rest: 'Sundays', window: 4, ahead: 7, open: true,
    entry: "Written notice 24 hours to 7 days ahead, with a window of up to four hours. Between 8 am and 8 pm, and not on a Sunday or the renter's day of worship unless they agree.", deposit: "Up to one month's rent. Half is due at signing, and the rest within two months of moving in.",
    increase: 'For a monthly tenancy, 12 months of written notice, or six from members of certain landlord associations. Not in the first 18 months. In a fixed term, only if the lease already says so.', lease: 'the lease', end: 'The landlord must say at least two months before a fixed term ends whether they plan to renew.', shared: true,
    check: { text: 'We couldn\'t confirm whether a written report is compulsory, so please ask the Office of Residential Tenancies. One done together helps with any question about the deposit.' },
    office: ['Office of Residential Tenancies', `${SK}residents/housing-and-renting/renting-and-leasing/rent-increases`], sources: [`${SK}business/housing-development-construction-and-property-management/landlords-and-rental-properties/landlords-rights-on-entering-a-property-or-unit`, `${SK}residents/housing-and-renting/renting-and-leasing/security-deposits`, `${SK}residents/housing-and-renting/renting-and-leasing/rent-increases`, `${SK}residents/housing-and-renting/renting-and-leasing/tenancy-agreements`] },
};
/** Homes and listings made before provinces were added are in Ontario unless someone says otherwise. */
export const DEFAULT = 'ON';
export const rulesFor = (p) => RULES[p] ?? RULES[DEFAULT];
/** Several renters on one lease. Where no official source was found, it says to check rather than guess. */
export const together = (p) => (rulesFor(p).shared ? 'When several people sign one lease, the landlord can usually ask any one of them for all of the rent, not only a share.' : 'When several people sign one lease, check what it says about who owes the rent. Each of you may be asked for all of it.');
/** What to say beside a move-in or move-out check. The app's own check never stands in for an official report. */
export const checkRules = (p) => ({ text: "Check with your province's rental office whether a written report is needed.", ...rulesFor(p).check, name: rulesFor(p).name, office: rulesFor(p).office });
export const leaving = (p) => rulesFor(p).leaving ?? "Moving out doesn't by itself take you off the lease, and ending it can affect the others. Ask before you go.";
/** For roommates. The rules on choosing who shares a home differ by province, so the app keeps to the careful side everywhere. */
export const LIVING = 'Describe how you live, not who you are or who you want to live with. Leave out things like age, sex, religion, origin, family, health and income.';
export const offLease = "If you aren't on the lease, your arrangement is with the renter, not the landlord, and the usual rental rules may not protect you. Agree in writing on your share and how much notice you'd each give.";
/** The furthest day a landlord can offer, counted from today. */
export const daysAhead = (p, visit = true) => (visit && rulesFor(p).ahead) || 90;
export const openProvinces = Object.entries(RULES).filter(([, r]) => r.open).map(([k, r]) => [k, r.name]);
export const isOpenProvince = (p) => Object.hasOwn(RULES, p ?? '') && RULES[p].open;

const nth = (y, m, weekday, n) => { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return `${y}-${String(m).padStart(2, '0')}-${String(1 + ((weekday - first + 7) % 7) + (n - 1) * 7).padStart(2, '0')}`; };
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}
/** A cautious list: it includes days that are holidays in only some places. */
export function isHoliday(day) {
  const y = Number(day.slice(0, 4)), sunday = easter(y), may25 = `${y}-05-25`, victoria = addDays(may25, -(((new Date(`${may25}T00:00:00Z`).getUTCDay() + 6) % 7) || 7));
  return [`${y}-01-01`, nth(y, 2, 1, 3), addDays(sunday, -2), addDays(sunday, 1), victoria, `${y}-07-01`, nth(y, 8, 1, 1), nth(y, 9, 1, 1), `${y}-09-30`, nth(y, 10, 1, 2), `${y}-11-11`, `${y}-12-25`, `${y}-12-26`].includes(day);
}
const clock = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
export const hoursText = (p) => `between ${clock(rulesFor(p).hours[0])} and ${clock(rulesFor(p).hours[1])}`;
/** What to say beside a form for choosing times. */
export const timesHint = (p, { urgent = false, visit = true } = {}) => { const r = rulesFor(p); return `${urgent ? 'B' : 'At least 24 hours from now, b'}${hoursText(p).slice(1)}.${visit && r.rest && !urgent ? ` Not on ${r.rest}.` : ''}${visit && r.window ? ` Up to ${r.window} hours each.` : ''}${visit && r.ahead ? ` No more than ${r.ahead} days ahead.` : ''}`; };
/** Why a landlord can't offer to come then, or null. An emergency can't wait for Monday. */
export function visitProblem(p, slot, { urgent = false, visit = true } = {}) {
  const r = rulesFor(p), at = (h) => `${String(h).padStart(2, '0')}:00`, mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  if (slot.start < at(r.hours[0]) || slot.end > at(r.hours[1])) return `Please offer times ${hoursText(p)}.`;
  if (!visit) return null;
  if (r.rest && !urgent && (new Date(`${slot.date}T00:00:00Z`).getUTCDay() === 0 || (r.holidays && isHoliday(slot.date)))) return `In ${r.name}, landlords shouldn't come on ${r.rest}. Please choose another day.`;
  if (r.window && mins(slot.end) - mins(slot.start) > r.window * 60) return `In ${r.name}, each time can be up to ${r.window} hours long.`;
  return null;
}

// Phrases that turn people away. Human rights law covers housing in every province. This catches the plain ones, not all of them.
const SHUTS_OUT = [/\b(no|without) (kids?|children|child|babies|baby|famil(y|ies)|couples|immigrants?|newcomers?|refugees?|foreigners?|students?|welfare|odsp|ow|aish|(social|income|public|disability|government) (assistance|support|benefits?)|(single )?(moms?|mothers?|parents?))\b/i,
  /\b(adults?|professionals?|singles?|couples|females?|males?|women|men|ladies|girls|boys|canadians?|citizens?|christians?|muslims?|jews|jewish|hindus?|sikhs?|catholics?|whites?|asians?|indians?|seniors?)[ -]only\b/i, /\bonly (for )?(adults?|professionals|singles|couples|females?|males?|women|men|canadians|citizens|christians|muslims|hindus|sikhs|catholics|whites|asians|indians)\b/i,
  /\bmust (be employed|have a job|be a (citizen|professional)|speak english)\b/i, /\b(adultes?|professionnels?) seulement\b/i, /\b(pas d['’]|sans |aucuns? )(enfants?|étudiants?|bs|aide sociale)\b/i];
/** The first such phrase, or undefined. */
export const shutsOut = (s) => SHUTS_OUT.map((r) => s.match(r)?.[0]).find(Boolean);
export const FAIR = 'Describe the place, not the person you want. Human rights law across Canada protects people from being turned away for things like race, religion, origin, disability, sex, family or age, and in many provinces for receiving assistance.';
