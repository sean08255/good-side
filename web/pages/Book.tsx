import { useCallback, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { randomToken } from '../../shared/password.ts';
import { STYLES, type Menu, type OpenDay, type ShopInfo } from '../../shared/types.ts';
import { go } from '../App.tsx';
import { ApiError, DEMO, api, message } from '../api.ts';
import { dayWord, hm, lasts, money } from '../format.ts';
import { Head } from '../heads.tsx';
import { PickTime, Problem } from '../ui.tsx';

export interface Pick { service?: string; barber?: string; style?: number }

/** The appointment card. It fills in while the customer chooses, and it is what they get in the end. */
export function Card({ shop, rows, style, children }: { shop: ShopInfo; rows: [string, ReactNode][]; style: number | null; children?: ReactNode }) {
  return (
    <div className="card">
      <header><b>{shop.name}</b><span>Appointment</span></header>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={v ? '' : 'blank'}>{v || <span className="hidden">not chosen yet</span>}</dd></div>)}</dl>
      {style && <div className="card-style"><Head n={style} /><span>No. {style}<b>{STYLES[style - 1]}</b></span></div>}
      {children}
    </div>
  );
}

export function Book({ shop, menu, start }: { shop: ShopInfo; menu: Menu; start: Pick }) {
  const [serviceId, setServiceId] = useState(start.service ?? ''), [barberId, setBarberId] = useState(start.barber ?? 'any'), [style, setStyle] = useState<number | null>(start.style ?? null);
  const [when, setWhen] = useState<{ day: string; start: number } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [round, setRound] = useState(0);
  const link = useMemo(randomToken, []);
  const service = menu.services.find((s) => s.id === serviceId), barber = menu.barbers.find((b) => b.id === barberId);
  const services = barber ? menu.services.filter((s) => barber.services.includes(s.id)) : menu.services;
  const barbers = service ? menu.barbers.filter((b) => b.services.includes(service.id)) : menu.barbers;
  const load = useCallback((from: string) => api<OpenDay[]>('GET', `/open?service=${serviceId}&barber=${barberId}&from=${from}&days=14`), [serviceId, barberId, round]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!service) return setError('Pick a service first.');
    if (!when) return setError('Pick a day and time first.');
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      await api('POST', '/bookings', { service: serviceId, barber: barberId, ...when, style, name: f.name, phone: f.phone, note: f.note, link });
      if (!DEMO) try { localStorage.setItem('booking', link); } catch { /* The link still works without it. */ }
      go(`/booking/${link}`);
    } catch (err) {
      setError(message(err)); setBusy(false);
      if (err instanceof ApiError && err.status === 409) { setWhen(null); setRound(round + 1); }
    }
  }
  return (
    <div className="flow-page">
      <Top shop={shop} />
      <main className="wide-in booking">
        <h1>Book a chair</h1>
        <form onSubmit={(e) => void submit(e)}>
          <fieldset><legend>Service</legend>
            <div className="options">{services.map((s) => (
              <label key={s.id}><input type="radio" name="service" checked={s.id === serviceId} onChange={() => { setServiceId(s.id); setWhen(null); setError(''); }} /><span><b>{s.name}</b><strong>{money(s.price)}</strong><small>{s.detail && `${s.detail}. `}{lasts(s.minutes)}</small></span></label>
            ))}</div>
            {barber && services.length < menu.services.length && <p className="soft">These are the services {barber.name} does. <button type="button" className="link" onClick={() => setBarberId('any')}>Show all</button></p>}
          </fieldset>
          <fieldset><legend>Barber</legend>
            <div className="options">
              <label><input type="radio" name="barber" checked={barberId === 'any'} onChange={() => { setBarberId('any'); setWhen(null); }} /><span><b>Anyone free</b><small>The most times to choose from</small></span></label>
              {barbers.map((b) => <label key={b.id}><input type="radio" name="barber" checked={b.id === barberId} onChange={() => { setBarberId(b.id); setWhen(null); }} /><span><b>{b.name}</b><small>{b.about}</small></span></label>)}
            </div>
          </fieldset>
          <fieldset><legend>Day and time</legend>
            {service ? <PickTime key={`${serviceId}${barberId}`} load={load} value={when} onPick={(w) => { setWhen(w); setError(''); }} daysAhead={shop.daysAhead} off={barber ? 'Off' : 'Closed'} /> : <p className="soft">Pick a service to see the open times.</p>}
          </fieldset>
          <fieldset><legend>Haircut <small>if you have one in mind</small></legend>
            <div className="heads" role="group" aria-label="Haircut number">{STYLES.map((name, i) => <button key={name} type="button" aria-pressed={style === i + 1} onClick={() => setStyle(style === i + 1 ? null : i + 1)}><Head n={i + 1} /><span>{i + 1}. {name}</span></button>)}</div>
          </fieldset>
          <fieldset className="details"><legend>Your details</legend>
            <label className="field">Name<input name="name" maxLength={40} autoComplete="given-name" required /></label>
            <label className="field">Mobile number<input name="phone" type="tel" maxLength={24} autoComplete="tel" placeholder="0917 123 4567" required /></label>
            <label className="field full"><span>Anything your barber should know? <small>optional</small></span><input name="note" maxLength={200} /></label>
            <p className="soft full">{DEMO ? 'This is a demo, so any name and number will do. They stay in this browser tab.' : 'Only the shop sees your number, in case something changes. It is deleted 60 days after your visit.'}</p>
          </fieldset>
          <Problem>{error}</Problem>
          <button className="main big" disabled={busy}>{busy ? 'Booking…' : when ? `Book ${dayWord(when.day).replace(/^T/, 't')} at ${hm(when.start)}` : 'Book'}</button>
        </form>
        <aside><Card shop={shop} style={style} rows={[['Service', service?.name], ['Barber', barber?.name ?? 'Anyone free'], ['Day', when && dayWord(when.day)], ['Time', when && hm(when.start)], ['Price', service && money(service.price)]]} /></aside>
      </main>
    </div>
  );
}
export const Top = ({ shop }: { shop: ShopInfo }) => <header className="top-board"><a href="#/">{shop.name}<span className="hidden">, back to the front page</span></a></header>;
