# Rental rules by province

Every home and listing has a province, and the app follows its rules. They are kept in `src/rules.js`, each with links to its official sources. Last checked December 23, 2026, mostly from search summaries of official pages rather than a full reading of each Act.

This is general information. **A lawyer should review it before real people rely on it.**

## What the app enforces

| Province | Landlord visits the app allows | Furthest ahead |
|---|---|---|
| Alberta | 8 am to 8 pm, not Sundays or holidays | 90 days |
| British Columbia | 8 am to 8 pm (law: 9 pm) | 30 days |
| Manitoba | 8 am to 8 pm (law: a reasonable time) | 14 days |
| New Brunswick | 8 am to 8 pm, not Sundays or holidays | 90 days |
| Newfoundland and Labrador | 8 am to 8 pm (law: a reasonable time) | 90 days |
| Nova Scotia | 8 am to 8 pm | 30 days |
| Ontario | 8 am to 8 pm | 90 days |
| Prince Edward Island | 9 am to 8 pm (law: 9 pm) | 90 days |
| Saskatchewan | 8 am to 8 pm, not Sundays, up to 4 hours each | 7 days |

- Visits need at least 24 hours everywhere. Urgent repairs the renter asked for can be sooner, and on any day.
- Viewings of a listing use the same hours, without the Sunday, holiday and window limits. The landlord is reminded that anyone living there now needs proper notice.
- Dates and times follow the clock where the home is.
- A higher rent can't be suggested until someone confirms that the official notice was given.
- Listings and landlord profiles refuse wording that plainly turns people away, such as "no kids". It catches common phrases, not everything.

## What the app explains but doesn't check

Deposit limits, lease forms, rent increase notice and limits, and what happens when a lease ends. Yearly rent limits aren't shown as numbers, because they change.

## Sharing a lease

| Province | Each renter can be asked for all of the rent | One renter's notice |
|---|---|---|
| Alberta | Yes | Leaving the lease needs the landlord and other renters to agree |
| British Columbia | Yes | Ends it for everyone |
| Manitoba | Only confirmed for Manitoba Housing | Not found |
| New Brunswick | Yes | Not found |
| Newfoundland and Labrador | Not found | Ends it for everyone |
| Nova Scotia | Yes | Ends it for everyone, and others can ask for a new lease |
| Ontario | Yes | Normally has to come from all renters together |
| Prince Edward Island | Yes, from one 2024 appeal order | Not found |
| Saskatchewan | Yes | Not found |

Where nothing was found, the app tells people to check rather than guessing. These come from search summaries: the official pages couldn't be opened while this was built, so **a person should read them**. BC's guideline may have been updated in December 2026.

## Matching people

From search summaries in December 2026, not a full reading:

- **Licensing.** Ontario's definition of a real estate trade is broad. It covers leases, and acts or advertising that help one along. Ontario and BC both tie licensing to acting for others, and pay or expected pay appears in what was found. Matching is free, takes no side and chooses nobody, but **a lawyer should confirm that this is enough in each province**. Nothing was found for the other provinces. Don't add a fee, paid placement or a share of rent before then.
- **Human rights.** Ontario, BC, Nova Scotia and Saskatchewan have exceptions for some homes shared with the owner. Nova Scotia's applies only if the room isn't advertised. No clear answer was found for Alberta, Manitoba, New Brunswick, Newfoundland and Labrador or PEI, or for roommates choosing each other. So the app uses none of these exceptions: it never asks who someone is, and refuses wording that turns groups away.
- **Privacy.** People opt in to each part, see what will be shown before they agree, and can stop at any time.
- **Emails.** Canada's anti-spam law needs consent, who is sending, and an easy way to stop. Emails about places go only to people who ticked the box, and say how to stop. Before real use, add the sender's mailing address and a one-step way to stop that works without signing in.
- **Sharing with the owner.** Rental rules may not cover it, so the roommate pages say to check.

Sources: [Ontario's real estate Act](https://www.ontario.ca/laws/statute/02r30), [BC's real estate Act](https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/04042_01), [Ontario's human rights code](https://www.ontario.ca/laws/statute/90h19), [BC, landlords](https://bchumanrights.ca/human-rights/rights-and-responsibilities/landlord/), [Nova Scotia's human rights Act](https://nslegislature.ca/sites/default/files/legc/statutes/human%20rights.pdf), [Saskatchewan's human rights code](https://saskatchewanhumanrights.ca/wp-content/uploads/2020/03/Code2018.pdf), [federal consent guidelines](https://www.priv.gc.ca/en/privacy-topics/business-privacy/collecting-personal-information/consent/gl_omc_201805/).

## Not open yet

- **Quebec.** Its rules are recorded, but businesses serving Quebec generally need to offer French, and the app is only in English. Quebec also has its own privacy law.
- **Yukon, Northwest Territories, Nunavut.** Not researched.

## Still to check

- **Real estate licensing.** Owners can generally rent out their own place without an agent, though this is unconfirmed for Manitoba, New Brunswick and PEI. Whether Good Terms itself needs a licence is a question for the lawyer, province by province. Until then: no commissions, no fees per lease, no holding deposits or rent, no paid referrals to agents, and no choosing or negotiating on anyone's behalf.
- Consumer reporting law outside Ontario, for references and shared records.
- Privacy law: Alberta and BC have their own private-sector laws. The federal one covers most others.
- Seven days' notice for routine repairs in New Brunswick is explained, not enforced.
- Whether, and where, a renter needs the landlord's agreement before a roommate moves in. The app only says to read the lease.
- Some rentals follow other rules, such as sharing a kitchen or bathroom with the owner (confirmed for Alberta, BC, New Brunswick and Ontario), student housing or mobile homes.
