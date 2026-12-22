# Good Terms

A shared home record for one renter and one landlord: repairs, visits, messages, lease check-ins, files, and a track record built from kept commitments.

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

## Settings

| Setting | What it is |
|---|---|
| `APP_URL` | The public address. Required when live, and must start with `https://` |
| `DATA_DIR` | Where the database and uploads are kept. Default `./data` |
| `PORT` | Default 3000 |
| `MAIL_API_KEY`, `MAIL_FROM` | A [Resend](https://resend.com) key and sender address. Without them, emails print to the log and password reset is off |
| `SIGNUP_CODE` | If set, new people need this code or a working invitation |
| `CLIENT_IP_HEADER` | The header your host uses for the visitor's address, such as `fly-client-ip`. Set it only if your host always overwrites that header |

Keep keys in your host's secret settings, not in these files.

## Going live

Every change to `main` is tested, then put online at Fly.io in Toronto by `.github/workflows/deploy.yml`. It needs two repository secrets (**Settings → Secrets and variables → Actions → New repository secret**):

| Secret | What it is |
|---|---|
| `FLY_API_TOKEN` | An organization token from your [Fly.io dashboard](https://fly.io/dashboard), under **Tokens** |
| `SIGNUP_CODE` | A code you make up: 8 to 64 letters, numbers or dashes. New people need it, or an invitation from someone already in |

Add a payment card to Fly.io first. Without one, its trial stops the app every few minutes.

Run only one copy, because the database is a single file. `npm run backup -- some-folder` copies everything safely while the app runs. Schedule it, and keep the copies somewhere else.

**Before real people use it:** have an Ontario lawyer review the record and sharing features (privacy law and the Consumer Reporting Act), write a privacy policy and terms, set up email and backups, and get a security review.

## Not built yet

Roommates or more than one landlord per home, email address verification, payments and subscriptions, unpaid-rent tracking, French, and phone apps. It works in a phone's browser.

## Tests

```bash
npm test
```
