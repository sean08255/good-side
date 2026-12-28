-- One database is one barbershop. Money is in centavos. Days are Philippine dates (YYYY-MM-DD) and times are minutes after midnight.
-- hours is a JSON list of seven days, Sunday first: [open, close] in minutes, or null when closed.
CREATE TABLE shop (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  hours TEXT NOT NULL,
  step INTEGER NOT NULL DEFAULT 15,
  days_ahead INTEGER NOT NULL DEFAULT 30,
  notice INTEGER NOT NULL DEFAULT 30,
  cutoff INTEGER NOT NULL DEFAULT 60
);

CREATE TABLE barbers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  hours TEXT NOT NULL,
  share INTEGER NOT NULL DEFAULT 50 CHECK (share BETWEEN 0 AND 100),
  sort INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 5 AND 240 AND minutes % 5 = 0),
  price INTEGER NOT NULL CHECK (price >= 0),
  sort INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE barber_services (
  barber_id TEXT NOT NULL REFERENCES barbers (id),
  service_id TEXT NOT NULL REFERENCES services (id),
  PRIMARY KEY (barber_id, service_id)
) WITHOUT ROWID;

-- No barber means the whole shop is closed that day.
CREATE TABLE days_off (
  id TEXT PRIMARY KEY,
  barber_id TEXT REFERENCES barbers (id),
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX days_off_day ON days_off (day);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'barber')),
  barber_id TEXT REFERENCES barbers (id),
  salt TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users (id), expires_at INTEGER NOT NULL);
CREATE TABLE login_tries (user_id TEXT PRIMARY KEY REFERENCES users (id), count INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0);
CREATE TABLE online_tries (who TEXT NOT NULL, hour INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (who, hour)) WITHOUT ROWID;

-- Online bookings, bookings made by phone, walk-ins and blocked time all share this table.
-- The name and price are copied in, so a later price change does not rewrite old visits.
CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  barber_id TEXT NOT NULL REFERENCES barbers (id),
  any_barber INTEGER NOT NULL DEFAULT 0,
  service_id TEXT REFERENCES services (id),
  title TEXT NOT NULL,
  price INTEGER NOT NULL DEFAULT 0,
  minutes INTEGER NOT NULL,
  day TEXT NOT NULL,
  start_min INTEGER NOT NULL CHECK (start_min >= 0 AND start_min % 5 = 0),
  end_min INTEGER NOT NULL CHECK (end_min > start_min AND end_min <= 1440 AND end_min % 5 = 0),
  customer TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  style INTEGER,
  source TEXT NOT NULL CHECK (source IN ('online', 'phone', 'walkin', 'block')),
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'in_chair', 'done', 'cancelled', 'no_show')),
  link_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  created_by TEXT REFERENCES users (id),
  started_at INTEGER,
  finished_at INTEGER,
  total INTEGER,
  tip INTEGER,
  method TEXT CHECK (method IN ('cash', 'gcash', 'maya')),
  share INTEGER
);
CREATE INDEX bookings_day ON bookings (day);
CREATE INDEX bookings_phone ON bookings (phone, day);
-- A barber can only have one person in the chair.
CREATE UNIQUE INDEX bookings_in_chair ON bookings (barber_id) WHERE status = 'in_chair';

-- Every barber's day in pieces of 5 minutes. A piece can belong to only one booking, so the database itself refuses a double booking.
CREATE TABLE chair_time (
  barber_id TEXT NOT NULL REFERENCES barbers (id),
  day TEXT NOT NULL,
  tick INTEGER NOT NULL,
  booking_id TEXT NOT NULL REFERENCES bookings (id),
  PRIMARY KEY (barber_id, day, tick)
) WITHOUT ROWID;
CREATE INDEX chair_time_booking ON chair_time (booking_id);
