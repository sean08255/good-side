// Philippine time has no daylight saving, so a fixed 8 hours is enough.
const OFFSET = 8 * 3600_000, DAY = 86400_000;
export const TICK = 5;

export const dayOf = (t: number) => new Date(t + OFFSET).toISOString().slice(0, 10);
export const minuteOf = (t: number) => Math.floor(((t + OFFSET) % DAY) / 60_000);
export const at = (day: string, minute: number) => Date.parse(`${day}T00:00:00Z`) - OFFSET + minute * 60_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const roundUp = (minute: number, to = TICK) => Math.ceil(minute / to) * to;

export type Range = readonly [start: number, end: number];
export const overlaps = (a: Range, b: Range) => a[0] < b[1] && b[0] < a[1];

/** Start times that fit the service inside the barber's day without touching anything already there. */
export function openTimes(o: { shop: Range | null; barber: Range | null; taken: Range[]; minutes: number; step: number; earliest: number }): number[] {
  if (!o.shop || !o.barber) return [];
  const open = Math.max(o.shop[0], o.barber[0]), close = Math.min(o.shop[1], o.barber[1]), out: number[] = [];
  // Times are counted from the shop's opening, so every barber offers the same tidy list.
  for (let t = o.shop[0]; t + o.minutes <= close; t += o.step) {
    if (t >= open && t >= o.earliest && !o.taken.some((r) => overlaps(r, [t, t + o.minutes]))) out.push(t);
  }
  return out;
}

/** The first moment from now on when a walk-in fits. Unlike a booking, it can start at any 5 minutes. */
export function firstGap(o: { shop: Range | null; barber: Range | null; taken: Range[]; minutes: number; from: number }): number | null {
  if (!o.shop || !o.barber) return null;
  const close = Math.min(o.shop[1], o.barber[1]);
  let t = roundUp(Math.max(o.shop[0], o.barber[0], o.from));
  for (const r of [...o.taken].sort((a, b) => a[0] - b[0])) if (overlaps(r, [t, t + o.minutes])) t = roundUp(r[1]);
  return t + o.minutes <= close ? t : null;
}
