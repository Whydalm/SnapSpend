import { useState, useRef } from 'react';
import { api } from '../shared/api_client.js';
import { Verification } from './bot_verification.js';
import { RegistrationFields, validateConfirmation } from './sign_up.js';

export function Authentication({ signUp, notify, setUser }) {
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const token = useRef(null);
  const verify = Boolean(document.documentElement.dataset.turnstileSiteKey);
  const action = signUp ? 'register' : 'login';
  const title = signUp ? 'Sign up' : 'Sign in';

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (verify && !token.current) return notify('Complete the human verification and try again.', true);
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (verify) data.turnstileToken = token.current;
    setBusy(true);
    notify();
    try {
      const { user } = await api('/auth/' + action, { method: 'POST', data });
      setUser(user);
    } catch (error) {
      notify(error.message, true);
      setAttempt(value => value + 1);
    } finally {
      setBusy(false);
    }
  }

  return <section id="account" className="panel auth-card" aria-labelledby="account-title">
    <div className="auth-heading">
      <h1 id="account-title" tabIndex="-1">{title}</h1>
      <p id="account-intro" className="muted">{signUp ? 'Start tracking your spending with SnapSpend.' : 'Welcome back to SnapSpend.'}</p>
    </div>
    <form key={action} id={action + '-form'} className="fields" aria-label={title} onSubmit={submit} onInput={validateConfirmation}>
      {signUp ? <RegistrationFields /> : <>
        <input name="email" type="email" placeholder="Email" aria-label="Email" autoComplete="username" maxLength="254" required />
        <input name="password" type="password" placeholder="Password" aria-label="Password" autoComplete="current-password" minLength="8" maxLength="128" required />
      </>}
      {verify && <Verification key={attempt} action={action} token={token} />}
      <button type="submit" disabled={busy}>{title}</button>
    </form>
  </section>;
}
