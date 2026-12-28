import { addDays, dayOf, minuteOf } from '../shared/times.ts';
import type { Method, Source, Status } from '../shared/types.ts';

// The shop's clock, not the phone's. It is set from the server when the page opens.
let ahead = 0;
export const setClock = (serverNow: number) => { ahead = serverNow - Date.now(); };
export const clock = () => Date.now() + ahead;
export const today = (plus = 0) => addDays(dayOf(clock()), plus);
export const minuteNow = () => minuteOf(clock());

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
/** Centavos to "₱350" or "₱350.50". */
export const money = (centavos: number) => peso.format(centavos / 100).replace(/\.00$/, '');
/** What someone typed, in centavos. Null when it is not an amount. */
export const centavos = (typed: string) => { const s = typed.replace(/[₱,\s]/g, ''); return /^\d+(\.\d{0,2})?$/.test(s) ? Math.round(Number(s) * 100) : null; };
export const plain = (centavos: number) => String(centavos / 100);

/** 825 to "1:45 PM". */
export const hm = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m % 1440 < 720 ? 'AM' : 'PM'}`;
export const lasts = (m: number) => (m < 60 ? `${m}\u00a0min` : m % 60 ? `${Math.floor(m / 60)}\u00a0hr ${m % 60}\u00a0min` : `${m / 60}\u00a0hr`);
const show = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-PH', { ...o, timeZone: 'UTC' });
export const dayShort = (d: string) => show(d, { weekday: 'short', month: 'short', day: 'numeric' });
export const dayLong = (d: string) => show(d, { weekday: 'long', month: 'long', day: 'numeric' });
export const dayPart = (d: string, o: Intl.DateTimeFormatOptions) => show(d, o);
export const dayWord = (d: string) => (d === today() ? 'Today' : d === today(1) ? 'Tomorrow' : dayLong(d));
export const phoneText = (p: string) => (/^09\d{9}$/.test(p) ? `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : p);
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const METHOD: Record<Method, string> = { cash: 'Cash', gcash: 'GCash', maya: 'Maya' };
export const SOURCE: Record<Source, string> = { online: 'Booked online', phone: 'Booked by the shop', walkin: 'Walk-in', block: 'Blocked time' };
export const STATUS: Record<Status, string> = { booked: 'Booked', in_chair: 'In the chair', done: 'Done', cancelled: 'Cancelled', no_show: 'No-show' };
