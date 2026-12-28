import type { Context } from 'hono';
import type { Hours } from '../shared/types.ts';

export class Problem extends Error {
  status: 400 | 401 | 403 | 404 | 409 | 429;
  constructor(status: Problem['status'], message: string) { super(message); this.status = status; }
}
export type Body = Record<string, unknown>;

/* Everything the browser sends goes through these before it is used. */
export const read = async (c: Context): Promise<Body> => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Problem(400, 'That request could not be read.');
  return body as Body;
};
export const text = (v: unknown, name: string, max: number, needed = true) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (needed && !s) throw new Problem(400, `${name} is missing.`);
  if (s.length > max) throw new Problem(400, `${name} is too long.`);
  return s;
};
export const whole = (v: unknown, name: string, min = 0, max = 100_000_000) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new Problem(400, `${name} is not a valid number.`);
  return v;
};
export const fives = (v: unknown, name: string, min: number, max: number) => {
  const n = whole(v, name, min, max);
  if (n % 5) throw new Problem(400, `${name} has to be in steps of 5 minutes.`);
  return n;
};
export const oneOf = <T extends string>(v: unknown, list: readonly T[], name: string): T => {
  if (!list.includes(v as T)) throw new Problem(400, `${name} is not valid.`);
  return v as T;
};
export const day = (v: unknown, name = 'The day') => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v) throw new Problem(400, `${name} is not a valid date.`);
  return v;
};
export const username = (v: unknown) => {
  const s = text(v, 'Username', 30).toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(s)) throw new Problem(400, 'Usernames need 3 to 30 letters, numbers, dots or dashes.');
  return s;
};
export const secret = (v: unknown, name: string) => {
  if (typeof v !== 'string' || !/^[0-9a-f]{64}$/.test(v)) throw new Problem(400, `${name} could not be read.`);
  return v;
};
/** "0917 123 4567" and "+63 917 123 4567" are the same number, so both are saved as 09171234567. */
export const phone = (v: unknown) => {
  const s = text(v, 'Mobile number', 24).replace(/[\s().-]/g, '').replace(/^(\+63|0063)(?=9)/, '0');
  if (!/^(\+?\d{7,15})$/.test(s) || (s.startsWith('09') && s.length !== 11)) throw new Problem(400, 'Check the mobile number. It should look like 0917 123 4567.');
  return s;
};
export const hours = (v: unknown): Hours => {
  if (!Array.isArray(v) || v.length !== 7) throw new Problem(400, 'The hours need all seven days.');
  return v.map((d) => {
    if (d === null) return null;
    if (!Array.isArray(d) || d.length !== 2) throw new Problem(400, 'Those hours could not be read.');
    const open = fives(d[0], 'The opening time', 0, 1435), close = fives(d[1], 'The closing time', 5, 1440);
    if (close <= open) throw new Problem(400, 'Closing time has to be after opening time.');
    return [open, close];
  });
};
