import { useCallback, useEffect, useState } from 'react';
import type { Menu, ShopInfo, User } from '../shared/types.ts';
import { DEMO, api, message } from './api.ts';
import { setClock } from './format.ts';
import { Book, type Pick } from './pages/Book.tsx';
import { Home } from './pages/Home.tsx';
import { Mine } from './pages/Mine.tsx';
import { Shop } from './pages/Shop.tsx';
import { Choices, Dialog, Problem } from './ui.tsx';

export interface Me { shop: ShopInfo | null; user: User | null; now: number }
export const go = (to: string) => { if (location.hash === `#${to}`) scrollTo(0, 0); else location.hash = to; };

export function App() {
  const [route, setRoute] = useState(location.hash.slice(1)), [me, setMe] = useState<Me | null>(null), [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState(''), [pick, setPick] = useState<Pick>({}), [about, setAbout] = useState(false);
  useEffect(() => {
    const on = () => { setRoute(location.hash.slice(1)); scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const load = useCallback(async () => {
    try { const [m, list] = await Promise.all([api<Me>('GET', '/me'), api<Menu>('GET', '/menu')]); setClock(m.now); setMe(m); setMenu(list); setError(''); } catch (e) { setError(message(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (me?.shop) document.title = /barber/i.test(me.shop.name) ? me.shop.name : `${me.shop.name} Barbershop`; }, [me?.shop?.name]);

  if (!me || !menu) return <main className="wait">{error ? <><Problem>{error}</Problem><button type="button" className="line" onClick={() => void load()}>Try again</button></> : <p>Opening the shop…</p>}</main>;
  const staff = route.startsWith('/shop') || !me.shop, role = !staff ? 'customer' : me.user?.role ?? 'owner';
  const actAs = async (r: 'customer' | 'barber' | 'owner') => {
    if (r === 'customer') return go('/');
    if (import.meta.env.MODE === 'demo') (await import('./demo.ts')).actAs(r);
    await load(); go('/shop');
  };
  const book = (p: Pick) => { setPick(p); go('/book'); };
  const link = route.match(/^\/booking\/([0-9a-f]{64})$/)?.[1];
  return (
    <>
      {DEMO && (
        <div className="demo-bar"><p><b>Demo shop, sample data.</b> <button type="button" onClick={() => setAbout(true)}>How it works</button></p>
          <Choices label="See the demo as" value={role} onChange={(r) => void actAs(r)} options={[['customer', 'Customer'], ['barber', 'Barber'], ['owner', 'Owner']]} /></div>
      )}
      {staff ? <Shop key={me.user?.id ?? 'out'} me={me} menu={menu} reload={load} />
        : link ? <Mine key={link} link={link} shop={me.shop!} onBook={() => book({})} seeSchedule={() => void actAs('owner')} />
        : route === '/book' ? <Book shop={me.shop!} menu={menu} start={pick} />
        : <Home shop={me.shop!} menu={menu} onBook={book} />}
      {about && (
        <Dialog title="How this demo works" onClose={() => setAbout(false)}>
          <div className="body">
            <p>This is a booking system for a barbershop. Book a haircut as a customer, then switch to Barber or Owner at the top and you'll find it on the schedule.</p>
            <p>The shop, the barbers and all the bookings are made up. Nothing you type leaves this browser tab, and refreshing starts over. It's always 1:20 PM when the demo opens, so the shop is never closed.</p>
            <p>A real shop gets its own private copy, with logins and one schedule shared by every phone and computer.</p>
            <p>Built with React, TypeScript, Hono and SQLite, with help from AI coding tools.</p>
          </div>
        </Dialog>
      )}
    </>
  );
}
