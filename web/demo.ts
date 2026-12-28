import initSqlJs from 'sql.js';
import wasm from 'sql.js/dist/sql-wasm-browser.wasm?url';
import schema from '../migrations/0001_init.sql?raw';
import { createApp } from '../server/app.ts';
import type { Db, Stmt } from '../server/db.ts';
import { addDays, at, dayOf, weekday } from '../shared/times.ts';
import type { Hours } from '../shared/types.ts';

let who = 'owner';
export const actAs = (role: 'owner' | 'barber') => { who = role; };

// The shop would be closed for half of the world, so the demo always opens at 1:20 in the afternoon, shop time.
const NOW = 13 * 60 + 20, TODAY = dayOf(Date.now()), ahead = at(TODAY, NOW) - Date.now();

// Everything below is made up.
const SERVICES: [id: string, name: string, detail: string, minutes: number, price: number, pull: number][] = [
  ['cut', 'Haircut', 'Scissors or clippers, washed and styled', 30, 250, 10], ['fade', 'Skin fade', 'Blended down to the skin', 45, 350, 7],
  ['both', 'Haircut and beard', 'The full tidy-up', 60, 400, 4], ['shave', 'Hot towel shave', 'Two towels and a straight razor', 30, 250, 2],
  ['beard', 'Beard trim', 'Shaped and lined up', 15, 150, 3], ['kids', "Kids' haircut", 'For ages 12 and under', 30, 200, 3], ['color', 'Hair color', 'One color, washed and dried', 60, 700, 1],
];
const BARBERS: [name: string, about: string, off: number, skills: string[]][] = [
  ['Nilo', 'Classic cuts and hot towel shaves', 1, ['cut', 'both', 'shave', 'beard', 'kids']], ['Jepoy', 'Skin fades and sharp lines', 2, ['cut', 'fade', 'both', 'beard']],
  ['Ria', 'Curly hair, longer cuts and color', 3, ['cut', 'fade', 'kids', 'color']], ['Andoy', 'Beards, and patient with kids', 4, ['cut', 'fade', 'both', 'beard', 'kids']],
];
const NAMES = 'Paolo,Marco,Rico,Dan,Miggy,Carlo,Jun,Aldrin,Kevin,Bong,Nathan,Ramon,Ian,Joel,Vince,Arvin,Luis,Noel,Jericho,Bryan,Sam,Kiko,Aaron,Mark,Dex,Anton,Benjie,Caloy,Dennis,Elmer,Francis,Gio,Harold,Ivan,Jayson,Karl,Leo,Manny,Nico,Oliver,Patrick,Quino,Raffy,Santi,Tim,Ulysses,Vic,Wendel,Xavier,Yuri,Zandro,Bea,Dante,Eli,Gelo,Hans,Jolo,Kenji,Macoy'.split(',');

async function start() {
  const SQL = await initSqlJs({ locateFile: () => wasm }), sqlite = new SQL.Database();
  sqlite.run('PRAGMA foreign_keys = ON');
  sqlite.run(schema);
  const run = ([sql, ...params]: Stmt) => {
    const s = sqlite.prepare(sql), rows: unknown[] = [];
    try { s.bind(params); while (s.step()) rows.push(s.getAsObject()); } finally { s.free(); }
    return rows;
  };
  const db: Db = {
    all: async <T>(...s: Stmt) => run(s) as T[],
    first: async <T>(...s: Stmt) => (run(s)[0] as T) ?? null,
    batch: async (stmts) => { sqlite.run('BEGIN'); try { stmts.forEach(run); sqlite.run('COMMIT'); } catch (e) { sqlite.run('ROLLBACK'); throw e; } },
  };
  await db.batch(sample(TODAY));
  return createApp({ db, demoUser: () => who, now: () => Date.now() + ahead });
}

/** Six weeks of believable visits and two weeks of bookings, the same every time the demo opens on a given day. */
export function sample(today: string): Stmt[] {
  let seed = 23;
  const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const every = (open: number, close: number, off?: number): Hours => Array.from({ length: 7 }, (_, d) => (d === off ? null : [open, close]));
  const working = BARBERS.map((_, i) => i).filter((i) => BARBERS[i]![2] !== weekday(today)), first = working[0]!;
  const out: Stmt[] = [
    ["INSERT INTO shop (id, name, address, hours) VALUES (1, 'Good Side', '12 Sample Street, beside the bakery', ?)", JSON.stringify(every(600, 1200))],
    ...SERVICES.map(([id, name, detail, minutes, price], i): Stmt => ['INSERT INTO services (id, name, detail, minutes, price, sort) VALUES (?, ?, ?, ?, ?, ?)', id, name, detail, minutes, price * 100, i]),
    ...BARBERS.flatMap(([name, about, off, skills], i): Stmt[] => [
      ['INSERT INTO barbers (id, name, about, hours, share, sort) VALUES (?, ?, ?, ?, ?, ?)', `b${i}`, name, about, JSON.stringify(every(600, 1200, off)), i ? 50 : 60, i],
      ['INSERT INTO barber_services SELECT ?, value FROM json_each(?)', `b${i}`, JSON.stringify(skills)],
    ]),
    ["INSERT INTO users (id, name, username, role, barber_id, salt, pass_hash) VALUES ('owner', 'Tess', 'tess', 'owner', NULL, '', '')"],
    ["INSERT INTO users (id, name, username, role, barber_id, salt, pass_hash) VALUES ('barber', ?, 'barber', 'barber', ?, '', '')", BARBERS[first]![0], `b${first}`],
  ];
  let n = 0;
  const visit = (b: number, day: string, start: number, s: (typeof SERVICES)[number], source: string, status: string, more: { customer?: string; note?: string; style?: number | null } = {}) => {
    const id = `v${++n}`, done = status === 'done', r = random(), sat = done || status === 'in_chair', began = at(day, start) + Math.round(random() * 4) * 60_000;
    out.push([`INSERT INTO bookings (id, barber_id, any_barber, service_id, title, price, minutes, day, start_min, end_min, customer, phone, note, style, source, status, link_hash, created_at, started_at, finished_at, total, tip, method, share)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, `b${b}`, random() < .3 ? 1 : 0, s[0], s[1], s[4] * 100, s[3], day, start, start + s[3], more.customer ?? NAMES[n * 7 % NAMES.length]!, source === 'walkin' ? '' : `0900000${String(1000 + n % 9000)}`, more.note ?? '',
      more.style === undefined ? (source === 'online' && random() < .4 && s[3] >= 30 && s[0] !== 'shave' ? 1 + Math.floor(random() * 9) : null) : more.style, source, status, id, at(day, start) - 86400_000,
      sat ? began : null, done ? began + s[3] * 60_000 : null, done ? s[4] * 100 : null, done ? (random() < .35 ? (1 + Math.floor(random() * 5)) * 2000 : 0) : null, done ? (r < .54 ? 'cash' : r < .89 ? 'gcash' : 'maya') : null, done ? (b ? 50 : 60) : null]);
  };
  const choose = (b: number, room: number) => {
    const list = SERVICES.filter((s) => BARBERS[b]![3].includes(s[0]) && s[3] <= room);
    let p = random() * list.reduce((t, s) => t + s[5], 0);
    return list.find((s) => (p -= s[5]) < 0) ?? list[0];
  };
  for (let ago = 42; ago >= -14; ago--) {
    const day = addDays(today, -ago), wd = weekday(day), weekend = wd === 0 || wd === 6;
    BARBERS.forEach(([, , off], b) => {
      if (off === wd) return;
      const place = working.indexOf(b);
      let t = 600;
      while (t < 1200) {
        const evening = t >= 1020 && t < 1170, busy = weekend ? .86 : evening ? .9 : t < 720 ? .42 : .6, chance = ago > 0 ? busy : ago === 0 ? (t < NOW ? .92 : busy * .62) : busy * Math.max(.12, .6 + ago * .04);
        if (ago === 0 && t === NOW - 20) {
          // Right now: one customer is late, one chair is free, and the others are busy with someone waiting.
          const s = SERVICES[place === 0 || !BARBERS[b]![3].includes('fade') ? 0 : 1]!;
          if (place === 1) visit(b, day, t, SERVICES[0]!, 'online', 'booked', { customer: 'Marvin', style: 6 });
          else if (place === 0 || place === 2) { visit(b, day, t, s, place ? 'online' : 'walkin', 'in_chair', { customer: place ? 'Enzo' : 'Lito' }); visit(b, day, t + s[3], SERVICES[0]!, 'walkin', 'booked', { customer: place ? 'Gab' : 'Tonton', style: null }); }
          t = place === 1 ? t + 75 : place === 3 ? NOW + 40 : t + s[3] + 30;
          continue;
        }
        const s = random() < chance ? choose(b, Math.min(1200 - t, ago === 0 && t < NOW - 20 ? NOW - 20 - t : 999)) : undefined;
        if (!s) { t += 15; continue; }
        const r = random(), source = ago < 0 || (ago === 0 && t >= NOW) ? (r < .8 ? 'online' : 'phone') : r < .5 ? 'online' : r < .62 ? 'phone' : 'walkin', q = random();
        visit(b, day, t, s, source, ago < 0 || (ago === 0 && t >= NOW) ? 'booked' : source !== 'walkin' && q < .05 ? 'no_show' : source !== 'walkin' && q < .09 ? 'cancelled' : 'done', ago <= 0 && random() < .12 ? { note: ['Short on the sides', 'Please keep the length on top', 'With my son'][Math.floor(random() * 3)]! } : {});
        t += s[3];
      }
    });
  }
  out.push([`INSERT INTO chair_time (barber_id, day, tick, booking_id) WITH RECURSIVE n (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 287)
    SELECT k.barber_id, k.day, n.i, k.id FROM bookings k JOIN n ON n.i * 5 >= k.start_min AND n.i * 5 < k.end_min WHERE k.status IN ('booked', 'in_chair', 'done')`]);
  return out;
}

export const demo = start();
