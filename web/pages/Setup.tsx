import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { passwordProof } from '../../shared/password.ts';
import type { Barber, Hours, Role, Service, Settings, User } from '../../shared/types.ts';
import { api, message } from '../api.ts';
import { WEEKDAYS, centavos, dayLong, hm, lasts, money, plain, today } from '../format.ts';
import { Dialog, Problem, Said } from '../ui.tsx';

type Edit = { kind: 'service'; item?: Service } | { kind: 'barber'; item?: Barber } | { kind: 'off' } | { kind: 'user'; item?: User } | null;
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function Setup({ me, onChanged }: { me: User; onChanged: () => Promise<void> }) {
  const [s, setS] = useState<Settings | null>(null), [edit, setEdit] = useState<Edit>(null), [error, setError] = useState(''), [said, setSaid] = useState('');
  const load = useCallback(() => api<Settings>('GET', '/shop/settings').then(setS, (e) => setError(message(e))), []);
  useEffect(() => { void load(); }, [load]);
  const done = async (words: string) => { setEdit(null); setError(''); setSaid((old) => (old === words ? `${words} ` : words)); await load(); await onChanged(); };
  if (!s) return <><Problem>{error}</Problem><p className="soft">Loading…</p></>;
  const name = (id: string | null) => s.barbers.find((b) => b.id === id)?.name ?? '', props = { s, done, onClose: () => setEdit(null) };
  return (
    <div className="setup">
      <h1>Set up</h1><Said words={said} /><Problem>{error}</Problem>
      <Part title="Services" add="Add service" onAdd={() => setEdit({ kind: 'service' })} empty={!s.services.length && 'Add what you offer, like a haircut or a shave.'}>{s.services.map((x) => <li key={x.id}><div><b>{x.name}</b><small>{lasts(x.minutes)}, {money(x.price)}</small></div><button type="button" className="line" onClick={() => setEdit({ kind: 'service', item: x })}>Edit<span className="hidden"> {x.name}</span></button></li>)}</Part>
      <Part title="Barbers" add="Add barber" onAdd={() => setEdit({ kind: 'barber' })} empty={!s.barbers.length && 'Add each person who cuts hair, with their own hours.'}>{s.barbers.map((x) => <li key={x.id}><div><b>{x.name}</b><small>{x.services.length} of {s.services.length} services, keeps {x.share}%{x.hours.some((h) => !h) && `, off on ${ORDER.filter((d) => !x.hours[d]).map((d) => WEEKDAYS[d]).join(', ')}`}</small></div><button type="button" className="line" onClick={() => setEdit({ kind: 'barber', item: x })}>Edit<span className="hidden"> {x.name}</span></button></li>)}</Part>
      <Part title="Days off" add="Add day off" onAdd={() => setEdit({ kind: 'off' })} empty={!s.daysOff.length && 'Holidays and days off that are coming up show here.'}>{s.daysOff.map((x) => <li key={x.id}><div><b>{dayLong(x.day)}</b><small>{x.barberId ? name(x.barberId) : 'Whole shop closed'}{x.note && `, ${x.note}`}</small></div><button type="button" className="line" onClick={() => void api('DELETE', `/shop/days-off/${x.id}`).then(() => done('The day is open again.'), (e) => setError(message(e)))}>Remove<span className="hidden"> {dayLong(x.day)}</span></button></li>)}</Part>
      <Part title="Logins" add="Add login" onAdd={() => setEdit({ kind: 'user' })}>{s.users.map((x) => <li key={x.id} className={x.active ? '' : 'inactive'}><div><b>{x.name}</b><small>{x.username}, {x.role === 'owner' ? 'owner' : `barber${x.barberId ? ` (${name(x.barberId) || 'removed'})` : ''}`}{!x.active && ', turned off'}</small></div><button type="button" className="line" onClick={() => setEdit({ kind: 'user', item: x })}>Edit<span className="hidden"> {x.name}'s login</span></button></li>)}</Part>
      <ShopForm s={s} done={done} />
      {edit?.kind === 'service' && <ServiceForm {...props} item={edit.item} />}{edit?.kind === 'barber' && <BarberForm {...props} item={edit.item} />}{edit?.kind === 'off' && <OffForm {...props} />}{edit?.kind === 'user' && <UserForm {...props} item={edit.item} me={me} />}
    </div>
  );
}
const Part = ({ title, add, onAdd, empty, children }: { title: string; add: string; onAdd: () => void; empty?: string | false; children: ReactNode }) => <section className="panel"><header><h2>{title}</h2><button type="button" className="main" onClick={onAdd}>{add}</button></header>{empty ? <p className="soft">{empty}</p> : <ul className="list">{children}</ul>}</section>;

/** One form that saves, shows what went wrong, and can remove the thing it edits. */
function Form({ title, onClose, save, remove, button = 'Save', children, wide }: { title: string; onClose: () => void; save: (f: Record<string, string>, form: FormData) => Promise<void>; remove?: { label: string; ask: string; run: () => Promise<void> }; button?: string; children: ReactNode; wide?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sure, setSure] = useState(false);
  const run = async (job: () => Promise<void>) => { setBusy(true); setError(''); try { await job(); } catch (e) { setError(message(e)); setBusy(false); } };
  return <Dialog title={title} onClose={onClose} wide={wide}><form className="body" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = new FormData(e.currentTarget); void run(() => save(Object.fromEntries(form) as Record<string, string>, form)); }}>
    {sure ? <p>{remove!.ask}</p> : children}<Problem>{error}</Problem>
    <div className="row">{sure ? <><button type="button" className="main" disabled={busy} onClick={() => void run(remove!.run)}>{remove!.label}</button><button type="button" className="line" onClick={() => { setSure(false); setError(''); }}>Go back</button></> : <><button className="main" disabled={busy}>{button}</button>{remove && <button type="button" className="line" onClick={() => setSure(true)}>{remove.label}</button>}</>}</div>
  </form></Dialog>;
}
const amount = (typed: string, what: string) => { const n = centavos(typed); if (n === null) throw new Error(`${what} has to be an amount, like 250.`); return n; };
type P = { s: Settings; done: (words: string) => Promise<void>; onClose: () => void };

function ServiceForm({ done, onClose, item }: P & { item?: Service }) {
  const [minutes, setMinutes] = useState(item?.minutes ?? 30), path = `/shop/services${item ? `/${item.id}` : ''}`, choices = [...new Set([10, 15, 20, 25, 30, 40, 45, 50, 60, 75, 90, 120, 150, 180, minutes])].sort((a, b) => a - b);
  return <Form title={item ? item.name : 'Add service'} onClose={onClose} save={async (f) => { await api(item ? 'PUT' : 'POST', path, { name: f.name, detail: f.detail, minutes, price: amount(f.price!, 'The price') }); await done(`${f.name} is saved.`); }}
    remove={item && { label: 'Remove service', ask: `Stop offering ${item.name}? Bookings that are already made stay as they are.`, run: async () => { await api('DELETE', path); await done(`${item.name} is removed.`); } }}>
    <label className="field">Name<input name="name" maxLength={40} defaultValue={item?.name} required /></label><label className="field"><span>Short description <small>optional</small></span><input name="detail" maxLength={100} defaultValue={item?.detail} /></label>
    <div className="two"><label className="field">Price<input name="price" inputMode="decimal" defaultValue={item ? plain(item.price) : ''} required /></label><label className="field">Time it takes<select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{choices.map((m) => <option key={m} value={m}>{lasts(m)}</option>)}</select></label></div>
    {!item && <p className="soft">Every barber gets this service at first. You can change that under each barber.</p>}
  </Form>;
}
function HoursFields({ value, onChange }: { value: Hours; onChange: (h: Hours) => void }) {
  const set = (d: number, v: [number, number] | null) => onChange(value.map((x, i) => (i === d ? v : x)));
  const times = Array.from({ length: 49 }, (_, i) => i * 30);
  return <div className="hours">{ORDER.map((d) => { const h = value[d]!; return <div key={d}><label className="tick"><input type="checkbox" checked={!!h} onChange={(e) => set(d, e.target.checked ? value.find((x) => x) ?? [600, 1200] : null)} />{WEEKDAYS[d]}</label>
    {h ? <span><select className="plain" aria-label={`${WEEKDAYS[d]} from`} value={h[0]} onChange={(e) => set(d, [Number(e.target.value), Math.max(h[1], Number(e.target.value) + 30)])}>{[...new Set([...times.slice(0, 48), h[0]])].sort((a, b) => a - b).map((t) => <option key={t} value={t}>{hm(t)}</option>)}</select> to <select className="plain" aria-label={`${WEEKDAYS[d]} until`} value={h[1]} onChange={(e) => set(d, [h[0], Number(e.target.value)])}>{[...new Set([...times.filter((t) => t > h[0]), h[1]])].sort((a, b) => a - b).map((t) => <option key={t} value={t}>{t === 1440 ? 'Midnight' : hm(t)}</option>)}</select></span> : <span className="soft">Off</span>}</div>; })}</div>;
}
function BarberForm({ s, done, onClose, item }: P & { item?: Barber }) {
  const [hours, setHours] = useState<Hours>(item?.hours ?? s.shop.hours), path = `/shop/barbers${item ? `/${item.id}` : ''}`;
  return <Form wide title={item ? item.name : 'Add barber'} onClose={onClose} save={async (f, form) => { await api(item ? 'PUT' : 'POST', path, { name: f.name, about: f.about, share: Number(f.share), services: form.getAll('service'), hours }); await done(`${f.name} is saved.`); }}
    remove={item && { label: 'Remove barber', ask: `Remove ${item.name}? Their login stops working. Old visits stay in the reports.`, run: async () => { await api('DELETE', path); await done(`${item.name} is removed.`); } }}>
    <div className="two"><label className="field">Name<input name="name" maxLength={40} defaultValue={item?.name} required /></label><label className="field">Barber keeps (%)<input name="share" type="number" min={0} max={100} step={1} defaultValue={item?.share ?? 50} required /></label></div>
    <label className="field"><span>What they're good at <small>optional, customers see this</small></span><input name="about" maxLength={100} defaultValue={item?.about} /></label>
    <fieldset><legend className="small">Services</legend><div className="ticks">{s.services.map((x) => <label key={x.id} className="tick"><input type="checkbox" name="service" value={x.id} defaultChecked={!item || item.services.includes(x.id)} />{x.name}</label>)}</div></fieldset>
    <fieldset><legend className="small">Working hours</legend><HoursFields value={hours} onChange={setHours} /></fieldset>
  </Form>;
}
const OffForm = ({ s, done, onClose }: P) => <Form title="Add day off" button="Add day off" onClose={onClose} save={async (f) => { await api('POST', '/shop/days-off', { barberId: f.who || null, day: f.day, note: f.note }); await done('The day off is saved.'); }}>
  <label className="field">Who<select name="who" defaultValue=""><option value="">The whole shop</option>{s.barbers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label className="field">Day<input name="day" type="date" min={today()} required /></label><label className="field"><span>Reason <small>optional</small></span><input name="note" maxLength={60} placeholder="New Year" /></label></Form>;
function UserForm({ s, done, onClose, item, me }: P & { item?: User; me: User }) {
  const [role, setRole] = useState<Role>('barber');
  const proof = (username: string, password: string) => { if (password.length < 8) throw new Error('Use a password with at least 8 characters.'); return passwordProof(username, password); };
  if (item) return <Form title={`${item.name}'s login`} button="Set new password" onClose={onClose} save={async (f) => { await api('PUT', `/shop/users/${item.id}`, { proof: await proof(item.username, f.password!) }); await done(`${item.name} has a new password.`); }}
    remove={item.id === me.id ? undefined : { label: item.active ? 'Turn off login' : 'Turn login back on', ask: item.active ? `${item.name} will be logged out everywhere and can't log in again until you turn it back on.` : `${item.name} can log in again with the old password.`, run: async () => { await api('PUT', `/shop/users/${item.id}`, { active: !item.active }); await done(item.active ? `${item.name}'s login is off.` : `${item.name} can log in again.`); } }}>
    <label className="field">New password<input name="password" type="password" autoComplete="new-password" required /></label></Form>;
  return <Form title="Add login" button="Add login" onClose={onClose} save={async (f) => { await api('POST', '/shop/users', { name: f.name, username: f.username, role, barberId: f.barber || null, proof: await proof(f.username!, f.password!) }); await done(`${f.name} can log in now.`); }}>
    <label className="field">What can they see?<select value={role} onChange={(e) => setRole(e.target.value as Role)}><option value="barber">Barber: the schedule and their own pay</option><option value="owner">Owner: everything</option></select></label>
    <label className="field"><span>Which barber? {role === 'owner' && <small>only if they also cut hair</small>}</span><select name="barber" required={role === 'barber'} defaultValue=""><option value="">{role === 'owner' ? 'None' : 'Choose'}</option>{s.barbers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
    <label className="field">Name<input name="name" maxLength={40} autoComplete="off" required /></label><div className="two"><label className="field">Username<input name="username" maxLength={30} autoComplete="off" autoCapitalize="none" required /></label><label className="field">Password<input name="password" type="password" autoComplete="new-password" required /></label></div></Form>;
}
function ShopForm({ s, done }: { s: Settings; done: (words: string) => Promise<void> }) {
  const [hours, setHours] = useState<Hours>(s.shop.hours), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError('');
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try { await api('PUT', '/shop/info', { name: f.name, address: f.address, hours, step: Number(f.step), daysAhead: Number(f.daysAhead), notice: Number(f.notice), cutoff: Number(f.cutoff) }); await done('The shop details are saved.'); } catch (err) { setError(message(err)); }
    setBusy(false);
  };
  const pick = (name: string, label: string, value: number, options: [number, string][]) => <label className="field">{label}<select name={name} defaultValue={value}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
  return <section className="panel"><header><h2>Shop and booking rules</h2></header><form className="shop-form" onSubmit={(e) => void submit(e)}>
    <div className="two"><label className="field">Shop name<input name="name" maxLength={40} defaultValue={s.shop.name} required /></label><label className="field"><span>Address <small>customers see this</small></span><input name="address" maxLength={120} defaultValue={s.shop.address} /></label></div>
    <fieldset><legend className="small">Opening hours</legend><HoursFields value={hours} onChange={setHours} /></fieldset>
    <div className="two rules">{pick('step', 'Offer a time every', s.shop.step, [[10, '10 minutes'], [15, '15 minutes'], [20, '20 minutes'], [30, '30 minutes'], [60, 'hour']])}{pick('daysAhead', 'Book up to', s.shop.daysAhead, [[7, '1 week ahead'], [14, '2 weeks ahead'], [30, '30 days ahead'], [60, '60 days ahead'], [90, '90 days ahead']])}
      {pick('notice', 'Book online until', s.shop.notice, [[0, 'the time itself'], [15, '15 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before']])}{pick('cutoff', 'Change or cancel until', s.shop.cutoff, [[0, 'the time itself'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [360, '6 hours before'], [1440, '1 day before']])}</div>
    <Problem>{error}</Problem><button className="main" disabled={busy}>Save shop details</button></form></section>;
}
