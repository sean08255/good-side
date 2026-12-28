import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { OpenDay } from '../shared/types.ts';
import { message } from './api.ts';
import { dayPart, dayWord, hm, today } from './format.ts';

const PATHS = {
  close: 'M6 6l12 12M18 6L6 18', back: 'M14 6l-6 6 6 6', next: 'M10 6l6 6-6 6', plus: 'M12 5v14M5 12h14', check: 'M5 12.5l4.5 4.5L19 7.5', phone: 'M6 4h4l1.500 5-2.500 1.500a11 11 0 0 0 4.500 4.500L15 12.500l5 1.500v4c0 1-1 2-2 2C11 20 4 13 4 6c0-1 1-2 2-2z',
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" /></svg>;
/** Runs now, then again while the page is in view and whenever someone comes back to it. */
export function useFresh(run: () => void, seconds: number, ...watch: unknown[]) {
  useEffect(() => {
    run();
    const again = () => { if (!document.hidden) run(); }, timer = setInterval(again, seconds * 1000);
    document.addEventListener('visibilitychange', again);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', again); };
  }, watch);
}
/** A short message that shows for a few seconds and is read out by screen readers. */
export function Said({ words }: { words: string }) {
  const [shown, setShown] = useState('');
  useEffect(() => { setShown(words.trim()); const timer = setTimeout(() => setShown(''), 5000); return () => clearTimeout(timer); }, [words]);
  return <p className="said" role="status">{shown}</p>;
}
export const Problem = ({ children }: { children: ReactNode }) => (children ? <p className="problem" role="alert">{children}</p> : null);

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current!.showModal();
    return () => { if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2>{title}</h2><button type="button" className="round" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
      {children}
    </dialog>
  );
}
export function Choices<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T | null; onChange: (v: T) => void }) {
  return <div className="choices" role="group" aria-label={label}>{options.map(([v, name]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}</div>;
}

const PARTS = [['Morning', 0, 720], ['Afternoon', 720, 1020], ['Evening', 1020, 1441]] as const;
/** A strip of days and the open times under it. `load` returns two weeks from the day it is given. */
export function PickTime({ load, value, onPick, daysAhead, off = 'Closed' }: { off?: string; load: (from: string) => Promise<OpenDay[]>; value: { day: string; start: number } | null; onPick: (v: { day: string; start: number } | null) => void; daysAhead: number }) {
  const [from, setFrom] = useState(today()), [days, setDays] = useState<OpenDay[] | null>(null), [day, setDay] = useState(value?.day ?? ''), [error, setError] = useState(''), [again, setAgain] = useState(0);
  useEffect(() => {
    let old = false;
    load(from).then((d) => {
      if (old) return;
      setDays(d); setError('');
      setDay((now) => (d.some((x) => x.day === now && x.times.length) ? now : d.find((x) => x.times.length)?.day ?? d[0]!.day));
    }, (e) => { if (!old) setError(message(e)); });
    return () => { old = true; };
  }, [load, from, again]);
  // Someone else may have taken the chosen time while this page was open.
  useEffect(() => { if (value && days && days.some((d) => d.day === value.day && !d.times.includes(value.start))) onPick(null); }, [days]);
  if (error) return <div className="pick"><Problem>{error}</Problem><button type="button" className="line" onClick={() => setAgain(again + 1)}>Try again</button></div>;
  if (!days) return <p className="soft">Looking for open times…</p>;
  const shown = days.find((d) => d.day === day), last = today(daysAhead);
  return (
    <div className="pick">
      <div className="pick-top"><b aria-live="polite">{dayWord(day)}</b>
        <span><button type="button" className="round" aria-label="Earlier days" disabled={from <= today()} onClick={() => setFrom(today())}><Icon name="back" /></button><button type="button" className="round" aria-label="Later days" disabled={days.at(-1)!.day >= last} onClick={() => setFrom(days.at(-1)!.day)}><Icon name="next" /></button></span></div>
      <div className="strip-days" role="group" aria-label="Day">{days.filter((d) => d.day <= last).map((d) => (
        <button key={d.day} type="button" aria-pressed={d.day === day} disabled={!d.times.length} onClick={() => setDay(d.day)} aria-label={`${dayWord(d.day)}, ${d.closed ? off.toLowerCase() : d.times.length ? `${d.times.length} open times` : 'full'}`}>
          <small>{dayPart(d.day, { weekday: 'short' })}</small><b>{dayPart(d.day, { day: 'numeric' })}</b><small>{d.closed ? off : d.times.length ? dayPart(d.day, { month: 'short' }) : 'Full'}</small>
        </button>))}</div>
      {!shown?.times.length ? <p className="soft">No open times in these two weeks. Try later days or another barber.</p> : PARTS.map(([name, a, b]) => {
        const times = shown.times.filter((t) => t >= a && t < b);
        return times.length > 0 && <div key={name} className="part"><h4>{name}</h4><div className="times">{times.map((t) => <button key={t} type="button" aria-pressed={value?.day === day && value.start === t} onClick={() => onPick({ day, start: t })}>{hm(t)}</button>)}</div></div>;
      })}
    </div>
  );
}
