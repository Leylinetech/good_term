# Good Terms

**Always respect the rental laws of Canada and all of its provinces.** This covers every feature and all wording, not only Ontario.

- Look rules up in `src/rules.js`. Never write one province's rule, form, hours, time zone or link into a page or a check.
- Before adding or changing a rule, read the official source, link it in `src/rules.js`, and update `CHECKED`.
- When provinces differ, follow the place where the home is. When a rule is unclear, choose the more careful option and say so in `docs/rental-rules.md`.
- Don't open a province or territory (`open: true`) until its rules are in place and tested. Quebec also needs a French version.
- Never present the app as legal advice, a legal notice, or a lease.
- Before adding fees, payments, deposits, referrals or tenant screening, check real estate licensing. See `docs/rental-rules.md`.
- New features that collect or share details about people need a look at privacy, human rights and consumer reporting law first.
- A listing's real location must never reach someone without a booked viewing, not even through distances or nearby places. Use `rough()` in `src/geo.js`.
- A home can have several renters. Someone who isn't on the lease must never see the rent, lease, files or anyone's record, and a landlord gets no say over them in the app. See `docs/renting-together.md`.
- A roommate opening shows on a listing only while its renter and landlord both agree to it. The landlord never sees who asked, and has no say in the app over who is chosen.
- Never rate or describe an area by who lives there, crime, schools or places of worship.

Run `npm test` before pushing. New test files also go in the list in `test/cloudflare.test.js`.
- Move-in and move-out checks: nobody can change or remove someone else's words, notes stay once anyone has answered, and a check locks when everyone on the lease agrees. Never say it replaces a province's official report, and never have the app decide who pays for damage.
- Keep it simple. One main button per step, optional parts folded, and anything waiting on someone counted in the header and listed on **My homes**. Never fold away a safety note, a province's rule someone needs at that moment, or what a person is agreeing to.
