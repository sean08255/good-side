import { useCallback, useState, type CSSProperties } from 'react';
import type { Booking, DayView, Menu, User } from '../../shared/types.ts';
import { ApiError, api, message } from '../api.ts';
import { dayLong, dayWord, hm, lasts, minuteNow, money, today } from '../format.ts';
import { Icon, Problem, Said, useFresh } from '../ui.tsx';
import { AddBlock, AddBooking, AddWalkIn, Visit } from './Visit.tsx';

const SCALE = 1.7; // Pixels per minute.
type Open = { kind: 'walkin' | 'phone' | 'block' } | { kind: 'visit'; id: string } | null;

export function Day({ menu, user, onSetup }: { menu: Menu; user: User; onSetup: () => void }) {
  const [day, setDay] = useState(today()), [view, setView] = useState<DayView | null>(null), [error, setError] = useState(''), [said, setSaid] = useState(''), [open, setOpen] = useState<Open>(null), [chosen, setChosen] = useState(user.barberId ?? '');
  const load = useCallback(() => api<DayView>('GET', `/shop/day?day=${day}`).then((v) => { setView(v); setError(''); }, (e) => { if (e instanceof ApiError && e.status === 401) location.reload(); else setError(message(e)); }), [day]);
  useFresh(() => void load(), 20, load);
  const done = (words: string) => { setOpen(null); setSaid((old) => (old === words ? `${words} ` : words)); void load(); };
  const act = async (b: Booking, path: string, words: string) => { try { await api('POST', `/shop/bookings/${b.id}/${path}`, {}); done(words); } catch (e) { setError(message(e)); void load(); } };

  if (!menu.barbers.length || !menu.services.length) return <div className="empty"><h1>Almost open</h1><p>{user.role === 'owner' ? 'Add your services and barbers, and customers can start booking.' : 'The owner still has to add services and barbers.'}</p>{user.role === 'owner' && <button type="button" className="main" onClick={onSetup}>Set up the shop</button>}</div>;
  const isToday = day === today(), now = minuteNow(), v = view?.day === day ? view : null, live = v?.bookings.filter((b) => b.status !== 'cancelled' && b.status !== 'no_show') ?? [], missed = v?.bookings.filter((b) => b.status === 'cancelled' || b.status === 'no_show') ?? [];
  const barbers = v?.barbers ?? [], onDay = live.filter((b) => b.day === day), spans = [...barbers.flatMap((b) => (b.hours ? [b.hours] : [])), ...onDay.map((b) => [b.start, b.end] as [number, number])];
  const from = Math.floor(Math.min(...spans.map((s) => s[0]), 1440) / 60) * 60, to = Math.ceil(Math.max(...spans.map((s) => s[1]), 0) / 60) * 60, y = (m: number) => (m - from) * SCALE;
  const focus = barbers.find((b) => b.id === chosen && b.hours)?.id ?? barbers.find((b) => b.hours)?.id ?? barbers[0]?.id, waiting = isToday ? live.filter((b) => b.source === 'walkin' && b.status === 'booked') : [];
  const people = onDay.filter((b) => b.source !== 'block').length, visit = open?.kind === 'visit' ? v?.bookings.find((b) => b.id === open.id) : undefined;
  return (
    <div className="day">
      <header className="day-top">
        <div className="day-name"><h1>{isToday ? 'Today' : dayWord(day)}</h1>
          <p className="soft">{v ? [isToday && dayLong(day), `${people} ${people === 1 ? 'customer' : 'customers'}`, waiting.length > 0 && `${waiting.length} waiting`, v.mine && `your ${v.mine.cuts === 1 ? 'haircut' : 'haircuts'}: ${v.mine.cuts}, ${money(v.mine.earned)} earned`].filter(Boolean).join(' · ') : 'Loading…'}</p></div>
        <div className="day-nav"><button type="button" className="round" aria-label="Day before" onClick={() => setDay(shift(day, -1))}><Icon name="back" /></button><input type="date" className="plain" aria-label="Day" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /><button type="button" className="round" aria-label="Day after" onClick={() => setDay(shift(day, 1))}><Icon name="next" /></button>{!isToday && <button type="button" className="line" onClick={() => setDay(today())}>Today</button>}</div>
        <div className="row"><button type="button" className="main" disabled={!!v?.closed && isToday} onClick={() => setOpen({ kind: 'walkin' })}>Add walk-in</button><button type="button" className="line" onClick={() => setOpen({ kind: 'phone' })}>Add booking</button><button type="button" className="line" onClick={() => setOpen({ kind: 'block' })}>Block time</button></div>
      </header>
      <Problem>{error}</Problem>
      <Said words={said} />
      {v?.closed && !onDay.length ? <div className="empty"><h2>{v.closed}</h2><p>Nobody can book this day.</p></div> : v && spans.length > 0 && (
        <div className="sheet" style={{ '--n': barbers.length, '--h': `${y(to)}px` } as CSSProperties}>
          <div className="chair-row">
          {barbers.map((b) => <Chair key={b.id} name={b.name} off={b.off} mine={live.filter((x) => x.barberId === b.id)} isToday={isToday} now={now} chosen={b.id === focus} onChoose={() => setChosen(b.id)}
            onStart={(x) => void act(x, 'start', `${x.customer} is in the chair.`)} onOpen={(x) => setOpen({ kind: 'visit', id: x.id })} />)}</div>
          <div className="lanes">
          <div className="gutter" aria-hidden="true">{Array.from({ length: (to - from) / 60 + 1 }, (_, i) => <span key={i} style={{ top: i * 60 * SCALE }}>{hm(from + i * 60).replace(':00', '')}</span>)}</div>
          {barbers.map((b) => (
            <section key={b.id} className={`lane${b.id === focus ? ' focus' : ''}`} aria-label={`${b.name}'s schedule`}>
              {b.hours ? <>{b.hours[0] > from && <i className="shut" style={{ top: 0, height: y(b.hours[0]) }} />}{b.hours[1] < to && <i className="shut" style={{ top: y(b.hours[1]), bottom: 0 }} />}</> : <i className="shut" style={{ top: 0, bottom: 0 }} />}
              {onDay.filter((x) => x.barberId === b.id).map((x) => {
                const tall = (x.end - x.start) * SCALE - 3, late = isToday && x.status === 'booked' && x.source !== 'block' && x.source !== 'walkin' && now > x.start + 5;
                return <button key={x.id} type="button" className={`slot ${x.status} ${x.source}${late ? ' late' : ''}${tall < 34 ? ' thin' : ''}`} style={{ top: y(x.start) + 1, height: tall }} onClick={() => setOpen({ kind: 'visit', id: x.id })}>
                  <b>{x.source === 'block' ? x.title : x.customer}{x.status === 'done' && <Icon name="check" />}</b><span>{hm(x.start)}{x.source !== 'block' && `, ${x.title}`}{x.style ? `, No. ${x.style}` : ''}</span></button>;
              })}
            </section>
          ))}
          {isToday && now >= from && now <= to && <div className="now-line" style={{ '--y': `${y(now)}px` } as CSSProperties}><span>{hm(now)}</span></div>}
          </div>
        </div>
      )}
      {v && spans.length > 0 && <ul className="key" aria-label="Colors"><li className="booked">Booked</li><li className="walkin">Walk-in</li><li className="in_chair">In the chair</li><li className="late">Late</li><li className="done">Done</li></ul>}
      {missed.length > 0 && <section className="missed"><h2>Not coming</h2><ul>{missed.map((b) => <li key={b.id}><button type="button" className="link" onClick={() => setOpen({ kind: 'visit', id: b.id })}>{b.source === 'block' ? b.title : b.customer}</button> {hm(b.start)}, {b.status === 'no_show' ? 'no-show' : 'cancelled'}</li>)}</ul></section>}

      {open?.kind === 'walkin' && <AddWalkIn menu={menu} onClose={() => setOpen(null)} onDone={(w) => { setDay(today()); done(w); }} />}
      {open?.kind === 'phone' && <AddBooking menu={menu} day={day} barber={focus ?? ''} onClose={() => setOpen(null)} onDone={(w, d) => { setDay(d); done(w); }} />}
      {open?.kind === 'block' && <AddBlock menu={menu} day={day} barber={focus ?? ''} onClose={() => setOpen(null)} onDone={(w, d) => { setDay(d); done(w); }} />}
      {visit && <Visit key={visit.id} b={visit} menu={menu} user={user} barber={barbers.find((x) => x.id === visit.barberId)?.name ?? ''} onClose={() => { setOpen(null); void load(); }} onDone={done} />}
    </div>
  );
}
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/** The top of each column says what is happening in that chair, with the one button that comes next. */
function Chair({ name, off, mine, isToday, now, chosen, onChoose, onStart, onOpen }: { name: string; off: string | null; mine: Booking[]; isToday: boolean; now: number; chosen: boolean; onChoose: () => void; onStart: (b: Booking) => void; onOpen: (b: Booking) => void }) {
  const people = mine.filter((b) => b.source !== 'block'), sitting = people.find((b) => b.status === 'in_chair'), next = people.filter((b) => b.status === 'booked')[0], busy = mine.filter((b) => b.status === 'booked' && b.end > now)[0];
  let line = off ?? `${people.length} booked`, detail = '', button = null;
  if (isToday && sitting) {
    const over = sitting.day === today() ? now - sitting.end : 0;
    line = `${sitting.customer} in the chair`; detail = sitting.day !== today() ? 'Not finished from an earlier day' : over > 0 ? `${lasts(over)} over` : `Until ${hm(sitting.end)}`;
    button = <button type="button" className="main" onClick={() => onOpen(sitting)}>Finish</button>;
  } else if (isToday && !off) {
    if (next && next.start <= now + 15) {
      const late = now - next.start;
      line = `${next.customer} is next`; detail = next.source === 'walkin' ? 'Waiting' : late > 5 ? `${lasts(late)} late` : `Booked for ${hm(next.start)}`;
      button = <button type="button" className="main" onClick={() => onStart(next)}>Start</button>;
    } else {
      line = busy ? (busy.start <= now ? busy.title : `Free until ${hm(busy.start)}`) : 'Free'; detail = next ? `Then ${next.customer}` : 'Nobody booked after this';
      if (next?.source === 'walkin') button = <button type="button" className="main" onClick={() => onStart(next)}>Start {next.customer}</button>;
    }
  }
  return <div className={`chair${chosen ? ' focus' : ''}${off ? ' off' : ''}`}><button type="button" className="chair-name" aria-pressed={chosen} onClick={onChoose}>{name}</button><p>{line}</p><p className="soft">{detail}</p>{button}</div>;
}
