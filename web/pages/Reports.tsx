import { useEffect, useState, type KeyboardEvent } from 'react';
import type { Report } from '../../shared/types.ts';
import { api, message } from '../api.ts';
import { METHOD, SOURCE, WEEKDAYS, dayPart, dayShort, hm, money, today } from '../format.ts';
import { Choices, Problem } from '../ui.tsx';

const RANGES = [['0', 'Today'], ['6', '7 days'], ['29', '30 days'], ['pick', 'Pick dates']] as const;
interface Bar { key: string; name: string; short: string; cuts: number; total: number }

/** One bar per day, or one per month when the range is long. Days without haircuts still get a slot. */
function toBars(r: Report): Bar[] {
  const found = new Map(r.days.map((d) => [d.day, d])), bars = new Map<string, Bar>(), start = Date.parse(`${r.from}T12:00:00Z`), count = Math.round((Date.parse(`${r.to}T12:00:00Z`) - start) / 86400_000) + 1, monthly = count > 62;
  for (let i = 0; i < count; i++) {
    const day = new Date(start + i * 86400_000).toISOString().slice(0, 10), key = monthly ? day.slice(0, 7) : day, d = found.get(day);
    const bar = bars.get(key) ?? { key, name: monthly ? dayPart(day, { month: 'long', year: 'numeric' }) : dayShort(day), short: dayPart(day, monthly ? { month: 'short' } : { month: 'short', day: 'numeric' }), cuts: 0, total: 0 };
    bars.set(key, { ...bar, cuts: bar.cuts + (d?.cuts ?? 0), total: bar.total + (d?.total ?? 0) });
  }
  return [...bars.values()];
}
const clean = (max: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(max, 1))); return [1, 2, 2.5, 5, 10].map((n) => n * p).find((n) => n * 2 >= max)!; };
const cuts = (n: number) => `${n.toLocaleString('en-PH')} ${n === 1 ? 'visit' : 'visits'}`;

export function Reports() {
  const [range, setRange] = useState<(typeof RANGES)[number][0]>('29'), [from, setFrom] = useState(today(-29)), [to, setTo] = useState(today()), [r, setR] = useState<Report | null>(null), [busy, setBusy] = useState(true), [error, setError] = useState(''), [table, setTable] = useState(false);
  const choose = (x: typeof range) => { setRange(x); if (x !== 'pick') { setFrom(today(-Number(x))); setTo(today()); } };
  useEffect(() => {
    let old = false;
    if (from > to) { setError('The first date has to come before the last one.'); return; }
    setBusy(true);
    api<Report>('GET', `/shop/reports?from=${from}&to=${to}`).then((x) => { if (!old) { setR(x); setError(''); setBusy(false); } }, (e) => { if (!old) { setError(message(e)); setBusy(false); } });
    return () => { old = true; };
  }, [from, to]);
  const total = r?.days.reduce((n, d) => n + d.total, 0) ?? 0, count = r?.days.reduce((n, d) => n + d.cuts, 0) ?? 0, tips = r?.barbers.reduce((n, b) => n + b.tips, 0) ?? 0, bars = r ? toBars(r) : [], mostService = Math.max(1, ...(r?.services.map((s) => s.cuts) ?? []));
  function download() {
    const cell = (v: string | number) => (typeof v === 'number' ? v : `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`), peso = (n: number) => Number((n / 100).toFixed(2));
    const rows = [['Barber', 'Visits', 'Income', 'Share', 'Tips', 'To pay'], ...r!.barbers.map((b) => [b.name, b.cuts, peso(b.total), peso(b.share), peso(b.tips), peso(b.share + b.tips)]), [], ['Date', 'Visits', 'Income'], ...toBars(r!).map((b) => [b.key, b.cuts, peso(b.total)])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((x) => x.map(cell).join()).join('\r\n')], { type: 'text/csv' }));
    a.download = `barbershop-${r!.from}-to-${r!.to}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <div className="reports">
      <header className="day-top"><h1>Reports</h1><button type="button" className="line" disabled={!count} onClick={download}>Download for Excel</button></header>
      <div className="tools"><Choices label="Dates" value={range} onChange={choose} options={RANGES} />
        {range === 'pick' && <div className="dates"><input type="date" className="plain" aria-label="First day" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /> to <input type="date" className="plain" aria-label="Last day" value={to} min={from} max={today()} onChange={(e) => e.target.value && setTo(e.target.value)} /></div>}</div>
      <Problem>{error}</Problem>
      {r && <div className={`report${busy ? ' busy' : ''}`}>
        <dl className="tiles"><div className="hero"><dt>Income</dt><dd>{money(total)}</dd></div><div><dt>Visits</dt><dd>{count.toLocaleString('en-PH')}</dd></div><div><dt>Average visit</dt><dd>{count ? money(Math.round(total / count / 100) * 100) : '₱0'}</dd></div><div><dt>Tips</dt><dd>{money(tips)}</dd></div><div><dt>No-shows</dt><dd>{r.noShows}</dd></div></dl>
        {!count ? <p className="empty">No finished visits in these dates.</p> : <>
          {bars.length > 1 && <section className="panel"><header><h2>Income per {bars[0]!.key.length === 7 ? 'month' : 'day'}</h2><button type="button" className="link" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</button></header>
            {table ? <div className="scroll tall"><table className="data"><thead><tr><th>Date</th><th>Visits</th><th>Income</th></tr></thead><tbody>{[...bars].reverse().map((b) => <tr key={b.key}><td>{b.name}</td><td>{b.cuts}</td><td>{money(b.total)}</td></tr>)}</tbody></table></div> : <Chart bars={bars} />}</section>}
          <section className="panel"><h2>What each barber earned</h2><div className="scroll"><table className="data pay-table"><thead><tr><th>Barber</th><th>Visits</th><th>Income</th><th>Share</th><th>Tips</th><th>To pay</th></tr></thead>
            <tbody>{r.barbers.map((b) => <tr key={b.id}><td>{b.name}</td><td>{b.cuts}</td><td>{money(b.total)}</td><td>{money(b.share)}</td><td>{money(b.tips)}</td><td><b>{money(b.share + b.tips)}</b><small>{money(b.share)} share</small><small>{money(b.tips)} tips</small></td></tr>)}</tbody></table></div></section>
          <section className="panel"><h2>Busiest hours</h2><Heat hours={r.hours} /></section>
          <div className="halves">
            <section className="panel"><h2>Services</h2><ol className="ranks">{[...r.services].sort((a, b) => b.cuts - a.cuts).map((s) => <li key={s.name}><span>{s.name}</span><b>{s.cuts}</b><i style={{ width: `${s.cuts / mostService * 100}%` }} /><small>{money(s.total)}</small></li>)}</ol></section>
            <section className="panel"><h2>How they came in</h2><ul className="splits">{r.sources.map((s) => <li key={s.source}><span>{SOURCE[s.source]}</span><b>{Math.round(s.cuts / count * 100)}%</b><small>{cuts(s.cuts)}</small></li>)}</ul>
              <h2>How they paid</h2><ul className="splits">{r.methods.map((m) => <li key={m.method}><span>{METHOD[m.method]}</span><b>{money(m.total)}</b><small>{cuts(m.cuts)}</small></li>)}</ul></section>
          </div>
        </>}
      </div>}
    </div>
  );
}

function Chart({ bars }: { bars: Bar[] }) {
  const [on, setOn] = useState<number | null>(null), step = clean(Math.max(...bars.map((b) => b.total)) / 100), top = step * 200, every = Math.ceil(bars.length / 7), b = on === null ? null : bars[on], place = ((on ?? 0) + .5) / bars.length * 100;
  const tick = (n: number) => (n && step * 2 >= 10_000 ? `₱${n / 1000}K` : `₱${n.toLocaleString('en-PH')}`);
  function keys(e: KeyboardEvent) {
    const next = { ArrowRight: Math.min(bars.length - 1, (on ?? -1) + 1), ArrowLeft: Math.max(0, (on ?? bars.length) - 1), Home: 0, End: bars.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault(); setOn(next);
  }
  return (
    <div className="chart" tabIndex={0} role="group" aria-label="Bar chart of income. Use the left and right arrow keys to read each bar." onKeyDown={keys} onBlur={() => setOn(null)} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setOn(null); }}>
      {[2, 1, 0].map((n) => <span key={n} className="grid" style={{ bottom: `${n * 50}%` }}><small>{tick(n * step)}</small></span>)}
      <div className="bars">{bars.map((x, i) => <span key={x.key} className={i === on ? 'on' : ''} onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)}><i style={{ height: `${x.total / top * 100}%` }} />{(bars.length - 1 - i) % every === 0 && <small className={(bars.length - 1 - i) % (every * 2) ? 'extra' : ''}>{x.short}</small>}</span>)}</div>
      <div className="tip" aria-live="polite" hidden={!b} style={{ left: `${place}%`, transform: `translateX(-${place}%)` }}>{b && <><b>{money(b.total)}</b><span>{b.name}</span><span>{cuts(b.cuts)}</span></>}</div>
    </div>
  );
}
/** Weekdays down, hours across. Darker means busier, and every square also shows its number. */
function Heat({ hours }: { hours: Report['hours'] }) {
  const all = hours.map((h) => h.hour), first = Math.min(...all), last = Math.max(...all), most = Math.max(...hours.map((h) => h.cuts)), least = Math.min(...hours.map((h) => h.cuts)), top = [...hours].sort((a, b) => b.cuts - a.cuts)[0]!;
  const columns = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  return <><p>Busiest: <b>{WEEKDAYS[top.weekday]} at {hm(top.hour * 60).replace(':00', '')}</b></p>
    <table className="heat"><thead><tr><th><span className="hidden">Day</span></th>{columns.map((h) => <th key={h} scope="col">{h % 12 || 12}<small>{h < 12 ? 'AM' : 'PM'}</small></th>)}</tr></thead>
      <tbody>{[1, 2, 3, 4, 5, 6, 0].map((d) => <tr key={d}><th scope="row" aria-label={WEEKDAYS[d]}>{WEEKDAYS[d]!.slice(0, 3)}</th>{columns.map((h) => { const n = hours.find((x) => x.weekday === d && x.hour === h)?.cuts ?? 0; return <td key={h} title={`${WEEKDAYS[d]}, ${hm(h * 60)}: ${cuts(n)}`} className={n ? `h${Math.min(5, 1 + Math.floor((n - least) / Math.max(1, most - least) * 5))}` : ''}>{n || ''}</td>; })}</tr>)}</tbody></table></>;
}
