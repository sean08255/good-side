import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { randomToken, sha256 } from '../shared/password.ts';
import { TICK, addDays, at, dayOf, firstGap, minuteOf, openTimes, weekday, type Range } from '../shared/times.ts';
import { METHODS, ROLES, STYLES, type Barber, type Booking, type DayOff, type DayView, type Hours, type Menu, type MyBooking, type OpenDay, type Report, type Service, type Settings, type ShopInfo, type Source, type Status, type User } from '../shared/types.ts';
import * as check from './check.ts';
import { Problem, read, text, whole } from './check.ts';
import type { Db, Param, Stmt } from './db.ts';

export interface Options {
  db: Db;
  /** Needed once, to create the shop and its owner. */
  setupCode?: string;
  /** The browser demo has no login, so it says who is using it. */
  demoUser?: () => string;
  now?: () => number;
  /** Something that tells visitors apart, so one person can't fill the whole week with bookings. */
  visitor?: (c: Context) => string;
}
type Env = { Variables: { user: User } };

const COOKIE = 'session', WEEK = 7 * 24 * 3600_000, MAX_TRIES = 8, LOCK = 5 * 60_000;
const MAX_PER_PHONE = 3, MAX_PER_HOUR = 10, KEEP_CONTACTS = 60;
const OPENING: Hours = Array(7).fill([600, 1200]);

export function createApp({ db, setupCode, demoUser, now = Date.now, visitor }: Options) {
  const app = new Hono<Env>().basePath('/api');
  const id = () => crypto.randomUUID();
  const today = () => dayOf(now());

  /* ---------- Who is asking ---------- */

  const USER = 'u.id, u.name, u.username, u.role, u.barber_id AS barberId, u.active';
  type UserRow = Omit<User, 'active'> & { active: number };
  const asUser = (u: UserRow): User => ({ ...u, active: !!u.active });

  async function whoIs(c: Context): Promise<User | null> {
    if (demoUser) {
      const row = await db.first<UserRow>(`SELECT ${USER} FROM users u WHERE u.id = ?`, demoUser());
      return row && asUser(row);
    }
    const token = getCookie(c, COOKIE);
    if (!token) return null;
    const row = await db.first<UserRow>(
      `SELECT ${USER} FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`, await sha256(token), now());
    return row && asUser(row);
  }
  async function startSession(c: Context, userId: string) {
    const token = randomToken();
    await db.batch([
      ['DELETE FROM sessions WHERE expires_at < ?', now()],
      ['INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', await sha256(token), userId, now() + WEEK],
      // Customers' numbers and notes are only kept for a while after the visit.
      ["UPDATE bookings SET phone = '', note = '' WHERE day < ? AND source <> 'block' AND (phone <> '' OR note <> '')", addDays(today(), -KEEP_CONTACTS)],
    ]);
    setCookie(c, COOKIE, token, { httpOnly: true, secure: true, sameSite: 'Strict', path: '/', maxAge: WEEK / 1000 });
  }
  const passColumns = async (p: string) => { const salt = id(); return [salt, await sha256(`${salt}:${p}`)] as const; };

  const signedIn: MiddlewareHandler<Env> = async (c, next) => {
    const user = await whoIs(c);
    if (!user) throw new Problem(401, 'Please log in.');
    c.set('user', user);
    await next();
  };
  const owner: MiddlewareHandler<Env> = async (c, next) => {
    if (c.get('user').role !== 'owner') throw new Problem(403, 'Only the owner can do that.');
    await next();
  };

  app.onError((e, c) => {
    if (e instanceof Problem) return c.json({ error: e.message }, e.status);
    console.error(e);
    return c.json({ error: 'Something went wrong. Nothing was saved.' }, 500);
  });
  app.notFound((c) => c.json({ error: 'Not found.' }, 404));
  app.use(async (c, next) => {
    const origin = c.req.header('origin');
    if (c.req.method !== 'GET' && origin && origin !== new URL(c.req.url).origin) throw new Problem(403, 'That request came from another site.');
    await next();
    c.header('Cache-Control', 'no-store');
  });

  /* ---------- Reading the shop ---------- */

  async function getShop(): Promise<ShopInfo | null> {
    const row = await db.first<Omit<ShopInfo, 'hours'> & { hours: string }>('SELECT name, address, hours, step, days_ahead AS daysAhead, notice, cutoff FROM shop');
    return row && { ...row, hours: JSON.parse(row.hours) };
  }
  const needShop = async () => { const s = await getShop(); if (!s) throw new Problem(404, 'This shop is not set up yet.'); return s; };
  const getServices = () => db.all<Service>('SELECT id, name, detail, minutes, price FROM services WHERE archived = 0 ORDER BY sort, name COLLATE NOCASE');
  async function getBarbers(withShare = false): Promise<Barber[]> {
    const [rows, skills] = await Promise.all([
      db.all<Omit<Barber, 'hours' | 'services'> & { hours: string }>(`SELECT id, name, about, hours${withShare ? ', share' : ''} FROM barbers WHERE archived = 0 ORDER BY sort, name COLLATE NOCASE`),
      db.all<{ barber: string; service: string }>('SELECT x.barber_id AS barber, x.service_id AS service FROM barber_services x JOIN services s ON s.id = x.service_id WHERE s.archived = 0'),
    ]);
    return rows.map((b) => ({ ...b, hours: JSON.parse(b.hours), services: skills.filter((s) => s.barber === b.id).map((s) => s.service) }));
  }
  const getService = async (v: unknown) => {
    const s = await db.first<Service>('SELECT id, name, detail, minutes, price FROM services WHERE id = ? AND archived = 0', text(v, 'The service', 60));
    if (!s) throw new Problem(404, 'That service is no longer offered.');
    return s;
  };

  /** Working hours and taken time for every barber, for a stretch of days. */
  async function schedule(from: string, to: string, except = '') {
    const [shop, barbers, offs, busy] = await Promise.all([
      needShop(), getBarbers(),
      db.all<DayOff>('SELECT id, barber_id AS barberId, day, note FROM days_off WHERE day BETWEEN ? AND ?', from, to),
      db.all<{ barber: string; day: string; start: number; end: number; status: Status }>(
        `SELECT barber_id AS barber, day, start_min AS start, end_min AS "end", status FROM bookings WHERE day BETWEEN ? AND ? AND status IN ('booked', 'in_chair', 'done') AND id <> ?`, from, to, except),
    ]);
    const shopOff = (d: string) => offs.find((o) => o.day === d && !o.barberId), barberOff = (b: string, d: string) => offs.find((o) => o.day === d && o.barberId === b);
    return {
      shop, barbers, shopOff, barberOff,
      shopHours: (d: string): Range | null => (shopOff(d) ? null : shop.hours[weekday(d)]!),
      barberHours: (b: Barber, d: string): Range | null => (barberOff(b.id, d) ? null : b.hours[weekday(d)]!),
      taken: (b: string, d: string): Range[] => busy.filter((x) => x.barber === b && x.day === d).map((x) => [x.start, x.end]),
      load: (b: string, d: string) => busy.filter((x) => x.barber === b && x.day === d).reduce((n, x) => n + x.end - x.start, 0),
      inChair: (b: string, d: string) => busy.find((x) => x.barber === b && x.day === d && x.status === 'in_chair'),
    };
  }
  type Schedule = Awaited<ReturnType<typeof schedule>>;
  const free = (s: Schedule, b: Barber, d: string, minutes: number, notice: number) => {
    const soonest = now() + notice * 60_000, d0 = dayOf(soonest);
    if (d < d0) return [];
    return openTimes({ shop: s.shopHours(d), barber: s.barberHours(b, d), taken: s.taken(b.id, d), minutes, step: s.shop.step, earliest: d === d0 ? minuteOf(soonest) : 0 });
  };
  const whoCanDo = (s: Schedule, serviceId: string, barber: string) => {
    const list = s.barbers.filter((b) => b.services.includes(serviceId) && (barber === 'any' || b.id === barber));
    if (!list.length && barber !== 'any') throw new Problem(404, 'That barber does not do this service.');
    return list;
  };

  /* ---------- Writing bookings ---------- */

  const BOOKING = `id, barber_id AS barberId, any_barber AS anyBarber, service_id AS serviceId, title, price, minutes, day, start_min AS start, end_min AS "end", customer, phone, note, style, source, status,
    started_at AS startedAt, finished_at AS finishedAt, total, tip, method`;
  const asBooking = (b: Omit<Booking, 'anyBarber'> & { anyBarber: number }): Booking => ({ ...b, anyBarber: !!b.anyBarber });
  type BookingRow = Parameters<typeof asBooking>[0];
  const getBooking = async (bookingId: string) => {
    const b = await db.first<BookingRow>(`SELECT ${BOOKING} FROM bookings WHERE id = ?`, bookingId);
    if (!b) throw new Problem(404, 'That booking was not found.');
    return asBooking(b);
  };
  const ticks = (start: number, end: number) => JSON.stringify(Array.from({ length: (end - start) / TICK }, (_, i) => start / TICK + i));
  // A start of -5 breaks a rule in the table, which stops the whole save when the barber or the shop is off that day.
  const START = 'CASE WHEN EXISTS (SELECT 1 FROM days_off WHERE day = ? AND (barber_id IS NULL OR barber_id = ?)) THEN -5 ELSE ? END';
  const clash = (e: unknown) => { const s = String(e); return s.includes('chair_time') ? 'taken' : s.includes('start_min') ? 'off' : s.includes('bookings_in_chair') || s.includes('bookings.barber_id') ? 'chair' : s.includes('link_hash') ? 'twin' : ''; };
  const TAKEN = 'That time was just taken. Please pick another one.';
  const explain = (e: unknown): never => {
    const why = clash(e);
    if (why === 'taken') throw new Problem(409, TAKEN);
    if (why === 'off') throw new Problem(409, 'There is a day off on that date. Please pick another day.');
    if (why === 'chair') throw new Problem(409, 'That barber still has someone in the chair. Finish that visit first.');
    throw e;
  };
  interface NewBooking { barberId: string; anyBarber: boolean; service: Service | null; title: string; minutes: number; day: string; start: number; customer: string; phone: string; note: string; style: number | null; source: Source; linkHash: string; by: string | null }
  async function save(b: NewBooking) {
    const bookingId = id(), end = b.start + b.minutes;
    await db.batch([
      [`INSERT INTO bookings (id, barber_id, any_barber, service_id, title, price, minutes, day, start_min, end_min, customer, phone, note, style, source, link_hash, created_at, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ${START}, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        bookingId, b.barberId, b.anyBarber ? 1 : 0, b.service?.id ?? null, b.title, b.service?.price ?? 0, b.minutes, b.day, b.day, b.barberId, b.start, end, b.customer, b.phone, b.note, b.style, b.source, b.linkHash, now(), b.by],
      ['INSERT INTO chair_time (barber_id, day, tick, booking_id) SELECT ?, ?, value, ? FROM json_each(?)', b.barberId, b.day, bookingId, ticks(b.start, end)],
    ]);
    return bookingId;
  }
  /** Changes a booking and the chair time it holds in one step, but only if it is still in one of the expected states. */
  async function change(b: Booking, from: Status[], to: { barberId?: string; day?: string; start?: number; end?: number; hold?: boolean }, set = '', ...values: Param[]) {
    const barberId = to.barberId ?? b.barberId, d = to.day ?? b.day, start = to.start ?? b.start, end = to.end ?? b.end;
    const still = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status IN (${from.map((s) => `'${s}'`).join()}))`;
    await db.batch([
      [`DELETE FROM chair_time WHERE booking_id = ? AND ${still}`, b.id, b.id],
      ...(to.hold === false ? [] : [[`INSERT INTO chair_time (barber_id, day, tick, booking_id) SELECT ?, ?, value, ? FROM json_each(?) WHERE ${still}`, barberId, d, b.id, ticks(start, end), b.id] as Stmt]),
      [`UPDATE bookings SET barber_id = ?, day = ?, start_min = ${barberId === b.barberId && d === b.day ? '?' : START}, end_min = ?${set && `, ${set}`} WHERE id = ? AND status IN (${from.map((s) => `'${s}'`).join()})`,
        barberId, d, ...(barberId === b.barberId && d === b.day ? [] : [d, barberId]), start, end, ...values, b.id],
    ]);
  }
  const style = (v: unknown) => (v === null || v === undefined ? null : whole(v, 'The haircut number', 1, STYLES.length));

  /* ---------- Logging in ---------- */

  app.get('/me', async (c) => {
    const shop = await getShop();
    return c.json({ shop, user: shop && await whoIs(c), now: now() });
  });
  app.post('/setup', async (c) => {
    const b = await read(c);
    if (!setupCode || b.code !== setupCode) throw new Problem(403, 'That setup code is not right.');
    if (await getShop()) throw new Problem(409, 'This shop is already set up.');
    const userId = id(), [salt, hash] = await passColumns(check.secret(b.proof, 'The password'));
    await db.batch([
      ['INSERT INTO shop (id, name, address, hours) VALUES (1, ?, ?, ?)', text(b.shopName, 'Shop name', 40), text(b.address, 'Address', 120, false), JSON.stringify(OPENING)],
      ["INSERT INTO users (id, name, username, role, salt, pass_hash) VALUES (?, ?, ?, 'owner', ?, ?)", userId, text(b.name, 'Your name', 40), check.username(b.username), salt, hash],
    ]);
    await startSession(c, userId);
    return c.json({ ok: true });
  });
  app.post('/login', async (c) => {
    const b = await read(c), sent = check.secret(b.proof, 'The password');
    const u = await db.first<{ id: string; salt: string; pass_hash: string; locked_until: number | null }>(
      'SELECT u.id, u.salt, u.pass_hash, t.locked_until FROM users u LEFT JOIN login_tries t ON t.user_id = u.id WHERE u.username = ? AND u.active = 1', check.username(b.username));
    if (u?.locked_until && u.locked_until > now()) throw new Problem(429, 'Too many wrong tries. Wait 5 minutes, then try again.');
    if (!u || await sha256(`${u.salt}:${sent}`) !== u.pass_hash) {
      if (u) await db.batch([[
        `INSERT INTO login_tries (user_id, count) VALUES (?, 1) ON CONFLICT (user_id) DO UPDATE SET
           locked_until = CASE WHEN count + 1 >= ${MAX_TRIES} THEN ? ELSE 0 END, count = CASE WHEN count + 1 >= ${MAX_TRIES} THEN 0 ELSE count + 1 END`, u.id, now() + LOCK]]);
      throw new Problem(401, 'Wrong username or password.');
    }
    await db.batch([['DELETE FROM login_tries WHERE user_id = ?', u.id]]);
    await startSession(c, u.id);
    return c.json({ ok: true });
  });
  app.post('/logout', async (c) => {
    const token = getCookie(c, COOKIE);
    if (token) await db.batch([['DELETE FROM sessions WHERE token_hash = ?', await sha256(token)]]);
    deleteCookie(c, COOKIE, { path: '/', secure: true });
    return c.json({ ok: true });
  });

  /* ---------- For customers ---------- */

  app.get('/menu', async (c) => c.json({ services: await getServices(), barbers: await getBarbers() } satisfies Menu));

  /** Is the shop open right now, and when is the next free chair? */
  app.get('/chairs', async (c) => {
    const d = today(), m = minuteOf(now()), [s, services] = await Promise.all([schedule(d, d), getServices()]), hours = s.shopHours(d);
    const main = services.find((x) => x.minutes >= 30) ?? services[0];
    const options = main ? s.barbers.filter((b) => b.services.includes(main.id)).map((b) => ({ barber: b.name, barberId: b.id, start: walkInStart(s, b, d, main.minutes) })).filter((o) => o.start !== null).sort((a, b) => a.start! - b.start!) : [];
    return c.json({ open: !!hours && m >= hours[0] && m < hours[1], hours, next: options[0] ?? null, byBarber: options });
  });
  const walkInStart = (s: Schedule, b: Barber, d: string, minutes: number) => {
    const m = minuteOf(now()), sitting = s.inChair(b.id, d);
    // A haircut that runs late still fills the chair, whatever the schedule says.
    return firstGap({ shop: s.shopHours(d), barber: s.barberHours(b, d), taken: s.taken(b.id, d), minutes, from: sitting && sitting.end <= m ? m + TICK : m });
  };

  app.get('/open', async (c) => {
    const service = await getService(c.req.query('service')), from = check.day(c.req.query('from')), count = whole(Number(c.req.query('days') ?? 14), 'The number of days', 1, 31);
    const s = await schedule(from, addDays(from, count - 1)), barbers = whoCanDo(s, service.id, c.req.query('barber') ?? 'any'), last = addDays(today(), s.shop.daysAhead);
    const days = Array.from({ length: count }, (_, i): OpenDay => {
      const d = addDays(from, i), times = d > last ? [] : [...new Set(barbers.flatMap((b) => free(s, b, d, service.minutes, s.shop.notice)))].sort((a, b) => a - b);
      return { day: d, times, closed: !s.shopHours(d) || barbers.every((b) => !s.barberHours(b, d)) };
    });
    return c.json(days);
  });

  app.post('/bookings', async (c) => {
    const b = await read(c), linkHash = await sha256(check.secret(b.link, 'The booking link'));
    const twin = await myBooking(linkHash);
    if (twin) return c.json(twin); // The same request sent twice, for example after a lost connection.

    const service = await getService(b.service), d = check.day(b.day), start = check.fives(b.start, 'The time', 0, 1435), barber = text(b.barber, 'The barber', 60);
    const customer = text(b.name, 'Your name', 40), phone = check.phone(b.phone), note = text(b.note, 'The note', 200, false), number = style(b.style);
    const who = visitor?.(c);
    if (who) {
      const key = await sha256(`good-side:${who}`), hour = Math.floor(now() / 3600_000);
      const tries = await db.first<{ count: number }>('SELECT count FROM online_tries WHERE who = ? AND hour = ?', key, hour);
      if (tries && tries.count >= MAX_PER_HOUR) throw new Problem(429, 'That is a lot of bookings. Please wait an hour or visit the shop.');
      await db.batch([['DELETE FROM online_tries WHERE hour < ?', hour], ['INSERT INTO online_tries (who, hour) VALUES (?, ?) ON CONFLICT (who, hour) DO UPDATE SET count = count + 1', key, hour]]);
    }
    const coming = await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM bookings WHERE phone = ? AND day >= ? AND status = 'booked'", phone, today());
    if (coming!.n >= MAX_PER_PHONE) throw new Problem(409, `This number already has ${MAX_PER_PHONE} bookings coming up.`);

    const s = await schedule(d, d);
    if (d > addDays(today(), s.shop.daysAhead)) throw new Problem(400, 'That day is not open for booking yet.');
    // "Anyone" goes to the barber with the lightest day.
    const candidates = whoCanDo(s, service.id, barber).filter((x) => free(s, x, d, service.minutes, s.shop.notice).includes(start)).sort((x, y) => s.load(x.id, d) - s.load(y.id, d));
    for (const x of candidates) {
      try {
        await save({ barberId: x.id, anyBarber: barber === 'any', service, title: service.name, minutes: service.minutes, day: d, start, customer, phone, note, style: number, source: 'online', linkHash, by: null });
        return c.json(await myBooking(linkHash));
      } catch (e) {
        if (clash(e) === 'twin') return c.json(await myBooking(linkHash));
        if (clash(e) !== 'taken') explain(e);
      }
    }
    throw new Problem(409, TAKEN);
  });

  async function myBooking(linkHash: string): Promise<(MyBooking & { id: string }) | null> {
    const row = await db.first<Omit<MyBooking, 'canChange'> & { id: string }>(
      `SELECT k.id, k.day, k.start_min AS start, k.end_min AS "end", k.status, k.title, k.price, k.service_id AS serviceId, k.barber_id AS barberId, b.name AS barber, k.customer, k.note, k.style FROM bookings k JOIN barbers b ON b.id = k.barber_id WHERE k.link_hash = ?`, linkHash);
    return row && { ...row, canChange: row.status === 'booked' && now() < at(row.day, row.start) - (await needShop()).cutoff * 60_000 };
  }
  // The link travels in a header, so it never ends up in an address or a server log.
  const byLink = async (c: Context, changing = false) => {
    const b = await myBooking(await sha256(check.secret(c.req.header('x-booking-link'), 'The booking link')));
    if (!b) throw new Problem(404, 'We could not find that booking. Check that the link is complete.');
    if (changing && !b.canChange) throw new Problem(409, b.status === 'booked' ? 'It is too close to your booking to change it online. Please tell the shop.' : 'This booking can no longer be changed.');
    return b;
  };
  app.get('/my-booking', async (c) => c.json(await byLink(c)));
  app.get('/my-booking/open', async (c) => {
    const mine = await byLink(c, true), from = check.day(c.req.query('from')), service = { minutes: mine.end - mine.start };
    const s = await schedule(from, addDays(from, 13), mine.id), b = s.barbers.find((x) => x.id === mine.barberId), last = addDays(today(), s.shop.daysAhead);
    return c.json(Array.from({ length: 14 }, (_, i): OpenDay => {
      const d = addDays(from, i);
      return { day: d, times: b && d <= last ? free(s, b, d, service.minutes, s.shop.notice).filter((t) => d !== mine.day || t !== mine.start) : [], closed: !b || !s.shopHours(d) || !s.barberHours(b, d) };
    }));
  });
  app.post('/my-booking/move', async (c) => {
    const mine = await byLink(c, true), b = await read(c), d = check.day(b.day), start = check.fives(b.start, 'The time', 0, 1435), minutes = mine.end - mine.start;
    const s = await schedule(d, d, mine.id), barber = s.barbers.find((x) => x.id === mine.barberId);
    if (d > addDays(today(), s.shop.daysAhead) || !barber || !free(s, barber, d, minutes, s.shop.notice).includes(start)) throw new Problem(409, TAKEN);
    await change(await getBooking(mine.id), ['booked'], { day: d, start, end: start + minutes }).catch(explain);
    return c.json(await byLink(c));
  });
  app.post('/my-booking/cancel', async (c) => {
    const mine = await byLink(c, true);
    await change(await getBooking(mine.id), ['booked'], { hold: false }, "status = 'cancelled'");
    return c.json(await byLink(c));
  });

  /* ---------- For the shop ---------- */

  app.use('/shop/*', signedIn);

  app.get('/shop/day', async (c) => {
    const d = check.day(c.req.query('day') ?? today()), user = c.get('user');
    const [s, bookings, mine] = await Promise.all([
      schedule(d, d),
      // Someone left in the chair from an earlier day still has to be finished, so today shows them too.
      db.all<BookingRow>(`SELECT ${BOOKING} FROM bookings WHERE day = ? OR (? = ? AND status = 'in_chair' AND day < ?) ORDER BY start_min, created_at`, d, d, today(), d),
      user.barberId ? db.first<{ cuts: number; earned: number }>("SELECT COUNT(*) AS cuts, COALESCE(SUM(total * share / 100 + tip), 0) AS earned FROM bookings WHERE barber_id = ? AND day = ? AND status = 'done'", user.barberId, d) : null,
    ]);
    const known = new Set(s.barbers.map((b) => b.id));
    const gone = bookings.filter((b) => !known.has(b.barberId)).length ? await db.all<{ id: string; name: string }>('SELECT id, name FROM barbers WHERE archived = 1') : [];
    const off = s.shopOff(d);
    return c.json({
      day: d, closed: off ? off.note || 'Closed' : s.shop.hours[weekday(d)] ? null : 'Closed on this day of the week',
      barbers: [
        ...s.barbers.map((b) => ({ id: b.id, name: b.name, hours: s.barberHours(b, d) as [number, number] | null, off: s.barberOff(b.id, d) ? s.barberOff(b.id, d)!.note || 'Day off' : b.hours[weekday(d)] ? null : 'Not working' })),
        ...gone.filter((g) => bookings.some((b) => b.barberId === g.id)).map((g) => ({ ...g, hours: null, off: 'No longer here' })),
      ],
      bookings: bookings.map(asBooking), mine,
    } satisfies DayView);
  });
  /** How soon each barber could take someone who just walked in. */
  app.get('/shop/walkin', async (c) => {
    const service = await getService(c.req.query('service')), d = today(), s = await schedule(d, d);
    return c.json(whoCanDo(s, service.id, 'any').map((b) => ({ barberId: b.id, name: b.name, start: walkInStart(s, b, d, service.minutes) })));
  });

  app.post('/shop/bookings', async (c) => {
    const b = await read(c), source = check.oneOf(b.source, ['walkin', 'phone', 'block'] as const, 'The kind of booking'), linkHash = await sha256(check.secret(b.link, 'The booking link'));
    const twin = await myBooking(linkHash);
    if (twin) return c.json(await getBooking(twin.id));
    const service = source === 'block' ? null : await getService(b.service), barberId = text(b.barber, 'The barber', 60);
    const d = source === 'walkin' ? today() : check.day(b.day), start = check.fives(b.start, 'The time', 0, 1435), minutes = service?.minutes ?? check.fives(b.minutes, 'The length', 5, 720);
    if (at(d, start) < now() - 15 * 60_000 && source !== 'block') throw new Problem(400, 'That time has already passed.');
    if (d < today()) throw new Problem(400, 'That day has already passed.');
    if (start + minutes > 1440) throw new Problem(400, 'That runs past midnight.');
    const s = await schedule(d, d);
    if (service) whoCanDo(s, service.id, barberId); else if (!s.barbers.some((x) => x.id === barberId)) throw new Problem(404, 'That barber was not found.');
    const bookingId = await save({
      barberId, anyBarber: b.anyBarber === true, service, title: service?.name ?? text(b.title ?? 'Blocked', 'The reason', 40), minutes, day: d, start,
      customer: service ? text(b.name, 'The name', 40, source === 'phone') || 'Walk-in' : '', phone: service && b.phone ? check.phone(b.phone) : '', note: text(b.note, 'The note', 200, false), style: style(b.style), source, linkHash, by: c.get('user').id,
    }).catch(explain);
    return c.json(await getBooking(bookingId));
  });

  const act = (path: string, run: (b: Booking, body: Body, user: User) => Promise<void>) => app.post(`/shop/bookings/:id/${path}`, async (c) => {
    const b = await getBooking(c.req.param('id')!);
    await run(b, await read(c), c.get('user')).catch(explain);
    return c.json(await getBooking(b.id));
  });
  type Body = Record<string, unknown>;
  const expect = (b: Booking, ...states: Status[]) => { if (!states.includes(b.status)) throw new Problem(409, 'This booking was just changed on another screen.'); };
  const person = (b: Booking) => { if (b.source === 'block') throw new Problem(400, 'That is blocked time, not a customer.'); };

  act('start', async (b) => {
    expect(b, 'booked'); person(b);
    if (b.day !== today()) throw new Problem(409, 'This booking is for another day.');
    const t = now(), m = Math.floor(minuteOf(t) / TICK) * TICK, end = m + b.minutes, sit = "status = 'in_chair', started_at = ?";
    // Early or late, the schedule moves to when the haircut really started, as long as that does not push into someone else's time.
    try {
      if (end <= 1440) return await change(b, ['booked'], { start: Math.min(m, m > b.start ? b.start : m), end: Math.max(end, m > b.start ? b.end : end) }, sit, t);
    } catch (e) { if (clash(e) !== 'taken') throw e; }
    await change(b, ['booked'], {}, sit, t);
  });
  act('done', async (b, body) => {
    expect(b, 'booked', 'in_chair'); person(b);
    if (b.day > today()) throw new Problem(409, 'This booking is for another day.');
    const total = whole(body.total, 'The amount'), tip = whole(body.tip ?? 0, 'The tip'), method = check.oneOf(body.method, METHODS, 'Payment');
    const m = Math.ceil(minuteOf(now()) / TICK) * TICK, end = b.day === today() && m > b.start && m < b.end ? m : b.end;
    // Finishing early opens the rest of the time for someone else.
    await change(b, ['booked', 'in_chair'], { end }, "status = 'done', finished_at = ?, total = ?, tip = ?, method = ?, share = (SELECT share FROM barbers WHERE id = barber_id)", now(), total, tip, method);
  });
  act('no-show', async (b) => {
    expect(b, 'booked'); person(b);
    if (at(b.day, b.start) > now()) throw new Problem(409, 'It is not time for this booking yet.');
    await change(b, ['booked'], { hold: false }, "status = 'no_show'");
  });
  act('cancel', async (b) => { expect(b, 'booked', 'in_chair'); await change(b, ['booked', 'in_chair'], { hold: false }, "status = 'cancelled', started_at = NULL"); });
  act('move', async (b, body) => {
    expect(b, 'booked');
    const barberId = text(body.barber, 'The barber', 60), d = check.day(body.day), start = check.fives(body.start, 'The time', 0, 1435);
    if (d < today()) throw new Problem(400, 'That day has already passed.');
    if (start + b.minutes > 1440) throw new Problem(400, 'That runs past midnight.');
    if (!(await getBarbers()).some((x) => x.id === barberId)) throw new Problem(404, 'That barber was not found.');
    await change(b, ['booked'], { barberId, day: d, start, end: start + b.minutes });
  });
  act('reopen', async (b, _, user) => {
    expect(b, 'done', 'no_show', 'cancelled');
    if (b.status === 'done' && user.role !== 'owner') throw new Problem(403, 'Only the owner can undo a payment.');
    await change(b, ['done', 'no_show', 'cancelled'], { end: b.start + b.minutes }, "status = 'booked', started_at = NULL, finished_at = NULL, total = NULL, tip = NULL, method = NULL, share = NULL");
  });
  /** Open times for a booking the shop makes or moves. No notice needed, and the shop can look past the online limit. */
  app.get('/shop/open', async (c) => {
    const d = check.day(c.req.query('day')), barberId = text(c.req.query('barber'), 'The barber', 60), minutes = check.fives(Number(c.req.query('minutes')), 'The length', 5, 720);
    const s = await schedule(d, d, c.req.query('except') ?? ''), b = s.barbers.find((x) => x.id === barberId);
    return c.json(b ? free(s, b, d, minutes, 0) : []);
  });

  /* ---------- Reports ---------- */

  app.get('/shop/reports', owner, async (c) => {
    const from = check.day(c.req.query('from'), 'The start date'), to = check.day(c.req.query('to'), 'The end date');
    const span = "k.day BETWEEN ? AND ? AND k.status = 'done'";
    const [days, barbers, hours, services, methods, sources, missed] = await Promise.all([
      db.all<Report['days'][number]>(`SELECT k.day, COUNT(*) AS cuts, SUM(k.total) AS total FROM bookings k WHERE ${span} GROUP BY k.day ORDER BY k.day`, from, to),
      db.all<Report['barbers'][number]>(`SELECT b.id, b.name, COUNT(*) AS cuts, SUM(k.total) AS total, SUM(k.total * k.share / 100) AS share, SUM(k.tip) AS tips FROM bookings k JOIN barbers b ON b.id = k.barber_id WHERE ${span} GROUP BY b.id ORDER BY total DESC`, from, to),
      db.all<Report['hours'][number]>(`SELECT CAST(strftime('%w', k.day) AS INTEGER) AS weekday, k.start_min / 60 AS hour, COUNT(*) AS cuts FROM bookings k WHERE ${span} GROUP BY 1, 2`, from, to),
      db.all<Report['services'][number]>(`SELECT k.title AS name, COUNT(*) AS cuts, SUM(k.total) AS total FROM bookings k WHERE ${span} GROUP BY k.title ORDER BY total DESC LIMIT 12`, from, to),
      db.all<Report['methods'][number]>(`SELECT k.method, COUNT(*) AS cuts, SUM(k.total) AS total FROM bookings k WHERE ${span} GROUP BY k.method ORDER BY total DESC`, from, to),
      db.all<Report['sources'][number]>(`SELECT k.source, COUNT(*) AS cuts FROM bookings k WHERE ${span} GROUP BY k.source ORDER BY cuts DESC`, from, to),
      db.first<{ noShows: number; cancelled: number }>("SELECT COALESCE(SUM(status = 'no_show'), 0) AS noShows, COALESCE(SUM(status = 'cancelled'), 0) AS cancelled FROM bookings WHERE day BETWEEN ? AND ? AND source <> 'block'", from, to),
    ]);
    return c.json({ from, to, days, barbers, hours, services, methods, sources, ...missed! } satisfies Report);
  });

  /* ---------- Setting up the shop ---------- */

  app.get('/shop/settings', owner, async (c) => {
    const [shop, services, barbers, daysOff, users] = await Promise.all([
      needShop(), getServices(), getBarbers(true),
      db.all<DayOff>('SELECT d.id, d.barber_id AS barberId, d.day, d.note FROM days_off d LEFT JOIN barbers b ON b.id = d.barber_id WHERE d.day >= ? AND (d.barber_id IS NULL OR b.archived = 0) ORDER BY d.day', today()),
      db.all<UserRow>(`SELECT ${USER} FROM users u ORDER BY u.role DESC, u.name COLLATE NOCASE`),
    ]);
    return c.json({ shop, services, barbers, daysOff, users: users.map(asUser) } satisfies Settings);
  });
  app.put('/shop/info', owner, async (c) => {
    const b = await read(c), step = whole(b.step, 'The time between slots', 10, 60);
    if (![10, 15, 20, 30, 60].includes(step)) throw new Problem(400, 'The time between slots is not valid.');
    await db.batch([['UPDATE shop SET name = ?, address = ?, hours = ?, step = ?, days_ahead = ?, notice = ?, cutoff = ? WHERE id = 1',
      text(b.name, 'Shop name', 40), text(b.address, 'Address', 120, false), JSON.stringify(check.hours(b.hours)), step, whole(b.daysAhead, 'Days ahead', 1, 90), whole(b.notice, 'Notice', 0, 1440), whole(b.cutoff, 'The last time to change', 0, 2880)]]);
    return c.json({ ok: true });
  });

  const serviceFields = (b: Body) => [text(b.name, 'The name', 40), text(b.detail, 'The description', 100, false), check.fives(b.minutes, 'The length', 5, 240), whole(b.price, 'The price')] as const;
  app.post('/shop/services', owner, async (c) => {
    const serviceId = id();
    await db.batch([
      ['INSERT INTO services (id, name, detail, minutes, price, sort) SELECT ?, ?, ?, ?, ?, COALESCE(MAX(sort), 0) + 1 FROM services', serviceId, ...serviceFields(await read(c))],
      // New services start out with every barber. Untick the ones who don't do it.
      ['INSERT INTO barber_services SELECT id, ? FROM barbers WHERE archived = 0', serviceId],
    ]);
    return c.json({ id: serviceId });
  });
  app.put('/shop/services/:id', owner, async (c) => { await db.batch([['UPDATE services SET name = ?, detail = ?, minutes = ?, price = ? WHERE id = ?', ...serviceFields(await read(c)), c.req.param('id')!]]); return c.json({ ok: true }); });
  app.delete('/shop/services/:id', owner, async (c) => { await db.batch([['UPDATE services SET archived = 1 WHERE id = ?', c.req.param('id')!]]); return c.json({ ok: true }); });

  async function saveBarber(barberId: string, b: Body, fresh: boolean) {
    const known = new Set((await getServices()).map((s) => s.id)), skills = Array.isArray(b.services) ? [...new Set(b.services as string[])] : [];
    if (skills.some((s) => !known.has(s))) throw new Problem(400, 'One of those services no longer exists.');
    const fields = [text(b.name, 'The name', 40), text(b.about, 'The description', 100, false), JSON.stringify(check.hours(b.hours)), whole(b.share, 'The share', 0, 100)] as const;
    await db.batch([
      fresh ? ['INSERT INTO barbers (id, name, about, hours, share, sort) SELECT ?, ?, ?, ?, ?, COALESCE(MAX(sort), 0) + 1 FROM barbers', barberId, ...fields] : ['UPDATE barbers SET name = ?, about = ?, hours = ?, share = ? WHERE id = ?', ...fields, barberId],
      ['DELETE FROM barber_services WHERE barber_id = ?', barberId],
      ...(skills.length ? [['INSERT INTO barber_services SELECT ?, value FROM json_each(?)', barberId, JSON.stringify(skills)] as Stmt] : []),
    ]);
  }
  const upcoming = async (barberId: string | null, from: string, to = '9999') => (await db.first<{ n: number }>(
    "SELECT COUNT(*) AS n FROM bookings WHERE day BETWEEN ? AND ? AND status IN ('booked', 'in_chair') AND source <> 'block' AND (? IS NULL OR barber_id = ?)", from, to, barberId, barberId))!.n;
  const some = (n: number) => `${n} ${n === 1 ? 'booking' : 'bookings'}`;
  app.post('/shop/barbers', owner, async (c) => { const barberId = id(); await saveBarber(barberId, await read(c), true); return c.json({ id: barberId }); });
  app.put('/shop/barbers/:id', owner, async (c) => { await saveBarber(c.req.param('id')!, await read(c), false); return c.json({ ok: true }); });
  app.delete('/shop/barbers/:id', owner, async (c) => {
    const barberId = c.req.param('id')!, n = await upcoming(barberId, today());
    if (n) throw new Problem(409, `This barber still has ${some(n)}. Move or cancel ${n === 1 ? 'it' : 'them'} first.`);
    await db.batch([
      ['UPDATE barbers SET archived = 1 WHERE id = ?', barberId],
      ['DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE barber_id = ?)', barberId],
      ["UPDATE users SET active = 0 WHERE barber_id = ? AND role = 'barber'", barberId],
    ]);
    return c.json({ ok: true });
  });

  app.post('/shop/days-off', owner, async (c) => {
    const b = await read(c), barberId = b.barberId === null ? null : text(b.barberId, 'The barber', 60), d = check.day(b.day), offId = id();
    if (d < today()) throw new Problem(400, 'That day has already passed.');
    await db.batch([[
      "INSERT INTO days_off (id, barber_id, day, note) SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM bookings WHERE day = ? AND status IN ('booked', 'in_chair') AND source <> 'block' AND (? IS NULL OR barber_id = ?))",
      offId, barberId, d, text(b.note, 'The note', 60, false), d, barberId, barberId]]);
    if (!await db.first('SELECT id FROM days_off WHERE id = ?', offId)) throw new Problem(409, `There ${await upcoming(barberId, d, d) === 1 ? 'is' : 'are'} ${some(await upcoming(barberId, d, d))} that day. Move or cancel first.`);
    return c.json({ id: offId });
  });
  app.delete('/shop/days-off/:id', owner, async (c) => { await db.batch([['DELETE FROM days_off WHERE id = ?', c.req.param('id')!]]); return c.json({ ok: true }); });

  const linked = async (role: string, v: unknown) => {
    if (v === null || v === undefined || v === '') { if (role === 'barber') throw new Problem(400, 'Choose which barber this login is for.'); return null; }
    if (!await db.first('SELECT id FROM barbers WHERE id = ? AND archived = 0', v as string)) throw new Problem(404, 'That barber was not found.');
    return v as string;
  };
  app.post('/shop/users', owner, async (c) => {
    const b = await read(c), name = check.username(b.username), role = check.oneOf(b.role, ROLES, 'Role'), [salt, hash] = await passColumns(check.secret(b.proof, 'The password')), userId = id();
    if (await db.first('SELECT id FROM users WHERE username = ?', name)) throw new Problem(409, 'That username is taken.');
    await db.batch([['INSERT INTO users (id, name, username, role, barber_id, salt, pass_hash) VALUES (?, ?, ?, ?, ?, ?, ?)', userId, text(b.name, 'Name', 40), name, role, await linked(role, b.barberId), salt, hash]]);
    return c.json({ id: userId });
  });
  app.put('/shop/users/:id', owner, async (c) => {
    const userId = c.req.param('id')!, b = await read(c), changes: Stmt[] = [];
    if (!await db.first('SELECT id FROM users WHERE id = ?', userId)) throw new Problem(404, 'That person was not found.');
    if (b.active !== undefined) {
      if (userId === c.get('user').id) throw new Problem(400, 'You cannot turn off your own login.');
      changes.push(['UPDATE users SET active = ? WHERE id = ?', b.active ? 1 : 0, userId]);
    }
    if (b.proof !== undefined) changes.push(['UPDATE users SET salt = ?, pass_hash = ? WHERE id = ?', ...await passColumns(check.secret(b.proof, 'The password')), userId]);
    // A new password or a turned-off login signs that person out everywhere.
    if (b.proof !== undefined || b.active === false) changes.push(['DELETE FROM sessions WHERE user_id = ?', userId]);
    if (changes.length) await db.batch(changes);
    return c.json({ ok: true });
  });

  return app;
}
