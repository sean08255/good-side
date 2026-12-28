import { useState, type FormEvent } from 'react';
import { passwordProof } from '../../shared/password.ts';
import type { ShopInfo } from '../../shared/types.ts';
import { api, message } from '../api.ts';
import { Problem } from '../ui.tsx';

/** The first visit sets up the shop. After that, this is the login page. */
export function Login({ shop, onDone }: { shop: ShopInfo | null; onDone: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (!shop && f.password!.length < 8) return setError('Use a password with at least 8 characters.');
    setBusy(true); setError('');
    try {
      const proof = await passwordProof(f.username!, f.password!), { password, ...rest } = f;
      await api('POST', shop ? '/login' : '/setup', { ...rest, proof });
      onDone();
    } catch (err) { setError(message(err)); setBusy(false); }
  }
  return (
    <main className="wait">
      <form className="login" onSubmit={(e) => void submit(e)}>
        <h1>{shop ? shop.name : 'Set up your shop'}</h1>
        {!shop && <>
          <label className="field">Setup code<input name="code" autoComplete="off" required /></label>
          <label className="field">Shop name<input name="shopName" maxLength={60} required /></label>
          <label className="field">Your name<input name="name" maxLength={40} autoComplete="name" required /></label>
        </>}
        <label className="field">Username<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required /></label>
        <label className="field">Password<input name="password" type="password" autoComplete={shop ? 'current-password' : 'new-password'} required /></label>
        <Problem>{error}</Problem>
        <button className="main" disabled={busy}>{busy ? 'One moment…' : shop ? 'Log in' : 'Open the shop'}</button>
      </form>
    </main>
  );
}
