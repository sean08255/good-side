import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { randomToken } from '../../shared/password.ts';
import { STYLES, type Booking, type Menu, type Method, type User } from '../../shared/types.ts';
import { api, message } from '../api.ts';
import { METHOD, SOURCE, STATUS, centavos, dayWord, hm, lasts, minuteNow, money, phoneText, plain, today } from '../format.ts';
import { Head } from '../heads.tsx';
import { Choices, Dialog, Problem } from '../ui.tsx';

const values = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
/** Sends something once at a time and keeps the message when it fails. */
function useSend() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const send = async (run: () => Promise<void>) => { setBusy(true); setError(''); try { await run(); } catch (e) { setError(message(e)); setBusy(false); } };
  return { busy, error, setError, send };
}
const lower = (d: string) => dayWord(d).replace(/^T/, 't');

/* ---------- One visit ---------- */

export function Visit({ b, menu, user, barber, onClose, onDone }: { b: Booking; menu: Menu; user: User; barber: string; onClose: () => void; onDone: (words: string) => void }) {
  const [mode, setMode] = useState<'' | 'pay' | 'move' | 'cancel'>(b.status === 'in_chair' ? 'pay' : ''), { busy, error, send } = useSend();
  const act = (path: string, words: string, body: object = {}) => void send(async () => { await api('POST', `/shop/bookings/${b.id}/${path}`, body); onDone(words); });
  const block = b.source === 'block', isToday = b.day === today(), started = b.day < today() || (isToday && minuteNow() >= b.start), live = b.status === 'booked' || b.status === 'in_chair';
  const facts: [string, ReactNode][] = block ? [['When', `${dayWord(b.day)}, ${hm(b.start)} to ${hm(b.end)}`], ['Barber', barber]] : [
    ['Service', `${b.title}, ${money(b.price)}`], ['When', `${dayWord(b.day)}, ${hm(b.start)} to ${hm(b.end)}`], ['Barber', `${barber}${b.anyBarber ? ' (asked for anyone)' : ''}`],
    ['Mobile', b.phone && <a href={`tel:${b.phone}`}>{phoneText(b.phone)}</a>], ['Note', b.note], ['How', SOURCE[b.source]], ['Status', b.status === 'booked' && b.source === 'walkin' ? 'Waiting' : STATUS[b.status]],
    ['Paid', b.status === 'done' && `${money(b.total!)} by ${METHOD[b.method!]}${b.tip ? `, plus ${money(b.tip)} tip` : ''}`],
  ];
  return (
    <Dialog title={block ? b.title : b.customer} onClose={onClose}>
      <div className="body">
        <div className="facts"><dl>{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>{b.style && <figure><Head n={b.style} label /><figcaption>No. {b.style}<br />{STYLES[b.style - 1]}</figcaption></figure>}</div>
        {mode === 'pay' && <Pay b={b} busy={busy} onPay={(body) => act('done', `${b.customer} paid ${money(body.total)}.`, body)} />}
        {mode === 'move' && <Move b={b} menu={menu} busy={busy} onMove={(to) => act('move', `${b.customer || b.title} moved to ${lower(to.day)} at ${hm(to.start)}.`, to)} />}
        {mode === 'cancel' && <><p>{block ? 'Open this time for bookings again?' : `Cancel this booking? ${b.phone ? 'The customer is not told automatically, so please call or text them.' : ''}`}</p>
          <div className="row"><button type="button" className="main" disabled={busy} onClick={() => act('cancel', block ? 'The time is open again.' : `${b.customer}'s booking is cancelled.`)}>{block ? 'Open the time' : 'Cancel booking'}</button><button type="button" className="line" onClick={() => setMode('')}>Keep it</button></div></>}
        <Problem>{error}</Problem>
        {mode !== 'cancel' && <div className="row acts">
          {b.status === 'booked' && !block && isToday && !mode && <button type="button" className="main" disabled={busy} onClick={() => act('start', `${b.customer} is in the chair.`)}>Start</button>}
          {b.status === 'booked' && !block && b.day <= today() && !mode && <button type="button" className="line" onClick={() => setMode('pay')}>Finish and pay</button>}
          {b.status === 'booked' && !mode && <button type="button" className="line" onClick={() => setMode('move')}>Move</button>}
          {b.status === 'booked' && !block && started && !mode && <button type="button" className="line" disabled={busy} onClick={() => act('no-show', `${b.customer} is marked as a no-show.`)}>Didn't come</button>}
          {live && !mode && <button type="button" className="line" onClick={() => setMode('cancel')}>{block ? 'Remove' : 'Cancel booking'}</button>}
          {b.status === 'in_chair' && mode === 'pay' && <button type="button" className="link" onClick={() => setMode('cancel')}>Left without a haircut</button>}
          {(b.status === 'cancelled' || b.status === 'no_show') && b.day >= today() && <button type="button" className="line" disabled={busy} onClick={() => act('reopen', `${b.customer || b.title} is back on the schedule.`)}>Bring back</button>}
          {b.status === 'done' && user.role === 'owner' && <button type="button" className="line" disabled={busy} onClick={() => act('reopen', `The payment from ${b.customer} is undone.`)}>Undo payment</button>}
        </div>}
      </div>
    </Dialog>
  );
}
function Pay({ b, busy, onPay }: { b: Booking; busy: boolean; onPay: (body: { total: number; tip: number; method: Method }) => void }) {
  const [total, setTotal] = useState(plain(b.price)), [tip, setTip] = useState(''), [method, setMethod] = useState<Method>('cash'), t = centavos(total), extra = tip.trim() ? centavos(tip) : 0;
  return (
    <form className="pay" onSubmit={(e) => { e.preventDefault(); if (t !== null && extra !== null) onPay({ total: t, tip: extra, method }); }}>
      <label className="field">Price<input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} required /></label>
      <label className="field"><span>Tip <small>optional</small></span><input inputMode="decimal" value={tip} onChange={(e) => setTip(e.target.value)} /></label>
      <Choices label="Payment" value={method} onChange={setMethod} options={Object.entries(METHOD) as [Method, string][]} />
      <button className="main" disabled={busy || t === null || extra === null}>{t === null || extra === null ? 'Check the amount' : `Paid ${money(t + extra)}`}</button>
      {method !== 'cash' && <p className="soft">Check your {METHOD[method]} app for the payment first. It's only written down here.</p>}
    </form>
  );
}

/* ---------- Choosing a time by hand ---------- */

function Times({ barber, day, minutes, except = '', value, onPick }: { barber: string; day: string; minutes: number; except?: string; value: number | null; onPick: (t: number | null) => void }) {
  const [times, setTimes] = useState<number[] | null>(null), [error, setError] = useState('');
  useEffect(() => {
    let old = false;
    setTimes(null); onPick(null);
    api<number[]>('GET', `/shop/open?barber=${barber}&day=${day}&minutes=${minutes}&except=${except}`).then((t) => { if (!old) { setTimes(t); setError(''); } }, (e) => { if (!old) setError(message(e)); });
    return () => { old = true; };
  }, [barber, day, minutes, except]);
  if (error) return <Problem>{error}</Problem>;
  if (!times) return <p className="soft">Looking for open times…</p>;
  return times.length ? <div className="times" role="group" aria-label="Open times">{times.map((t) => <button key={t} type="button" aria-pressed={t === value} onClick={() => onPick(t)}>{hm(t)}</button>)}</div> : <p className="soft">No open times on this day.</p>;
}
const Barbers = ({ menu, value, onChange, service }: { menu: Menu; value: string; onChange: (id: string) => void; service?: string }) => (
  <label className="field">Barber<select value={value} onChange={(e) => onChange(e.target.value)}>{menu.barbers.filter((b) => !service || b.services.includes(service)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
);
const DayField = ({ value, onChange }: { value: string; onChange: (d: string) => void }) => <label className="field">Day<input type="date" min={today()} value={value} onChange={(e) => e.target.value && onChange(e.target.value)} /></label>;

function Move({ b, menu, busy, onMove }: { b: Booking; menu: Menu; busy: boolean; onMove: (to: { barber: string; day: string; start: number }) => void }) {
  const [barber, setBarber] = useState(menu.barbers.some((x) => x.id === b.barberId) ? b.barberId : menu.barbers[0]!.id), [day, setDay] = useState(b.day < today() ? today() : b.day), [start, setStart] = useState<number | null>(null);
  return <><div className="two"><Barbers menu={menu} value={barber} onChange={setBarber} service={b.serviceId ?? undefined} /><DayField value={day} onChange={setDay} /></div><Times barber={barber} day={day} minutes={b.minutes} except={b.id} value={start} onPick={setStart} />
    <button type="button" className="main" disabled={start === null || busy} onClick={() => onMove({ barber, day, start: start! })}>{start === null ? 'Pick a time' : `Move to ${hm(start)}`}</button></>;
}

/* ---------- Adding to the schedule ---------- */

export function AddWalkIn({ menu, onClose, onDone }: { menu: Menu; onClose: () => void; onDone: (words: string) => void }) {
  const [service, setService] = useState(menu.services[0]!.id), [chairs, setChairs] = useState<{ barberId: string; name: string; start: number | null }[] | null>(null), [pick, setPick] = useState(''), [again, setAgain] = useState(0);
  const link = useMemo(randomToken, []), { busy, error, setError, send } = useSend();
  useEffect(() => {
    let old = false;
    setChairs(null);
    api<NonNullable<typeof chairs>>('GET', `/shop/walkin?service=${service}`).then((c) => { if (old) return; const sorted = c.sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999)); setChairs(sorted); setPick(sorted[0]?.start !== null ? sorted[0]?.barberId ?? '' : ''); }, (e) => { if (!old) setError(message(e)); });
    return () => { old = true; };
  }, [service, again]);
  const chair = chairs?.find((c) => c.barberId === pick), wait = chair?.start != null ? chair.start - minuteNow() : 0, seat = wait <= 5;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    const f = values(e);
    void send(async () => {
      try {
        const b = await api<Booking>('POST', '/shop/bookings', { source: 'walkin', service, barber: pick, start: chair!.start, name: f.name, style: f.style ? Number(f.style) : null, link });
        if (seat) { await api('POST', `/shop/bookings/${b.id}/start`, {}); onDone(`${b.customer} is in ${chair!.name}'s chair.`); } else onDone(`${b.customer} is waiting for ${chair!.name}, at about ${hm(b.start)}.`);
      } catch (err) { setAgain((n) => n + 1); throw err; }
    });
  };
  return (
    <Dialog title="Add walk-in" onClose={onClose}><form className="body" onSubmit={submit}>
      <label className="field">Service<select value={service} onChange={(e) => setService(e.target.value)}>{menu.services.map((s) => <option key={s.id} value={s.id}>{s.name}, {lasts(s.minutes)}, {money(s.price)}</option>)}</select></label>
      <fieldset><legend className="small">Who's free first</legend>{!chairs ? <p className="soft">Checking the chairs…</p> : <div className="options one">{chairs.map((c) => (
        <label key={c.barberId} className={c.start === null ? 'no' : ''}><input type="radio" name="barber" checked={pick === c.barberId} disabled={c.start === null} onChange={() => setPick(c.barberId)} /><span><b>{c.name}</b><strong>{c.start === null ? 'No time left today' : c.start - minuteNow() <= 5 ? 'Free now' : `${hm(c.start)}, ${lasts(c.start - minuteNow())} wait`}</strong></span></label>
      ))}</div>}</fieldset>
      <div className="two"><label className="field"><span>Name <small>optional</small></span><input name="name" maxLength={40} autoComplete="off" /></label><StyleField /></div>
      <Problem>{error}</Problem>
      <button className="main" disabled={busy || !chair}>{!chair ? 'No chair free today' : seat ? 'Seat now' : `Add to ${chair.name}'s line`}</button>
    </form></Dialog>
  );
}
const StyleField = () => <label className="field"><span>Haircut <small>optional</small></span><select name="style" defaultValue=""><option value="">Not chosen</option>{STYLES.map((s, i) => <option key={s} value={i + 1}>{i + 1}. {s}</option>)}</select></label>;

export function AddBooking({ menu, day: first, barber: b0, onClose, onDone }: { menu: Menu; day: string; barber: string; onClose: () => void; onDone: (words: string, day: string) => void }) {
  const [service, setService] = useState(menu.services[0]!.id), able = menu.barbers.filter((b) => b.services.includes(service)), [picked, setBarber] = useState(b0), barber = able.some((b) => b.id === picked) ? picked : able[0]?.id ?? '';
  const [day, setDay] = useState(first < today() ? today() : first), [start, setStart] = useState<number | null>(null), link = useMemo(randomToken, []), { busy, error, send } = useSend(), s = menu.services.find((x) => x.id === service)!;
  const submit = (e: FormEvent<HTMLFormElement>) => { const f = values(e); void send(async () => { const b = await api<Booking>('POST', '/shop/bookings', { source: 'phone', service, barber, day, start, name: f.name, phone: f.phone, note: f.note, style: f.style ? Number(f.style) : null, link }); onDone(`${b.customer} is booked for ${lower(b.day)} at ${hm(b.start)}.`, b.day); }); };
  return (
    <Dialog title="Add booking" onClose={onClose} wide><form className="body" onSubmit={submit}>
      <div className="two"><label className="field">Service<select value={service} onChange={(e) => setService(e.target.value)}>{menu.services.map((x) => <option key={x.id} value={x.id}>{x.name}, {lasts(x.minutes)}</option>)}</select></label><Barbers menu={menu} value={barber} onChange={setBarber} service={service} /></div>
      <DayField value={day} onChange={setDay} />{barber ? <Times barber={barber} day={day} minutes={s.minutes} value={start} onPick={setStart} /> : <p className="soft">No barber does this service yet.</p>}
      <div className="two"><label className="field">Name<input name="name" maxLength={40} autoComplete="off" required /></label><label className="field"><span>Mobile number <small>optional</small></span><input name="phone" type="tel" maxLength={24} autoComplete="off" /></label><label className="field"><span>Note <small>optional</small></span><input name="note" maxLength={200} autoComplete="off" /></label><StyleField /></div>
      <Problem>{error}</Problem>
      <button className="main" disabled={busy || start === null}>{start === null ? 'Pick a time' : `Book ${hm(start)}`}</button>
    </form></Dialog>
  );
}
export function AddBlock({ menu, day: first, barber: b0, onClose, onDone }: { menu: Menu; day: string; barber: string; onClose: () => void; onDone: (words: string, day: string) => void }) {
  const [barber, setBarber] = useState(b0), [day, setDay] = useState(first < today() ? today() : first), [minutes, setMinutes] = useState(60), [start, setStart] = useState<number | null>(null), link = useMemo(randomToken, []), { busy, error, send } = useSend();
  const submit = (e: FormEvent<HTMLFormElement>) => { const f = values(e); void send(async () => { await api('POST', '/shop/bookings', { source: 'block', barber, day, start, minutes, title: f.title || 'Break', link }); onDone(`${hm(start!)} to ${hm(start! + minutes)} is blocked.`, day); }); };
  return (
    <Dialog title="Block time" onClose={onClose} wide><form className="body" onSubmit={submit}>
      <p className="soft">For lunch, errands or a break. Customers can't book this time. For a whole day, add a day off under Set up.</p>
      <div className="two"><Barbers menu={menu} value={barber} onChange={setBarber} /><DayField value={day} onChange={setDay} />
        <label className="field">How long<select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{[15, 30, 45, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{lasts(m)}</option>)}</select></label><label className="field"><span>Reason <small>optional</small></span><input name="title" maxLength={40} placeholder="Break" autoComplete="off" /></label></div>
      <Times barber={barber} day={day} minutes={minutes} value={start} onPick={setStart} />
      <Problem>{error}</Problem>
      <button className="main" disabled={busy || start === null}>{start === null ? 'Pick a start time' : `Block ${hm(start)} to ${hm(start + minutes)}`}</button>
    </form></Dialog>
  );
}
