// Runs a barbershop's first days through the real server code, on Node's SQLite and on Cloudflare's D1.
import type { D1Database } from '@cloudflare/workers-types';
import { readFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { createApp } from '../server/app.ts';
import { openSqlite } from '../server/db-node.ts';
import { fromD1, type Db, type Stmt } from '../server/db.ts';
import { at } from '../shared/times.ts';

const schema = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
const tables = schema.split(';').map((s) => s.trim()).filter(Boolean).map((s): Stmt => [s]);
const P1 = 'a'.repeat(64), P2 = 'b'.repeat(64), P3 = 'c'.repeat(64);
const link = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
let failed = 0, passed = 0;

async function run(engine: string, db: Db) {
  const is = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) === JSON.stringify(want)) passed++; else { failed++; console.log('FAIL', engine, name, 'got', JSON.stringify(got), 'want', JSON.stringify(want)); }
  };
  await db.batch(tables);
  const MON = '2026-12-28', TUE = '2026-12-29', WED = '2026-12-30';
  let clock = at(MON, 9 * 60), ip = '';
  const app = createApp({ db, setupCode: 'open-sesame', now: () => clock, visitor: () => ip });
  const person = () => {
    let cookie = '';
    return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await app.request(`http://shop.test/api${path}`, { method, headers: { cookie, 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]!;
      return { status: r.status, set, body: await r.json() as any };
    };
  };
  const ana = person(), ben = person(), guest = person();
  /** Every booking that holds a chair owns exactly its own minutes, and no others do. */
  const chairsMatch = async (name: string) => {
    const wrong = await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM bookings k WHERE (SELECT COUNT(*) FROM chair_time t WHERE t.booking_id = k.id AND t.barber_id = k.barber_id AND t.day = k.day AND t.tick * 5 >= k.start_min AND t.tick * 5 < k.end_min)
      <> CASE WHEN k.status IN ('booked', 'in_chair', 'done') THEN (k.end_min - k.start_min) / 5 ELSE 0 END OR (SELECT COUNT(*) FROM chair_time t WHERE t.booking_id = k.id) <> CASE WHEN k.status IN ('booked', 'in_chair', 'done') THEN (k.end_min - k.start_min) / 5 ELSE 0 END`);
    is(`${name}: chair time matches the bookings`, wrong!.n, 0);
  };

  /* Opening the shop */
  const setup = { code: 'open-sesame', shopName: 'Test Barbers', name: 'Ana', username: 'Ana', proof: P1 };
  is('a stranger cannot claim the shop', (await guest('POST', '/setup', { ...setup, code: 'guess' })).status, 403);
  const first = await ana('POST', '/setup', setup);
  is('the owner sets up the shop', [first.status, /HttpOnly/i.test(first.set!), /Secure/i.test(first.set!), /SameSite=Strict/i.test(first.set!)], [200, true, true, true]);
  is('setup works only once', (await guest('POST', '/setup', setup)).status, 409);
  is('shop pages need a login', await Promise.all(['/shop/day', '/shop/settings', `/shop/reports?from=${MON}&to=${MON}`, '/shop/walkin?service=x'].map(async (p) => (await guest('GET', p)).status)), [401, 401, 401, 401]);
  is('another website cannot send bookings', (await ana('POST', '/bookings', {}, { origin: 'https://evil.test' })).status, 403);
  const cut = (await ana('POST', '/shop/services', { name: 'Haircut', detail: '', minutes: 30, price: 25000 })).body.id, fade = (await ana('POST', '/shop/services', { name: 'Fade', detail: '', minutes: 45, price: 35000 })).body.id;
  is('odd lengths and prices are refused', await Promise.all([{ minutes: 32, price: 1 }, { minutes: 0, price: 1 }, { minutes: 30, price: -1 }, { minutes: 30, price: 1.5 }, { minutes: 300, price: 1 }].map(async (x) => (await ana('POST', '/shop/services', { name: 'X', ...x })).status)), [400, 400, 400, 400, 400]);
  const week = (open: number, close: number) => Array(7).fill([open, close]);
  const barber = (name: string, services: string[], hours = week(600, 1200)) => ana('POST', '/shop/barbers', { name, about: '', hours, share: 50, services }).then((r) => r.body.id as string);
  const jun = await barber('Jun', [cut, fade]), leo = await barber('Leo', [cut], week(600, 840));
  is('bad hours are refused', (await ana('POST', '/shop/barbers', { name: 'X', hours: week(700, 600), share: 50, services: [] })).status, 400);
  is('a barber gets a login', (await ana('POST', '/shop/users', { name: 'Jun', username: 'jun', role: 'barber', barberId: jun, proof: P2 })).status, 200);
  is('a barber login needs a barber', (await ana('POST', '/shop/users', { name: 'X', username: 'xxx', role: 'barber', proof: P2 })).status, 400);
  is('the barber logs in', (await ben('POST', '/login', { username: 'JUN', proof: P2 })).status, 200);
  is('a barber cannot open reports or settings', [(await ben('GET', `/shop/reports?from=${MON}&to=${MON}`)).status, (await ben('GET', '/shop/settings')).status, (await ben('POST', '/shop/services', { name: 'X', minutes: 30, price: 1 })).status], [403, 403, 403]);
  const menu = (await guest('GET', '/menu')).body;
  is('the menu is public but not the pay shares', [menu.services.length, menu.barbers.map((b: any) => b.share)], [2, [null, null].map(() => undefined)]);

  /* Booking online */
  const open = async (barberId: string, day = MON, service = cut) => (await guest('GET', `/open?service=${service}&barber=${barberId}&from=${day}&days=1`)).body[0].times as number[];
  is('open times start at opening', (await open(jun)).slice(0, 3), [600, 615, 630]);
  is('the last time still ends before closing', [(await open(jun)).at(-1), (await open(leo)).at(-1), (await open(jun, MON, fade)).at(-1)], [1170, 810, 1155]);
  const want = { service: cut, barber: jun, day: MON, start: 660, name: 'Paolo', phone: '+63 917 123 4567', note: '', style: 3 };
  const L1 = link(), one = await guest('POST', '/bookings', { ...want, link: L1 });
  is('a customer books', [one.status, one.body.barber, one.body.start, one.body.end, one.body.canChange], [200, 'Jun', 660, 690, true]);
  is('sending it twice makes one booking', [(await guest('POST', '/bookings', { ...want, link: L1 })).status, (await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM bookings'))!.n], [200, 1]);
  is('the time is gone for everyone else', (await open(jun)).filter((t) => t > 630 && t < 690), []);
  is('and cannot be forced', [(await guest('POST', '/bookings', { ...want, link: link(), phone: '09170000001' })).status, (await guest('POST', '/bookings', { ...want, start: 675, link: link(), phone: '09170000001' })).status], [409, 409]);
  is('bad bookings are refused', await Promise.all([{ name: '' }, { phone: '12' }, { phone: '0917123456' }, { day: '2026-02-30' }, { day: '2026-12-27' }, { start: 663 }, { start: 5 }, { start: 1190 }, { style: 99 }, { service: 'nope' }, { day: '2027-03-01' }, { link: 'short' }].map(async (x) => (await guest('POST', '/bookings', { ...want, start: 900, link: link(), phone: '09170000009', ...x })).status)), [400, 400, 400, 400, 409, 400, 409, 409, 400, 404, 400, 400]);
  is('a barber who does not do fades is not offered', (await guest('POST', '/bookings', { ...want, service: fade, barber: leo, start: 900, link: link() })).status, 404);

  // Ten people press the button for the same two chairs at the same moment.
  const rush = await Promise.all(Array.from({ length: 10 }, (_, i) => guest('POST', '/bookings', { ...want, barber: 'any', start: 720, link: link(), phone: `0918000000${i}` })));
  is('two chairs, ten people: two get in', rush.map((r) => r.status).sort().join(), '200,200,409,409,409,409,409,409,409,409');
  is('and they get different barbers', new Set(rush.filter((r) => r.status === 200).map((r) => r.body.barber)).size, 2);
  await chairsMatch('after the rush');
  is('anyone goes to the barber with the lighter day', (await guest('POST', '/bookings', { ...want, barber: 'any', start: 780, link: link(), phone: '09190000000' })).body.barber, 'Leo');
  for (const start of [900, 930]) await guest('POST', '/bookings', { ...want, start, link: link() });
  is('one number can hold three bookings', (await guest('POST', '/bookings', { ...want, start: 960, link: link(), phone: '0917-123-4567' })).status, 409);
  ip = '1.2.3.4';
  const many = []; for (let i = 0; i < 12; i++) many.push((await guest('POST', '/bookings', { ...want, day: WED, start: 600 + i * 30, link: link(), phone: `0920000000${i % 10}${i > 9 ? '' : ''}` })).status);
  is('one visitor cannot fill the week', [many.filter((s) => s === 200).length, many.slice(-2)], [10, [429, 429]]);
  ip = '';

  /* Changing it from the private link */
  const mine = (path = '', l = L1, body?: unknown) => guest(body ? 'POST' : 'GET', `/my-booking${path}`, body, { 'x-booking-link': l });
  is('the private link opens the booking', [(await mine()).body.customer, (await mine('', link())).status, (await guest('GET', '/my-booking')).status], ['Paolo', 404, 400]);
  is('it never shows the mobile number', JSON.stringify((await mine()).body).includes('0917'), false);
  is('move to a taken time is refused', (await mine('/move', L1, { day: MON, start: 720 })).status, 409);
  is('and the old time is kept', (await mine()).body.start, 660);
  const offered = (await mine(`/open?from=${MON}`)).body[0].times as number[];
  is('moving by 15 minutes over your own time works', [offered.includes(675), offered.includes(660), (await mine('/move', L1, { day: MON, start: 675 })).body.start], [true, false, 675]);
  is('the old time opens again', (await open(jun)).includes(645), true);
  await chairsMatch('after a move');
  clock = at(MON, 675 - 59);
  is('too late to change online', [(await mine()).body.canChange, (await mine('/cancel', L1, {})).status], [false, 409]);
  clock = at(MON, 9 * 60);

  /* Running the day */
  const day = async (d = MON) => (await ana('GET', `/shop/day?day=${d}`)).body, book = async (id: string) => (await day()).bookings.find((b: any) => b.id === id);
  const act = (who: typeof ana, id: string, path: string, body: unknown = {}) => who('POST', `/shop/bookings/${id}/${path}`, body);
  const paolo = (await day()).bookings.find((b: any) => b.start === 675).id as string;
  is('staff see the mobile number', (await book(paolo)).phone, '09171234567');
  clock = at(MON, 607);
  const soon = (await ben('GET', `/shop/walkin?service=${cut}`)).body as { barberId: string; start: number }[];
  is('a walk-in fits before the next booking', soon.map((s) => s.start), [610, 610]);
  const walk = (over: object = {}) => ben('POST', '/shop/bookings', { source: 'walkin', service: cut, barber: jun, start: 610, link: link(), ...over });
  const w1 = await walk({ name: 'Rico' });
  is('the barber adds a walk-in', [w1.status, w1.body.customer, w1.body.start], [200, 'Rico', 610]);
  is('the next walk-in waits', ((await ben('GET', `/shop/walkin?service=${cut}`)).body as typeof soon).map((s) => s.start), [640, 610]);
  is('two walk-ins cannot share a chair', (await walk()).status, 409);
  is('customers see that time as taken', (await open(jun)).includes(630), false);
  clock = at(MON, 612);
  is('the haircut starts', [(await act(ben, w1.body.id, 'start')).body.status, (await act(ben, w1.body.id, 'start')).status], ['in_chair', 409]);
  is('only one person per chair', (await act(ana, paolo, 'start')).status, 409);
  clock = at(MON, 628);
  const paid = await act(ben, w1.body.id, 'done', { total: 25000, tip: 5000, method: 'cash' });
  is('finishing early frees the rest', [paid.body.status, paid.body.end, paid.body.total, (await open(jun, MON)).includes(630)], ['done', 630, 25000, false]);
  is('free again for walk-ins at once', ((await ben('GET', `/shop/walkin?service=${cut}`)).body as typeof soon)[0]!.start, 630);
  is('bad payments are refused', await Promise.all([{ total: -1, method: 'cash' }, { total: 100, method: 'card' }, { total: 1.5, method: 'cash' }].map(async (x) => (await act(ben, paolo, 'done', x)).status)), [400, 400, 400]);
  clock = at(MON, 650);
  is('an early customer can sit down now', (await act(ben, paolo, 'start')).body.start, 650);
  clock = at(MON, 690);
  is('running late keeps the chair busy', ((await ben('GET', `/shop/walkin?service=${cut}`)).body as typeof soon)[0]!.start, 750);
  await act(ben, paolo, 'done', { total: 30000, tip: 0, method: 'gcash' });
  is('a barber cannot undo a payment', (await act(ben, paolo, 'reopen')).status, 403);
  is('the owner can', (await act(ana, paolo, 'reopen')).body.total, null);
  is('and it can be paid again', (await act(ben, paolo, 'done', { total: 30000, tip: 0, method: 'gcash' })).body.total, 30000);
  is('the barber sees their own pay', (await ben('GET', `/shop/day?day=${MON}`)).body.mine, { cuts: 2, earned: 32500 });
  const noon = (await day()).bookings.filter((b: any) => b.start === 720 && b.barberId === jun)[0];
  is('no-show only after the time has come', (await act(ben, noon.id, 'no-show')).status, 409);
  clock = at(MON, 735);
  is('no-show frees the chair', [(await act(ben, noon.id, 'no-show')).body.status, ((await ben('GET', `/shop/walkin?service=${cut}`)).body as typeof soon)[0]!.start], ['no_show', 735]);
  const w2 = await walk({ start: 735, name: 'Ed' });
  is('the late customer cannot come back to a filled chair', [w2.status, (await act(ben, noon.id, 'reopen')).status], [200, 409]);
  is('a late start stretches the visit', await (async () => { clock = at(MON, 748); const b = (await act(ben, w2.body.id, 'start')).body; return [b.start, b.end]; })(), [735, 775]);
  await chairsMatch('after a busy morning');
  is('time can be blocked', [(await ana('POST', '/shop/bookings', { source: 'block', barber: jun, day: TUE, start: 720, minutes: 60, title: 'Lunch', link: link() })).status, (await open(jun, TUE)).filter((t) => t > 690 && t < 780)], [200, []]);
  const three = (await day()).bookings.find((b: any) => b.start === 900);
  is('staff can move a booking to another barber and day', await (async () => { const b = (await act(ben, three.id, 'move', { barber: leo, day: TUE, start: 605 })).body; return [b.barberId === leo, b.day, b.start]; })(), [true, TUE, 605]);
  is('but not onto someone else', (await act(ben, three.id, 'move', { barber: jun, day: MON, start: 940 })).status, 409);

  /* Days off */
  is('no day off over bookings', (await ana('POST', '/shop/days-off', { barberId: leo, day: TUE, note: '' })).body.error, 'There is 1 booking that day. Move or cancel first.');
  const off = await ana('POST', '/shop/days-off', { barberId: jun, day: '2027-01-02', note: 'Family' });
  is('a day off closes that barber only', [off.status, await open(jun, '2027-01-02'), (await open(leo, '2027-01-02')).length > 0], [200, [], true]);
  is('staff cannot book over a day off', (await ana('POST', '/shop/bookings', { source: 'phone', service: cut, barber: jun, day: '2027-01-02', start: 700, name: 'X', link: link() })).status, 409);
  is('or move onto one', (await act(ana, (await day()).bookings.find((b: any) => b.start === 930).id, 'move', { barber: jun, day: '2027-01-02', start: 700 })).status, 409);
  await ana('POST', '/shop/days-off', { barberId: null, day: '2027-01-01', note: 'New Year' });
  is('the whole shop can close', [await open('any', '2027-01-01'), (await day('2027-01-01')).closed], [[], 'New Year']);
  await ana('DELETE', `/shop/days-off/${off.body.id}`);
  is('days off can be removed', (await open(jun, '2027-01-02')).length > 0, true);
  is('a barber with bookings cannot be removed', (await ana('DELETE', `/shop/barbers/${jun}`)).status, 409);

  /* Reports */
  const report = (await ana('GET', `/shop/reports?from=${MON}&to=${MON}`)).body;
  is('the report adds up', [report.days, report.barbers.map((b: any) => [b.name, b.cuts, b.total, b.share, b.tips]), report.noShows], [[{ day: MON, cuts: 2, total: 55000 }], [['Jun', 2, 55000, 27500, 5000]], 1]);
  is('it knows where customers come from', report.sources.map((s: any) => [s.source, s.cuts]).sort(), [['online', 1], ['walkin', 1]]);
  is('busy hours use the shop\'s time', report.hours.map((h: any) => [h.weekday, h.hour, h.cuts]), [[1, 10, 2]]);
  await ana('PUT', `/shop/barbers/${jun}`, { name: 'Jun', about: '', hours: week(600, 1200), share: 80, services: [cut, fade] });
  is('a new share does not rewrite old pay', (await ana('GET', `/shop/reports?from=${MON}&to=${MON}`)).body.barbers[0].share, 27500);

  /* Customers cancel, old numbers go, logins lock */
  const L2 = link(); await guest('POST', '/bookings', { ...want, day: TUE, start: 900, link: L2, phone: '09171112222', note: 'Short on top' });
  is('a customer cancels', [(await mine('/cancel', L2, {})).body.status, (await open(jun, TUE)).includes(900), (await mine('/cancel', L2, {})).status], ['cancelled', true, 409]);
  await chairsMatch('at the end');
  is('wrong password', (await guest('POST', '/login', { username: 'jun', proof: P3 })).status, 401);
  for (let i = 0; i < 7; i++) await guest('POST', '/login', { username: 'jun', proof: P3 });
  is('eight wrong tries lock the login', (await guest('POST', '/login', { username: 'jun', proof: P2 })).status, 429);
  is('the owner turns off a login', await (async () => { const u = (await ana('GET', '/shop/settings')).body.users.find((x: any) => x.username === 'jun'); await ana('PUT', `/shop/users/${u.id}`, { active: false }); return (await ben('GET', '/shop/day')).status; })(), 401);
  clock = at('2027-03-15', 600);
  await ana('POST', '/login', { username: 'ana', proof: P1 });
  is('old numbers and notes are deleted', (await db.first<{ n: number }>("SELECT COUNT(*) AS n FROM bookings WHERE phone <> '' OR (note <> '' AND source <> 'block')"))!.n, 0);
}

const proxy = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
await Promise.all([run('Node', openSqlite(':memory:')), run('D1', fromD1(proxy.env.DB))]);
await proxy.dispose();
console.log(`api: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
