export const ROLES = ['owner', 'barber'] as const;
export const METHODS = ['cash', 'gcash', 'maya'] as const;
/** The numbered haircuts on the wall poster. */
export const STYLES = ['Semi-kalbo', 'Crew cut', 'Side part', 'Pompadour', 'Slick back', 'French crop', 'Two-block', 'Curly top', 'Mullet'] as const;
export type Role = (typeof ROLES)[number];
export type Method = (typeof METHODS)[number];
export type Source = 'online' | 'phone' | 'walkin' | 'block';
export type Status = 'booked' | 'in_chair' | 'done' | 'cancelled' | 'no_show';
/** Seven days, Sunday first. Minutes after midnight, or null when closed. */
export type Hours = ([number, number] | null)[];

export interface ShopInfo { name: string; address: string; hours: Hours; step: number; daysAhead: number; notice: number; cutoff: number }
export interface User { id: string; name: string; username: string; role: Role; barberId: string | null; active: boolean }
export interface Service { id: string; name: string; detail: string; minutes: number; price: number }
export interface Barber { id: string; name: string; about: string; hours: Hours; services: string[]; share?: number }
export interface DayOff { id: string; barberId: string | null; day: string; note: string }
export interface Menu { services: Service[]; barbers: Barber[] }
export interface OpenDay { day: string; times: number[]; closed: boolean }

/** What the customer sees through their private link. */
export interface MyBooking {
  day: string; start: number; end: number; status: Status; title: string; price: number; serviceId: string; barberId: string; barber: string;
  customer: string; note: string; style: number | null; canChange: boolean;
}
export interface Booking {
  id: string; barberId: string; anyBarber: boolean; serviceId: string | null; title: string; price: number; minutes: number; day: string; start: number; end: number;
  customer: string; phone: string; note: string; style: number | null; source: Source; status: Status; startedAt: number | null; finishedAt: number | null;
  total: number | null; tip: number | null; method: Method | null;
}
export interface DayView {
  day: string; closed: string | null;
  barbers: { id: string; name: string; hours: [number, number] | null; off: string | null }[];
  bookings: Booking[];
  mine: { cuts: number; earned: number } | null;
}
export interface Report {
  from: string; to: string;
  days: { day: string; cuts: number; total: number }[];
  barbers: { id: string; name: string; cuts: number; total: number; share: number; tips: number }[];
  hours: { weekday: number; hour: number; cuts: number }[];
  services: { name: string; cuts: number; total: number }[];
  methods: { method: Method; cuts: number; total: number }[];
  sources: { source: Source; cuts: number }[];
  noShows: number; cancelled: number;
}
export interface Settings { shop: ShopInfo; services: Service[]; barbers: Barber[]; daysOff: DayOff[]; users: User[] }
