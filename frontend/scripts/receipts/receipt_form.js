import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../shared/api_client.js';
import { Workspace, useQuery } from '../shared/workspace.js';
import { localDate } from '../shared/formatters.js';
import { CategoryOptions, Icon, Notice } from '../shared/ui_helpers.js';
import { Categories } from '../categories/category_manager.js';
import { ReceiptHistory } from './receipt_history.js';
import { ItemsEditor } from './receipt_items.js';
import { makeDraft, validateFile } from './receipt_scanner.js';
import { useFilters } from './receipt_filters.js';

function ReceiptEditor({ draft, update, categories, busy, save, cancel, detach }) {
  const merchant = useRef(null);
  useLayoutEffect(() => { if (!busy) merchant.current.focus(); }, [draft.id, draft.file, draft.text, busy]);
  function field(name) {
    return { name, value: draft[name], onChange: event => update({ [name]: event.target.value }) };
  }

  function submit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    data.items = draft.items.map(item => ({ ...item, quantity: Number(item.quantity) }));
    save(draft.id, { method: draft.id ? 'PUT' : 'POST', data, file: draft.file });
  }

  return <form id="receipt-form" className="panel fields" aria-labelledby="receipt-form-title" inert={busy} onSubmit={submit}>
    <div className="row">
      <h2 className="section-title" id="receipt-form-title">
        {draft.text || draft.file ? 'Review scanned receipt' : draft.id ? 'Edit receipt' : 'Add a receipt'}
      </h2>
    </div>
    {draft.file && <div id="scan-attachment" className="row">
      <span id="scan-filename">{draft.file.name}</span>
      <button id="scan-detach" className="secondary" type="button" onClick={detach}>Remove file</button>
    </div>}
    {draft.note && <p id="receipt-review-note" className="notice">{draft.note}</p>}
    <input {...field('merchant')} ref={merchant} placeholder="Merchant" aria-label="Merchant" maxLength="120" required />
    <label>Purchase date <input {...field('purchaseDate')} type="date" min="1000-01-01" max={localDate()} required /></label>
    <input {...field('amount')} inputMode="decimal" placeholder="Total in CAD" aria-label="Total in CAD"
      pattern="[0-9]{1,7}(\.[0-9]{1,2})?" required />
    <select {...field('categoryId')} aria-label="Category">
      <CategoryOptions categories={categories} placeholder="Category (optional)" />
    </select>
    {draft.text && <details id="receipt-review-source">
      <summary>Recognized text</summary>
      <pre id="receipt-review-text">{draft.text}</pre>
    </details>}
    <ItemsEditor items={draft.items} update={items => update({ items })} />
    <div className="actions">
      <button id="receipt-save" disabled={busy}>{draft.id ? 'Save changes' : 'Save receipt'}</button>
      <button id="receipt-cancel" type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button>
    </div>
  </form>;
}

export function Receipts({ hidden }) {
  const { dialog, setDialog, signal, revision, refresh, onError, notify } = useContext(Workspace);
  const categories = useQuery('/categories', revision)?.categories ?? [];
  const filters = useFilters();
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({});
  const fileInput = useRef(null);
  const addButton = useRef(null);
  const returnFocus = useRef(false);

  useLayoutEffect(() => {
    if (!draft && !busy && returnFocus.current) {
      returnFocus.current = false;
      addButton.current?.focus({ preventScroll: true });
    }
  }, [draft, busy]);

  function update(fields) {
    setDraft(previous => ({ ...previous, ...fields }));
  }

  function cancel() {
    returnFocus.current = true;
    setDraft(null);
    setStatus({});
  }

  function review(receipt, scan) {
    setStatus({});
    setDraft(makeDraft(receipt, scan));
  }

  async function scanFile(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || busy) return;
    setBusy(true);
    setStatus({ message: 'Reading the receipt…' });
    try {
      validateFile(file);
      const scan = await api('/receipts/scan', { method: 'POST', file, signal });
      setDraft(makeDraft(null, scan, file, draft));
      setStatus(scan.text ? {} : { message: 'No text found. Enter the details manually or remove the file.' });
    } catch (error) {
      onError(error, message => setStatus({ message, error: true }));
    } finally {
      setBusy(false);
    }
  }

  async function edit(id) {
    setBusy(true);
    try {
      const { receipt } = await api('/receipts/' + id, { signal });
      review(receipt);
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  async function save(id, options) {
    if (busy) return;
    setBusy(true);
    notify();
    try {
      await api(id ? '/receipts/' + id : '/receipts', { ...options, signal });
      const deleting = options.method === 'DELETE';
      if (!deleting || draft?.id === id) cancel();
      refresh();
      notify(deleting ? 'Receipt deleted.' : id ? 'Receipt updated.' : 'Receipt added.');
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  }

  function removeCategory(id) {
    filters.removeCategory(id);
    if (draft && String(draft.categoryId) === String(id)) update({ categoryId: '' });
  }

  return <section id="receipts-screen" data-screen="receipts" aria-labelledby="receipts-title" hidden={hidden}>
    <div className="row receipts-head">
      <h1 id="receipts-title" tabIndex="-1">Receipts</h1>
      <div className="actions receipt-tools">
        <button className="text-button" data-open-categories="" aria-haspopup="dialog" disabled={busy}
          onClick={() => setDialog('categories')}><Icon name="tag" />Manage categories</button>
        <button id="receipt-add" className="secondary" ref={addButton} hidden={!!draft} disabled={busy}
          onClick={() => review()}><Icon name="add" />Add receipt</button>
        <button id="scan-new" title="Scan a photo or PDF" hidden={!!draft?.file || !!draft?.id} disabled={busy}
          onClick={() => fileInput.current.click()}><Icon name="scan" />Scan receipt</button>
        <input id="scan-file" ref={fileInput} type="file" accept="image/jpeg,image/png,application/pdf" hidden onChange={scanFile} />
      </div>
    </div>
    <div className="stack">
      <Notice id="scan-message" {...status} />
      {draft && <ReceiptEditor draft={draft} categories={categories} busy={busy} update={update} save={save} cancel={cancel}
        detach={() => { update({ file: null, text: '', note: '' }); setStatus({}); }} />}
      <ReceiptHistory state={filters} categories={categories} edit={edit} remove={id => save(id, { method: 'DELETE' })}
        busy={busy} review={review} />
    </div>
    {dialog === 'categories' && <Categories categories={categories} onDeleted={removeCategory} />}
  </section>;
}
