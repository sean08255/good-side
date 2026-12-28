import { useState } from 'react';
import type { Menu } from '../../shared/types.ts';
import type { Me } from '../App.tsx';
import { DEMO, api, message } from '../api.ts';
import { Problem } from '../ui.tsx';
import { Day } from './Day.tsx';
import { Login } from './Login.tsx';
import { Reports } from './Reports.tsx';
import { Setup } from './Setup.tsx';

const PAGES = [['day', 'Schedule'], ['reports', 'Reports'], ['setup', 'Set up']] as const;
export function Shop({ me, menu, reload }: { me: Me; menu: Menu; reload: () => Promise<void> }) {
  const [page, setPage] = useState<(typeof PAGES)[number][0]>('day'), [error, setError] = useState('');
  if (!me.user) return <Login shop={me.shop} onDone={() => void reload()} />;
  const owner = me.user.role === 'owner', out = async () => { try { await api('POST', '/logout'); await reload(); } catch (e) { setError(message(e)); } };
  return (
    <div className="shop">
      <header className="shop-top">
        <a className="shop-name" href="#/" title="See what customers see">{me.shop!.name}</a>
        <nav aria-label="Shop">{owner && PAGES.map(([id, name]) => <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => setPage(id)}>{name}</button>)}</nav>
        <span className="who">{me.user.name}{!DEMO && <button type="button" className="link" onClick={() => void out()}>Log out</button>}</span>
      </header>
      <main><Problem>{error}</Problem>
        {page === 'day' && <Day menu={menu} user={me.user} onSetup={() => setPage('setup')} />}
        {page === 'reports' && owner && <Reports />}
        {page === 'setup' && owner && <Setup me={me.user} onChanged={reload} />}</main>
    </div>
  );
}
