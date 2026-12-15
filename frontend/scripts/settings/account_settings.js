import { useContext, useState } from 'react';
import { api } from '../shared/api_client.js';
import { Workspace } from '../shared/workspace.js';
import { Dialog, Icon, Notice } from '../shared/ui_helpers.js';
import { validateConfirmation } from '../authentication/sign_up.js';
import { preferences, changePreference } from './appearance_settings.js';

function resetClosedForm(event) {
  const details = event.currentTarget;
  if (details.open) return;
  const form = details.querySelector('form');
  form.reset();
  form.elements.passwordConfirmation?.setCustomValidity('');
}

export function Settings({ user, setUser, logout }) {
  const { close, signal, onError } = useContext(Workspace);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({});
  function change(event) {
    try {
      changePreference(event.target.dataset.preference, event.target.value);
    } catch {
      setStatus({ message: 'This browser could not save the setting after reload.', error: true });
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const field = form.dataset.accountChange;
    setBusy(true);
    setStatus({});
    try {
      if (!field) {
        await api('/auth/logout', { method: 'POST', signal });
        return logout();
      }
      const data = Object.fromEntries(new FormData(form));
      const result = await api('/auth/' + field, { method: 'PUT', data, signal });
      if (signal.aborted) return;
      setUser(result.user);
      const details = form.closest('details');
      details.open = false;
      details.querySelector('summary').focus();
      setStatus({ message: field === 'email' ? 'Email updated.' : 'Password updated.' });
    } catch (error) {
      onError(error, message => setStatus({ message, error: true }));
    } finally {
      setBusy(false);
    }
  }

  return <Dialog id="appearance-settings" className="panel settings-dialog" aria-labelledby="settings-title" onClose={close} busy={busy}>
    <div className="row dialog-heading">
      <h2 id="settings-title">Settings</h2>
      <button id="settings-close" className="secondary" disabled={busy} onClick={close}>Close</button>
    </div>
    <section className="settings-account" aria-labelledby="settings-account-title">
      <h3 id="settings-account-title">Account</h3>
      <dl className="settings-profile">
        <dt>Name</dt>
        <dd id="settings-account-name">{user.name}</dd>
        <dt>Email</dt>
        <dd id="settings-account-email">{user.email}</dd>
      </dl>
      <details onToggle={resetClosedForm}>
        <summary>Change email</summary>
        <form onSubmit={submit} onInput={validateConfirmation} className="fields" data-account-change="email">
          <label>New email <input name="email" type="email" autoComplete="email" maxLength="254" required /></label>
          <label>Current password <input name="currentPassword" type="password" autoComplete="current-password" minLength="8" maxLength="128" required /></label>
          <div><button disabled={busy}>Save email</button></div>
        </form>
      </details>
      <details onToggle={resetClosedForm}>
        <summary>Change password</summary>
        <form onSubmit={submit} onInput={validateConfirmation} className="fields" data-account-change="password">
          <label>Current password <input name="currentPassword" type="password" autoComplete="current-password" minLength="8" maxLength="128" required /></label>
          <label>New password
            <input name="password" type="password" autoComplete="new-password" minLength="8" maxLength="16" pattern="(?=.*\p{Lu})(?=.*[\p{P}\p{S}])[^\s]{8,16}" aria-describedby="settings-password-requirements" required />
          </label>
          <p id="settings-password-requirements" className="muted">Use 8–16 characters without spaces, including an uppercase letter and a special character like %.</p>
          <label>Confirm new password <input name="passwordConfirmation" type="password" autoComplete="new-password" minLength="8" maxLength="16" required /></label>
          <div><button disabled={busy}>Save password</button></div>
        </form>
      </details>
      <Notice id="settings-account-status" {...status} />
    </section>
    <section aria-labelledby="settings-appearance-title">
      <h3 id="settings-appearance-title">Appearance</h3>
      <div className="fields settings-fields">
        <label>Theme
          <select data-preference="theme" defaultValue={preferences.theme} onChange={change}>
            <option value="dark">Dark</option>
            <option value="light">Light</option>
            <option value="system">Follow system</option>
          </select>
        </label>
        <label>Text size
          <select data-preference="textSize" defaultValue={preferences.textSize} onChange={change}>
            <option value="standard">Standard</option>
            <option value="large">Large</option>
          </select>
        </label>
      </div>
    </section>
    <div className="settings-footer">
      <button id="logout" className="secondary" disabled={busy} onClick={submit}><Icon name="logout" />Sign out</button>
    </div>
  </Dialog>;
}
