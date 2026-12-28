import { useCallback, useEffect, useState } from 'react';
import { at } from '../../shared/times.ts';
import type { MyBooking, OpenDay, ShopInfo } from '../../shared/types.ts';
import { DEMO, api, message } from '../api.ts';
import { dayWord, hm, lasts, money } from '../format.ts';
import { Dialog, PickTime, Problem } from '../ui.tsx';
import { Card, Top } from './Book.tsx';
import { savedLink } from './Home.tsx';

const HEADLINE = { booked: "You're booked", in_chair: 'Enjoy your haircut', done: 'Thanks for coming in', cancelled: 'This booking is cancelled', no_show: 'We missed you' };

/** What a customer sees through their private link. */
export function Mine({ link, shop, onBook, seeSchedule }: { link: string; shop: ShopInfo; onBook: () => void; seeSchedule: () => void }) {
  const [b, setB] = useState<MyBooking | null>(null), [error, setError] = useState(''), [open, setOpen] = useState<'' | 'move' | 'cancel'>(''), [when, setWhen] = useState<{ day: string; start: number } | null>(null), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false);
  useEffect(() => { api<MyBooking>('GET', '/my-booking', undefined, link).then(setB, (e) => setError(message(e))); }, [link]);
  const load = useCallback((from: string) => api<OpenDay[]>('GET', `/my-booking/open?from=${from}`, undefined, link), [link, open]);
  const act = async (path: string, body: object) => {
    setBusy(true); setError('');
    try { setB(await api<MyBooking>('POST', `/my-booking/${path}`, body, link)); setOpen(''); setWhen(null); if (path === 'cancel' && savedLink() === link) localStorage.removeItem('booking'); } catch (e) { setError(message(e)); }
    setBusy(false);
  };
  const copy = async () => { try { await navigator.clipboard.writeText(location.href); setCopied(true); } catch { setError('Copying did not work. You can copy the address at the top of your browser instead.'); } };
  if (!b) return <div className="flow-page"><Top shop={shop} /><main className="wide-in mine"><h1>{error ? 'Booking not found' : 'Your booking'}</h1>{error ? <><p>{error}</p><button type="button" className="main" onClick={onBook}>Book a chair</button></> : <p className="soft">One moment…</p>}</main></div>;
  return (
    <div className="flow-page">
      <Top shop={shop} />
      <main className="wide-in mine">
        <div className="mine-copy">
          <h1>{HEADLINE[b.status]}</h1>
          {b.status === 'booked' && <p className="lead">See you {dayWord(b.day).replace(/^T/, 't')} at {hm(b.start)}, {b.customer}. {b.barber} will be ready for you{shop.address && ` at ${shop.address}`}.</p>}
          {b.status === 'booked' && (DEMO
            ? <><button type="button" className="main" onClick={seeSchedule}>See it on the shop's schedule</button><p className="soft">In a real shop, customers keep this page's private link to change or cancel later.</p></>
            : <p>Keep this page's link. It's the only way to change your booking online, and the shop doesn't send reminders.</p>)}
          <div className="row">
            {b.status === 'booked' && !DEMO && <button type="button" className="main" onClick={() => void copy()}>{copied ? 'Link copied' : 'Copy the link'}</button>}
            {b.status === 'booked' && <button type="button" className="line" onClick={() => calendar(b, shop)}>Add to calendar</button>}
            {b.canChange && <><button type="button" className="line" onClick={() => { setError(''); setOpen('move'); }}>Change the time</button><button type="button" className="line" onClick={() => { setError(''); setOpen('cancel'); }}>Cancel booking</button></>}
            {(b.status === 'cancelled' || b.status === 'done' || b.status === 'no_show') && <button type="button" className="main" onClick={onBook}>Book again</button>}
          </div>
          {b.status === 'booked' && !b.canChange && <p className="soft">It's less than {lasts(shop.cutoff)} away, so please tell the shop directly if something changes.</p>}
          {!open && <Problem>{error}</Problem>}
        </div>
        <Card shop={shop} style={b.style} rows={[['Name', b.customer], ['Service', b.title], ['Barber', b.barber], ['Day', dayWord(b.day)], ['Time', hm(b.start)], ['Price', money(b.price)]]}>{b.status !== 'booked' && <p className={`stamp ${b.status}`}>{{ in_chair: 'In the chair', done: 'Done', cancelled: 'Cancelled', no_show: 'Missed' }[b.status]}</p>}</Card>
      </main>
      {open === 'move' && <Dialog wide title="Change the time" onClose={() => setOpen('')}><div className="body"><p className="soft">{b.title} with {b.barber}, {lasts(b.end - b.start)}. To change the barber or service, cancel this booking and make a new one.</p><PickTime load={load} value={when} onPick={setWhen} daysAhead={shop.daysAhead} off="Off" /><Problem>{error}</Problem>
        <button type="button" className="main" disabled={!when || busy} onClick={() => void act('move', when!)}>{when ? `Move to ${dayWord(when.day).replace(/^T/, 't')} at ${hm(when.start)}` : 'Pick a new time'}</button></div></Dialog>}
      {open === 'cancel' && <Dialog title="Cancel this booking?" onClose={() => setOpen('')}><div className="body"><p>Your time on {dayWord(b.day).replace(/^T/, 't')} at {hm(b.start)} will open up for someone else.</p><Problem>{error}</Problem>
        <div className="row"><button type="button" className="main red" disabled={busy} onClick={() => void act('cancel', {})}>Cancel booking</button><button type="button" className="line" onClick={() => setOpen('')}>Keep it</button></div></div></Dialog>}
    </div>
  );
}
function calendar(b: MyBooking, shop: ShopInfo) {
  const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, ''), safe = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, ' ');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Good Side//Booking//EN', 'BEGIN:VEVENT', `UID:${b.day}-${b.start}-${b.barberId}@good-side`, `DTSTAMP:${stamp(Date.now())}`, `DTSTART:${stamp(at(b.day, b.start))}`, `DTEND:${stamp(at(b.day, b.end))}`,
    `SUMMARY:${safe(`${b.title} at ${shop.name}`)}`, `LOCATION:${safe(shop.address)}`, `DESCRIPTION:${safe(`With ${b.barber}`)}`, 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${safe(b.title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  a.download = 'barber-appointment.ics'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
