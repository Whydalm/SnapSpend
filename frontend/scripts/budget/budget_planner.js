import { useContext, useState } from 'react';
import { api } from '../shared/api_client.js';
import { Workspace } from '../shared/workspace.js';
import { parseCadCents } from '../shared/formatters.js';
import { Dialog } from '../shared/ui_helpers.js';
import { BudgetProgress } from './budget_progress.js';

export function BudgetPlanner({ limit, spent }) {
  const { close, dialog, setDialog, refresh, signal, onError } = useContext(Workspace);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = limit == null ? 'Set budget' : 'Edit budget';

  async function save(cents) {
    if (busy) return;
    setBusy(true);
    try {
      const options = cents ? { method: 'PUT', data: { budgetCents: cents } } : { method: 'DELETE' };
      await api('/budget', { ...options, signal });
      if (signal.aborted) return;
      close();
      refresh();
    } catch (error) {
      onError(error, setError);
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const input = event.currentTarget.elements.limit;
    const cents = parseCadCents(input.value);
    if (cents) return save(cents);
    setError('Enter a positive monthly limit with up to two decimal places.');
    input.focus();
  }

  return <section id="budget-panel" className="panel stack" aria-labelledby="budget-title">
    <h2 className="section-title" id="budget-title">Monthly budget</h2>
    <div id="budget-status" aria-live="polite"><BudgetProgress limit={limit} spent={spent} /></div>
    <button id="budget-toggle" type="button" aria-haspopup="dialog"
      onClick={() => { setError(''); setDialog('budget'); }}>{title}</button>
    {dialog === 'budget' && <Dialog id="budget-settings" className="panel budget-dialog"
      aria-labelledby="budget-dialog-title" onClose={close} busy={busy}>
      <div className="row dialog-heading">
        <h2 id="budget-dialog-title">{title}</h2>
        <button id="budget-close" className="secondary" disabled={busy} onClick={close}>Close</button>
      </div>
      <form id="budget-form" onSubmit={submit}>
        <fieldset className="fields" disabled={busy}>
          <label>Monthly limit (CAD)
            <input name="limit" inputMode="decimal" placeholder="0.00" autoComplete="off" aria-describedby="budget-error"
              defaultValue={limit == null ? '' : (limit / 100).toFixed(2)} required data-focus="" />
          </label>
          <p id="budget-error" className="notice error" role="alert" hidden={!error}>{error}</p>
          <div className="actions">
            <button type="submit">Save budget</button>
            {limit != null && <button id="budget-remove" className="secondary" type="button" onClick={() => save(null)}>Remove budget</button>}
          </div>
        </fieldset>
      </form>
    </Dialog>}
  </section>;
}
