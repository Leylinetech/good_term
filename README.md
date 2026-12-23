# Good Terms

Find a place, then share a home record with your landlord or renter: listings, viewings, repairs, visits, messages, lease check-ins, files, and a track record built from kept commitments.

## Try it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer. In this folder, run these one at a time:

```bash
npm install
```

```bash
npm run seed
```

```bash
npm start
```

Open http://localhost:3000. Sign in as `maya@example.test` (renter) or `daniel@example.test` (landlord) with the password `good-terms-demo`. Use a private window for the second person to see both sides at once.

To start with an empty app instead, skip `npm run seed`.

## How the record works

| Person | What is tracked |
|---|---|
| Landlord | Replies on time, repairs finished on the agreed day, agreeing a time before visiting |
| Renter | Rent dates, replies on time, giving access as agreed |

- Replies are due in 3 days, or 1 day if urgent. A deadline that passes is a miss, even if nobody does anything.
- A repair counts as kept only when the renter confirms it, or doesn't answer for 10 days after it's marked done.
- Reporting a problem is never scored. Agreeing on a new date before the old one passes isn't a miss.
- Claims about the other person ("couldn't get in", "came by unannounced") count only if that person agrees.
- Rent dates count only once both people agree on them.
- Nobody can search for anyone. A person makes their own share link, it lasts 14 days, and it shows which areas were left out.

The rules are in `src/core.js`, with tests in `test/core.test.js`.

## Listings

Anyone with an account can list a place or browse. Addresses stay hidden until a viewing is booked, and photos lose their location data. The design, and what's planned for phone numbers and ID checks, is in `docs/rental-listings.md`.

Set `MODERATOR_EMAIL` to your own account's email to review reported listings at `/reports`. Create that account first, because email addresses aren't verified yet. The same page can add and remove 12 made-up sample listings for testing.

## Rental rules

Good Terms follows the rental rules of the province a home is in: visit hours, notice, deposits, rent increases, lease forms and local time. They live in `src/rules.js` with their official sources. What is covered, and what isn't, is in `docs/rental-rules.md`.

Several renters can share a home, on the lease or not. How that works is in `docs/renting-together.md`.

Renters can find places and roommates that fit, and landlords can invite renters without seeing who they are. How that works is in `docs/matching.md`.

## Profiles

Each person can have a renter profile and a landlord profile at `/profile`. Who sees what, and when, is in `docs/profiles.md`.

## Settings

| Setting | What it is |
|---|---|
| `APP_URL` | The public address. Required when live, and must start with `https://` |
| `DATA_DIR` | Where the database and uploads are kept. Default `./data` |
| `PORT` | Default 3000 |
| `MAIL_API_KEY`, `MAIL_FROM` | A [Resend](https://resend.com) key and sender address. Without them, emails print to the log and password reset is off |
| `SIGNUP_CODE` | If set, new people need this code or a working invitation |
| `MODERATOR_EMAIL` | The account that reviews reported listings |
| `REFERENCES` | `on` lets people ask one past landlord or renter for a reference. Off by default. Get legal advice first: passing on information about renters may count as consumer reporting |
| `CLIENT_IP_HEADER` | The header your host uses for the visitor's address, such as `fly-client-ip`. Set it only if your host always overwrites that header |

Keep keys in your host's secret settings, not in these files.

## Putting it online (Cloudflare, free plan)

This uses the same kind of setup as ManaLedger: one Cloudflare Worker with its own database, redeployed whenever `main` changes on GitHub. Settings are in `wrangler.toml`.

One-time setup at https://dash.cloudflare.com:

1. Open **Workers & Pages → Create application**, choose to import a Git repository, and pick `good_term`.
2. Name it exactly `good-terms`. Use branch `main`, leave the build command empty, and set the deploy command to `npx wrangler deploy`. Then deploy.
3. Open the Worker → **Settings → Variables and Secrets → Add**: type **Secret**, name `SIGNUP_CODE`, value a code you make up. Save and deploy.
4. Open the Worker's address with `/healthz` on the end. It should say `ok`.

There is no database to create: it comes with the Worker. Without `SIGNUP_CODE`, nobody can sign up. New people need the code, or an invitation from someone already in.

To try that version on your computer (sign-up code `try-it-out`):

```bash
npm run cloudflare
```

**While testing:** use made-up details. Data is kept in or near eastern North America, not necessarily in Canada, and there are no separate backups yet. If signing in fails with "exceeded resource limits", the free plan's processing limit is too small for secure password checks.

## Moving to an ordinary server later

The app itself doesn't depend on Cloudflare. `src/worker.js` and `src/cloud.js` are the only Cloudflare parts, and `src/server.js`, `src/db.js` and `src/disk.js` do the same job on any server. `Dockerfile` works with most hosts, and `fly.toml` is a starting point for Fly.io in Toronto. Run only one copy, because the database is a single file. `npm run backup -- some-folder` copies everything safely while the app runs.

**Before real people use it:** have a lawyer review the rules for each province you open in, and the record and sharing features (privacy and consumer reporting laws), write a privacy policy and terms, set up email and backups, and get a security review.

## Not built yet

More than one landlord per home, applying for a listing as a group, email address verification, payments and subscriptions, unpaid-rent tracking, French, and phone apps. It works in a phone's browser.

## Tests

```bash
npm test
```
