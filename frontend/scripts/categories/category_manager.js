import { useContext, useState } from 'react';
import { api } from '../shared/api_client.js';
import { Workspace } from '../shared/workspace.js';
import { ConfirmDelete, Dialog, Notice, Swatch } from '../shared/ui_helpers.js';

export function Categories({ categories, onDeleted }) {
  const { close, refresh, signal, onError } = useContext(Workspace);
  const [editing, edit] = useState(null);
  const [formVersion, resetForm] = useState(0);
  const [pending, confirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({});

  async function save(id, method, data) {
    if (busy) return;
    setBusy(true);
    setStatus({});
    try {
      await api(id ? '/categories/' + id : '/categories', { method, data, signal });
      if (signal.aborted) return;
      if (method === 'DELETE') onDeleted(id);
      if (method !== 'DELETE' || editing?.id === id) {
        edit(null);
        resetForm(value => value + 1);
      }
      refresh();
      setStatus({ message: method === 'DELETE' ? 'Category deleted.' : id ? 'Category updated.' : 'Category added.' });
    } catch (error) {
      onError(error, message => setStatus({ message, error: true }));
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    save(editing?.id, editing ? 'PUT' : 'POST', data);
  }

  return <Dialog id="categories" className="panel category-dialog" aria-labelledby="categories-title" busy={busy} onClose={close}>
    <div className="row dialog-heading">
      <h2 id="categories-title">Categories</h2>
      <button id="category-close" className="secondary" onClick={close} disabled={busy}>Close</button>
    </div>
    <Notice id="category-status" {...status} />
    <div className="grid category-grid">
      <form key={editing?.id ?? 'new-' + formVersion} id="category-form" className="panel fields" aria-labelledby="category-form-title" onSubmit={submit}>
        <h3 id="category-form-title">{editing ? 'Edit category' : 'Add a category'}</h3>
        <input name="name" placeholder="Category name" aria-label="Category name" maxLength="40"
          required autoFocus={!!editing} defaultValue={editing?.name ?? ''} />
        <label>Color <input name="color" type="color" defaultValue={editing?.color ?? '#397a56'} /></label>
        <div className="actions">
          <button id="category-save" disabled={busy}>{editing ? 'Save changes' : 'Add category'}</button>
          {editing && <button id="category-cancel" type="button" className="secondary" disabled={busy} onClick={() => edit(null)}>Cancel</button>}
        </div>
      </form>
      <div className="panel">
        <h3>Your categories</h3>
        <ul id="category-list" className="record-list">
          {categories.map(category => <li key={category.id} className="row">
            <span className="category-name"><Swatch color={category.color} />{category.name}</span>
            <div className="actions">
              <button className="secondary" disabled={busy} aria-label={'Edit ' + category.name}
                onClick={() => { edit(category); setStatus({}); }}>Edit</button>
              <button className="secondary category-remove" disabled={busy} aria-label={'Delete ' + category.name}
                onClick={() => confirm(category)}>Delete</button>
            </div>
          </li>)}
          {!categories.length && <li className="empty">No categories yet.</li>}
        </ul>
      </div>
    </div>
    {pending && <ConfirmDelete type="category" title="Delete category?" name={pending.name}
      details="Receipts in this category will become uncategorized."
      onClose={() => confirm(null)} onDelete={() => save(pending.id, 'DELETE')} />}
  </Dialog>;
}
