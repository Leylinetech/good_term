# Rental listings

**Why:** let a tenancy start in Good Terms, and ease the first worries. Renters fear scams and silence. Landlords fear strangers and no-shows.

**Decided:** an open page anyone with an account can browse. Considered instead: listings that open only from a shared link. That is easier to keep free of fakes, but doesn't help people find a place.

## How it works
- A landlord lists a place. Its street address stays hidden until a viewing is booked.
- A renter asks with a short message and up to three viewing times. The landlord has 3 days to answer. Each side always sees whose turn it is.
- After a viewing is booked, the landlord can offer the place with the rent and dates. The renter accepts the terms, and the two sign a lease outside the app. Then each confirms the place is rented, in either order. Once both have, the shared home is created and opens for both, the listing closes, and everyone else is told. Until then either person can step back.
- Landlords choose whether a listing shows their track record, including how many enquiries they answered on time. Renters choose whether to include theirs. It is all or nothing, and the other side is not warned when it's missing.
- Every listing has a province, and its rules apply to viewing times, the lease and the shared home. Wording that plainly turns a group of people away is refused.
- Whoever lists a place must say that they own it, or that the owner agreed they can rent it out. The answer and its date are kept, and renters see it with a note that nobody has checked it. Listings from before this was added ask their owner to confirm.
- **Maps.** A landlord can put a place on the map by finding its address, standing there, or placing a pin. It is optional. Renters see a circle on the listing, prices on the browse map, and can sort by what is near them.
- **Living score.** How many of 8 everyday places, such as groceries and transit, are about a 15-minute walk or less.
- Listings show places, never renters. Nobody can search for a person. A listing can say there's an opening for a roommate if its renter and landlord both agree, without naming the renter: see `docs/renting-together.md`.

## Safety
- Location data is stripped from every photo.
- **The real spot never reaches a renter until a viewing is booked.** Before that, everything shown (circle, distances, living score) is worked out from the middle of a fixed square on the map, so nobody can work back to the address. The square is 500 m wide in busy areas. In quiet areas it is 5 km wide and nearby places aren't listed, because there are fewer homes to blend in with.
- "Near me" rounds the person's position to about 1 km on their own device before sending it. It isn't saved.
- The living score only counts everyday places. It never uses who lives nearby, crime, places of worship or schools, because that could steer people by group.
- People can report a listing. Three reports hide it until the moderator looks.
- Listings hide themselves after 45 days unless renewed, so the page stays current.
- While testing, new accounts still need the sign-up code.

## Later, not built
- **Phone number at sign-up.** Needs a paid text message service. Do this, with moderation people keep up with, before the sign-up code is removed.
- **ID checks.** Use a specialist identity service, so the licence goes straight to them and never reaches Good Terms. Keep only "ID checked" and the date. Choose one that deletes the image, and offer a choice besides a driver's licence.
- **Background or credit checks.** Only with written consent, only once a landlord is ready to offer, through a licensed provider. Needs the lawyer review first (consumer reporting, privacy and human rights laws in each province).
- Applications, payments.

## Where the location data comes from
All free, with no account or key. `src/places.js` is the only file that asks them, apart from the map in the browser.

| What | Service | Know this |
|---|---|---|
| Finding an address | Government of Canada Geolocator (`geolocator.api.geo.ca`), which also searches OpenStreetMap | Takes about a second and misses some addresses, so people can place the pin themselves. Used only when someone presses the button, because OpenStreetMap's free search isn't meant for suggestions on every keystroke. We found no published limits or licence terms, so confirm them before growing. |
| Map, and what is nearby | OpenFreeMap, from OpenStreetMap | Allows commercial use, with no promise that it stays up. It must be credited, which the map does. A person's browser asks it for the map directly, so it sees their internet address. Say so in the privacy policy. |

If either is down, listing and browsing still work. The hourly job fills in missing living scores later.

**If this outgrows free services:** a paid address service would add suggestions while typing. Walk Score is a known brand, but needs an agreement and its own branding.
