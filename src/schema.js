export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, email TEXT UNIQUE COLLATE NOCASE, name TEXT NOT NULL, pass TEXT, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resets(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS homes(
  id INTEGER PRIMARY KEY, label TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', rent_cents INTEGER NOT NULL, rent_day INTEGER NOT NULL,
  lease_end TEXT, closed INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS members(
  home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK(role IN ('renter','landlord')), joined INTEGER NOT NULL, last_read INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(home_id, role), UNIQUE(home_id, user_id));
CREATE TABLE IF NOT EXISTS invites(token TEXT PRIMARY KEY, home_id INTEGER NOT NULL UNIQUE REFERENCES homes(id), role TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS items(
  id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL REFERENCES homes(id), kind TEXT NOT NULL CHECK(kind IN ('repair','visit')),
  title TEXT NOT NULL, room TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', urgent INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL, due TEXT, seq INTEGER NOT NULL DEFAULT 1, slots TEXT NOT NULL DEFAULT '[]', slot TEXT, booked_ref TEXT,
  created INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS items_home ON items(home_id, stage);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id), user_id INTEGER REFERENCES users(id), text TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS events_item ON events(item_id);
CREATE TABLE IF NOT EXISTS commitments(
  id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id),
  category TEXT NOT NULL, ref TEXT NOT NULL UNIQUE, kept INTEGER NOT NULL, days_late INTEGER NOT NULL DEFAULT 0,
  label TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', excused INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'counted' CHECK(status IN ('counted','claimed','disputed')), at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS commitments_user ON commitments(user_id, home_id);
CREATE TABLE IF NOT EXISTS praise(
  item_id INTEGER NOT NULL REFERENCES items(id), from_id INTEGER NOT NULL REFERENCES users(id), to_id INTEGER NOT NULL REFERENCES users(id),
  word TEXT NOT NULL, PRIMARY KEY(item_id, from_id));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS messages_home ON messages(home_id, id);
CREATE TABLE IF NOT EXISTS lease_answers(home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id), answer TEXT NOT NULL, PRIMARY KEY(home_id, user_id));
CREATE TABLE IF NOT EXISTS rents(
  home_id INTEGER NOT NULL REFERENCES homes(id), period TEXT NOT NULL, due TEXT NOT NULL, paid_on TEXT NOT NULL,
  by_id INTEGER NOT NULL REFERENCES users(id), agreed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(home_id, period));
CREATE TABLE IF NOT EXISTS changes(id INTEGER PRIMARY KEY AUTOINCREMENT, home_id INTEGER NOT NULL UNIQUE REFERENCES homes(id), by_id INTEGER NOT NULL REFERENCES users(id), data TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS files(
  id INTEGER PRIMARY KEY, home_id INTEGER NOT NULL REFERENCES homes(id), item_id INTEGER REFERENCES items(id), user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, key TEXT NOT NULL UNIQUE, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shares(
  id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id), role TEXT NOT NULL, hidden TEXT NOT NULL DEFAULT '[]', expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mail_log(ref TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS listings(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, kind TEXT NOT NULL, area TEXT NOT NULL, near TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL, rent_cents INTEGER NOT NULL, bedrooms INTEGER NOT NULL, available TEXT NOT NULL, included TEXT NOT NULL DEFAULT '[]', details TEXT NOT NULL DEFAULT '',
  show_record INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','offered','rented','closed','removed')),
  held INTEGER NOT NULL DEFAULT 0, expires TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS listings_open ON listings(status, held, expires);
CREATE INDEX IF NOT EXISTS listings_user ON listings(user_id);
CREATE TABLE IF NOT EXISTS listing_photos(id INTEGER PRIMARY KEY AUTOINCREMENT, listing_id INTEGER NOT NULL REFERENCES listings(id), key TEXT NOT NULL UNIQUE);
CREATE INDEX IF NOT EXISTS photos_listing ON listing_photos(listing_id);
CREATE TABLE IF NOT EXISTS listing_reports(
  listing_id INTEGER NOT NULL REFERENCES listings(id), user_id INTEGER NOT NULL REFERENCES users(id), reason TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  reviewed INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY(listing_id, user_id));
CREATE TABLE IF NOT EXISTS enquiries(
  id INTEGER PRIMARY KEY, listing_id INTEGER NOT NULL REFERENCES listings(id), renter_id INTEGER NOT NULL REFERENCES users(id),
  stage TEXT NOT NULL CHECK(stage IN ('reply','choose','viewing','offered','joined','declined','withdrawn','gone')), due TEXT, seq INTEGER NOT NULL DEFAULT 1, rev INTEGER NOT NULL DEFAULT 1,
  slots TEXT NOT NULL DEFAULT '[]', slot TEXT, offer TEXT, home_id INTEGER REFERENCES homes(id), share_record INTEGER NOT NULL DEFAULT 0,
  first_due TEXT, answered TEXT, renter_read INTEGER NOT NULL DEFAULT 0, landlord_read INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, UNIQUE(listing_id, renter_id));
CREATE INDEX IF NOT EXISTS enquiries_renter ON enquiries(renter_id);
CREATE TABLE IF NOT EXISTS enquiry_messages(
  id INTEGER PRIMARY KEY, enquiry_id INTEGER NOT NULL REFERENCES enquiries(id), user_id INTEGER NOT NULL REFERENCES users(id), step INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS enquiry_messages_enquiry ON enquiry_messages(enquiry_id, id);
CREATE TABLE IF NOT EXISTS listing_samples(listing_id INTEGER PRIMARY KEY REFERENCES listings(id));
CREATE TABLE IF NOT EXISTS profiles(user_id INTEGER NOT NULL REFERENCES users(id), role TEXT NOT NULL CHECK(role IN ('renter','landlord')), shown TEXT NOT NULL, hidden TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(user_id, role));
CREATE TABLE IF NOT EXISTS home_promises(home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id), list TEXT NOT NULL, PRIMARY KEY(home_id, user_id));
CREATE TABLE IF NOT EXISTS profile_references(user_id INTEGER NOT NULL REFERENCES users(id), role TEXT NOT NULL, token TEXT UNIQUE, expires INTEGER NOT NULL, answers TEXT, shown INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, role));
CREATE TABLE IF NOT EXISTS enquiry_marks(
  id INTEGER PRIMARY KEY, enquiry_id INTEGER NOT NULL REFERENCES enquiries(id), user_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL CHECK(kind IN ('answer','viewing')), ref TEXT NOT NULL,
  kept INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'counted' CHECK(status IN ('counted','claimed','disputed')), day TEXT NOT NULL, UNIQUE(enquiry_id, user_id, kind, ref));
CREATE INDEX IF NOT EXISTS enquiry_marks_user ON enquiry_marks(user_id);
CREATE TABLE IF NOT EXISTS home_places(home_id INTEGER PRIMARY KEY REFERENCES homes(id), province TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS listing_places(listing_id INTEGER PRIMARY KEY REFERENCES listings(id), province TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS listing_rights(listing_id INTEGER PRIMARY KEY REFERENCES listings(id), basis TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS listing_spots(listing_id INTEGER PRIMARY KEY REFERENCES listings(id), lat REAL NOT NULL, lng REAL NOT NULL, wide INTEGER NOT NULL DEFAULT 1, nearby TEXT);
CREATE TABLE IF NOT EXISTS co_renters(home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id), lease INTEGER NOT NULL, joined INTEGER NOT NULL, last_read INTEGER NOT NULL DEFAULT 0, left_at INTEGER, PRIMARY KEY(home_id, user_id));
CREATE INDEX IF NOT EXISTS co_renters_user ON co_renters(user_id);
CREATE TABLE IF NOT EXISTS co_invites(id INTEGER PRIMARY KEY AUTOINCREMENT, home_id INTEGER NOT NULL REFERENCES homes(id), by_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL, lease INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS message_starts(home_id INTEGER NOT NULL REFERENCES homes(id), user_id INTEGER NOT NULL REFERENCES users(id), after_id INTEGER NOT NULL, PRIMARY KEY(home_id, user_id));
CREATE TABLE IF NOT EXISTS change_votes(change_id INTEGER NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY(change_id, user_id));
CREATE TABLE IF NOT EXISTS searches(user_id INTEGER PRIMARY KEY REFERENCES users(id), data TEXT NOT NULL, landlords INTEGER NOT NULL DEFAULT 0, alerts INTEGER NOT NULL DEFAULT 0, alerted INTEGER NOT NULL DEFAULT 0, expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS listing_calls(listing_id INTEGER PRIMARY KEY REFERENCES listings(id), note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS listing_passes(listing_id INTEGER NOT NULL REFERENCES listings(id), user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY(listing_id, user_id));
CREATE TABLE IF NOT EXISTS roommate_cards(key INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL UNIQUE REFERENCES users(id), data TEXT NOT NULL, expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS roommate_pairs(
  id INTEGER PRIMARY KEY AUTOINCREMENT, a_id INTEGER NOT NULL REFERENCES users(id), b_id INTEGER NOT NULL REFERENCES users(id), by_id INTEGER NOT NULL REFERENCES users(id),
  stage TEXT NOT NULL CHECK(stage IN ('asked','talking','no','ended')), rev INTEGER NOT NULL DEFAULT 1, a_read INTEGER NOT NULL DEFAULT 0, b_read INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, UNIQUE(a_id, b_id), CHECK(a_id < b_id));
CREATE INDEX IF NOT EXISTS roommate_pairs_b ON roommate_pairs(b_id);
CREATE TABLE IF NOT EXISTS roommate_messages(id INTEGER PRIMARY KEY AUTOINCREMENT, pair_id INTEGER NOT NULL REFERENCES roommate_pairs(id), user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS roommate_messages_pair ON roommate_messages(pair_id, id);
CREATE TABLE IF NOT EXISTS roommate_reports(pair_id INTEGER NOT NULL REFERENCES roommate_pairs(id), user_id INTEGER NOT NULL REFERENCES users(id), reason TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', reviewed INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY(pair_id, user_id));
CREATE TABLE IF NOT EXISTS roommate_blocks(user_id INTEGER PRIMARY KEY REFERENCES users(id), at INTEGER NOT NULL);
`;
