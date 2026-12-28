import { useEffect, useState } from 'react';
import { weekday } from '../../shared/times.ts';
import { STYLES, type Menu, type ShopInfo } from '../../shared/types.ts';
import { DEMO, api } from '../api.ts';
import { WEEKDAYS, clock, hm, lasts, minuteNow, money, today } from '../format.ts';
import { Head } from '../heads.tsx';
import { useFresh } from '../ui.tsx';
import type { Pick } from './Book.tsx';

interface Chairs { open: boolean; hours: [number, number] | null; next: { barber: string; start: number } | null; byBarber: { barberId: string; start: number }[] }
export const savedLink = () => { try { return DEMO ? null : localStorage.getItem('booking'); } catch { return null; } };

export function Home({ shop, menu, onBook }: { shop: ShopInfo; menu: Menu; onBook: (p: Pick) => void }) {
  const [chairs, setChairs] = useState<Chairs | null>(null), [style, setStyle] = useState(4), [touched, setTouched] = useState(false), mine = savedLink();
  useFresh(() => { api<Chairs>('GET', '/chairs').then(setChairs, () => {}); }, 60);
  // The person in the window keeps getting a new haircut until a visitor picks one.
  useEffect(() => {
    if (touched || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setStyle((s) => s % STYLES.length + 1), 3200);
    return () => clearInterval(timer);
  }, [touched]);
  const soon = (start: number) => (start <= minuteNow() + 5 ? 'now' : `at ${hm(start)}`);
  const choose = (n: number) => { setStyle(n); setTouched(true); };
  const todayIndex = weekday(today());
  return (
    <div className="home">
      <header className="front">
        <div className="board">
          <nav aria-label="Main"><a href="#prices" onClick={jump}>Prices</a><a href="#haircuts" onClick={jump}>Haircuts</a><a href="#barbers" onClick={jump}>Barbers</a><a href="#visit" onClick={jump}>Visit</a></nav>
          <h1><span>{shop.name}</span>{' '}{!/barber/i.test(shop.name) && <small>Barbershop</small>}</h1>
        </div>
        <div className="awning" aria-hidden="true" />
        <div className="wall wide-in">
          <div className="door">
            {chairs && <p className={`hang ${chairs.open ? 'is-open' : ''}`}><span>{chairs.open ? "Come in, we're" : "Sorry, we're"}</span><b>{chairs.open ? 'Open' : 'Closed'}</b></p>}
            <p className="lead">{!chairs ? 'Book a chair, or just walk in.' : chairs.open && chairs.next ? <>A chair is free <b>{soon(chairs.next.start)}</b> with {chairs.next.barber}. Walk in, or book a time that suits you.</>
              : chairs.open ? 'Today is full for walk-ins. Book a time for another day.' : chairs.hours && minuteNow() < chairs.hours[0] ? <>We open at <b>{hm(chairs.hours[0])}</b> today. You can already book your chair.</> : 'You can still book a chair for another day.'}</p>
            <div className="row"><button type="button" className="main big" onClick={() => onBook({})}>Book a chair</button>{mine && <a className="line" href={`#/booking/${mine}`}>Your booking</a>}</div>
          </div>
          <div className="window-row"><Window n={style} /><span className="pole" aria-hidden="true"><i /></span></div>
        </div>
      </header>

      <main>
        <section className="prices wide-in" id="prices">
          <div className="sign"><h2>Prices</h2>
            <ul>{menu.services.map((s) => (
              <li key={s.id}><button type="button" onClick={() => onBook({ service: s.id })}><b>{s.name}</b><i aria-hidden="true" /><strong>{money(s.price)}</strong><span>{s.detail && `${s.detail}. `}{lasts(s.minutes)}</span></button></li>
            ))}</ul></div>
        </section>

        <section className="poster wide-in" id="haircuts">
          <div className="poster-copy"><h2>Point at one</h2><p>Pick a number and your barber sees it before you sit down. It's a starting point, so you can still talk it over.</p>
            <button type="button" className="main" onClick={() => onBook({ style })}>Book with No. {style}</button></div>
          <ol>{STYLES.map((name, i) => (
            <li key={name}><button type="button" aria-pressed={touched && style === i + 1} onClick={() => choose(i + 1)}><Head n={i + 1} /><span><b>{i + 1}</b>{name}</span></button></li>
          ))}</ol>
        </section>

        <section className="chairs wide-in" id="barbers"><h2>Our barbers</h2>
          <ul>{menu.barbers.map((b, i) => {
            const free = chairs?.byBarber.find((x) => x.barberId === b.id), working = b.hours[todayIndex];
            return <li key={b.id}><small>Chair {i + 1}</small><h3>{b.name}</h3><p>{b.about}</p><p className="when">{!chairs ? '' : free ? (free.start <= minuteNow() + 5 ? 'Free now' : `Free at ${hm(free.start)}`) : working ? 'Full today' : 'Off today'}</p>
              <button type="button" className="line" onClick={() => onBook({ barber: b.id })}>Book {b.name}</button></li>;
          })}</ul>
        </section>
      </main>

      <footer className="visit" id="visit"><div className="wide-in">
        <div><h2>Visit</h2>{shop.address && <p>{shop.address}</p>}<p>Walk-ins are welcome whenever a chair is free.</p><a className="staff-link" href="#/shop">Staff login</a></div>
        <table><caption className="hidden">Opening hours</caption><tbody>{[1, 2, 3, 4, 5, 6, 0].map((d) => <tr key={d} className={d === todayIndex ? 'today' : ''}><th scope="row">{WEEKDAYS[d]}</th><td>{shop.hours[d] ? `${hm(shop.hours[d]![0])} to ${hm(shop.hours[d]![1])}` : 'Closed'}</td></tr>)}</tbody></table>
      </div></footer>
    </div>
  );
}
// The page address holds the route, so section links scroll by hand.
function jump(e: React.MouseEvent<HTMLAnchorElement>) {
  e.preventDefault();
  document.querySelector(e.currentTarget.getAttribute('href')!)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/* The shop window. The clock on the wall shows the shop's real time. */
function Window({ n }: { n: number }) {
  const minute = minuteNow(), hand = (deg: number, len: number, w: number) => <line x1="0" y1="0" x2={Math.sin(deg * Math.PI / 180) * len} y2={-Math.cos(deg * Math.PI / 180) * len} stroke="#13203D" strokeWidth={w} strokeLinecap="round" />;
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(clock()), 20_000); return () => clearInterval(t); }, []);
  const rows = [400, 416, 438, 468, 510], x = (i: number, y: number) => 300 + (i - 6) * (34 + (y - 400) * .52);
  return (
    <figure className="window">
      <svg viewBox="0 0 600 500" role="img" aria-label={`A customer in the barber chair with haircut number ${n}, ${STYLES[n - 1]}`}>
        <rect width="600" height="500" fill="#C6D2E3" /><rect y="300" width="600" height="104" fill="#A9BAD2" /><path d="M0 300H600" stroke="#13203D" strokeWidth="5" />
        {rows.slice(0, -1).map((y, r) => Array.from({ length: 12 }, (_, i) => <path key={`${r}-${i}`} fill={(r + i) % 2 ? '#13203D' : '#F6ECD6'} d={`M${x(i, y)} ${y}L${x(i + 1, y)} ${y}L${x(i + 1, rows[r + 1]!)} ${rows[r + 1]}L${x(i, rows[r + 1]!)} ${rows[r + 1]}Z`} />))}
        <path d="M0 400H600" stroke="#13203D" strokeWidth="5" />
        {/* Shelf and bottles */}
        <g><rect x="26" y="196" width="128" height="10" fill="#13203D" /><rect x="40" y="146" width="20" height="50" rx="4" fill="#B3202C" /><rect x="45" y="132" width="10" height="16" fill="#FFFDF6" /><rect x="68" y="158" width="24" height="38" rx="4" fill="#FFFDF6" /><path d="M68 172H92V182H68Z" fill="#B3202C" /><rect x="100" y="138" width="16" height="58" rx="4" fill="#3B5C8F" /><rect x="104" y="126" width="8" height="14" fill="#13203D" /><path d="M126 196V166C126 160 140 160 140 166V196Z" fill="#F6ECD6" /><path d="M129 162 125 140M133 160V136M137 162 142 142" stroke="#13203D" strokeWidth="3" strokeLinecap="round" /></g>
        {/* Clock */}
        <g transform="translate(508 92)"><circle r="42" fill="#13203D" /><circle r="35" fill="#FFFDF6" />{Array.from({ length: 12 }, (_, i) => <path key={i} d="M0-31V-26" stroke="#13203D" strokeWidth={i % 3 ? 2 : 4} transform={`rotate(${i * 30})`} />)}{hand(minute / 2, 17, 5)}{hand(minute * 6, 25, 3.500)}<circle r="3.500" fill="#B3202C" /></g>
        <g><rect x="456" y="168" width="104" height="104" fill="#FFFDF6" stroke="#13203D" strokeWidth="5" /><text x="508" y="252" textAnchor="middle" fontFamily="Alfa Slab One" fontSize="74" fill="#B3202C">{n}</text></g>
        {/* The chair */}
        <ellipse cx="300" cy="474" rx="92" ry="16" fill="#13203D" /><rect x="284" y="400" width="32" height="72" fill="#7187A8" /><rect x="292" y="400" width="7" height="72" fill="#DDE5F0" />
        <rect x="192" y="152" width="216" height="222" rx="26" fill="#B3202C" /><path d="M212 196V340M388 196V340" stroke="#7E1420" strokeWidth="4" strokeLinecap="round" /><rect x="246" y="76" width="108" height="76" rx="18" fill="#B3202C" /><path d="M276 150V170M324 150V170" stroke="#7187A8" strokeWidth="9" />
        <path d="M192 344H408L396 414H204Z" fill="#8E1823" />
        <path d="M262 402 256 452H292L294 402ZM338 402 344 452H308L306 402Z" fill="#26375F" /><path d="M250 452H293V466H240C240 456 244 452 250 452ZM350 452H307V466H360C360 456 356 452 350 452Z" fill="#1C1A22" />
        {/* The cape */}
        <path d="M206 262C178 300 170 350 176 396C190 408 204 396 218 404C232 412 246 398 260 406C274 414 286 400 300 408C314 400 326 414 340 406C354 398 368 412 382 404C396 396 410 408 424 396C430 350 422 300 394 262Z" fill="#FFFDF6" />
        <path d="M232 252C222 300 214 350 214 402M266 250C262 300 258 350 258 405M300 256V407M334 250C338 300 342 350 342 405M368 252C378 300 386 350 386 402" fill="none" stroke="#B3202C" strokeWidth="5" />
        <rect x="160" y="300" width="30" height="16" rx="8" fill="#13203D" /><rect x="410" y="300" width="30" height="16" rx="8" fill="#13203D" /><path d="M174 312V372M426 312V372" stroke="#7187A8" strokeWidth="9" strokeLinecap="round" />
        <svg key={n} className="sitter" x="188" y="2" width="224" height="280"><Head n={n} /></svg>
        <path d="M-20 420 250-40H330L60 520Z" fill="#fff" opacity=".13" /><path d="M360 520 620 40V130L410 520Z" fill="#fff" opacity=".1" />
      </svg>
      <figcaption aria-hidden="true">No. {n} <b>{STYLES[n - 1]}</b></figcaption>
    </figure>
  );
}
