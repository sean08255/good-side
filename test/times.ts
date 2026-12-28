// Checks the time rules against a slow and simple version of the same rules, on thousands of made-up days.
import { addDays, at, dayOf, firstGap, minuteOf, openTimes, overlaps, weekday, type Range } from '../shared/times.ts';

let failed = 0;
const is = (name: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want)); } };

is('Manila day', [dayOf(Date.UTC(2026, 11, 28, 15, 59)), dayOf(Date.UTC(2026, 11, 28, 16))], ['2026-12-28', '2026-12-29']);
is('Manila minute', minuteOf(Date.UTC(2026, 11, 28, 5, 20)), 13 * 60 + 20);
is('there and back', [dayOf(at('2026-12-31', 1435)), minuteOf(at('2026-12-31', 1435))], ['2026-12-31', 1435]);
is('month ends', [addDays('2026-12-31', 1), addDays('2028-02-28', 1), addDays('2026-01-01', -1)], ['2027-01-01', '2028-02-29', '2025-12-31']);
is('weekday', [weekday('2026-12-27'), weekday('2026-12-28')], [0, 1]);
is('back to back is fine', overlaps([600, 630], [630, 660]), false);
is('closed days have no times', openTimes({ shop: null, barber: [600, 700], taken: [], minutes: 30, step: 15, earliest: 0 }), []);
is('the last cut ends at closing', openTimes({ shop: [600, 690], barber: [600, 690], taken: [], minutes: 30, step: 15, earliest: 0 }), [600, 615, 630, 645, 660]);

let seed = 7;
const random = (n: number) => { seed = (seed * 1664525 + 1013904223) % 4294967296; return Math.floor(seed / 4294967296 * n); };
for (let round = 0; round < 4000; round++) {
  const shop: Range = [480 + random(5) * 30, 1080 + random(5) * 30], barber: Range = [450 + random(8) * 30, 900 + random(12) * 30], minutes = 5 * (1 + random(18)), step = [10, 15, 20, 30][random(4)]!, earliest = random(1300);
  const taken: Range[] = Array.from({ length: random(9) }, () => { const s = 480 + random(130) * 5; return [s, s + 5 * (1 + random(15))]; });
  const fits = (t: number) => t >= shop[0] && t >= barber[0] && t + minutes <= shop[1] && t + minutes <= barber[1] && taken.every(([a, b]) => { for (let m = t; m < t + minutes; m += 5) if (m >= a && m < b) return false; return true; });
  const slow: number[] = []; for (let t = 0; t < 1440; t += 5) if ((t - shop[0]) % step === 0 && t >= earliest && fits(t)) slow.push(t);
  is(`times ${round}`, openTimes({ shop, barber, taken, minutes, step, earliest }), slow);
  let first: number | null = null; for (let t = 0; t < 1440; t += 5) if (t >= earliest && fits(t)) { first = t; break; }
  is(`gap ${round}`, firstGap({ shop, barber, taken, minutes, from: earliest }), first);
  if (failed > 3) break;
}
console.log(failed ? `times: ${failed} failed` : 'times: 8,000 random checks and 8 fixed ones passed');
process.exitCode = failed ? 1 : 0;
