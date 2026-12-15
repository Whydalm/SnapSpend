import { useState } from 'react';
import { money } from '../shared/formatters.js';
import { ConfirmDelete, Icon } from '../shared/ui_helpers.js';
import { ItemDetails } from './receipt_items.js';
import { Filters } from './receipt_filters.js';
import { Attachment } from './receipt_attachments.js';

function ReceiptRow({ receipt, busy, edit, remove, view }) {
  const photoLabel = receipt.attachmentType === 'application/pdf' ? 'View PDF' : receipt.hasImage ? 'View photo' : 'Add file';
  return <li className="receipt-row">
    <div className="receipt-identity">
      <strong className="receipt-name">{receipt.merchant}</strong>
      <span className="receipt-category">
        <span className="receipt-category-dot" aria-hidden="true" style={{ backgroundColor: receipt.categoryColor }} />
        <span>{receipt.categoryName ?? 'Uncategorized'}</span>
      </span>
    </div>
    <time className="receipt-date" dateTime={receipt.purchaseDate}>{receipt.purchaseDate}</time>
    <strong className="amount">{money.format(receipt.totalCents / 100)}</strong>
    <div className="actions">
      <button className="secondary" disabled={busy} aria-label={photoLabel + ' for ' + receipt.merchant}
        data-receipt-photo={receipt.id} onClick={() => view(receipt)}>{photoLabel}</button>
      <button className="icon-button" disabled={busy} title="Edit receipt" aria-label={'Edit receipt from ' + receipt.merchant}
        onClick={() => edit(receipt.id)}><Icon name="edit" /></button>
      <button className="icon-button receipt-remove" disabled={busy} title="Delete receipt" aria-label={'Delete receipt from ' + receipt.merchant}
        onClick={() => remove(receipt)}><Icon name="delete" /></button>
    </div>
    {receipt.itemCount > 0 && <ItemDetails receipt={receipt} />}
  </li>;
}

export function ReceiptHistory({ state, categories, edit, remove, busy, review }) {
  const [pending, setPending] = useState(null);
  const [photo, view] = useState(null);
  const { receipts, filtered, canExport, exportCsv } = state;
  return <div className="panel receipt-history">
    <div className="row history-head">
      <h2 className="section-title">Receipt history</h2>
      <button id="receipt-export" className="secondary" title="Export receipts matching these filters"
        disabled={!canExport} onClick={exportCsv}><Icon name="download" />Export CSV</button>
    </div>
    <Filters state={state} categories={categories} />
    <ul id="receipt-list" className="record-list" aria-label="Receipts">
      {receipts?.map(receipt => <ReceiptRow key={receipt.id} receipt={receipt}
        busy={busy} edit={edit} remove={setPending} view={view} />)}
      {receipts?.length === 0 && <li className="empty">{filtered ? 'No receipts match these filters.' : 'No receipts yet.'}</li>}
    </ul>
    {pending && <ConfirmDelete type="receipt" title="Delete this receipt?"
      details={[pending.merchant, pending.purchaseDate, money.format(pending.totalCents / 100)].join(' · ') +
        (pending.hasImage ? '. The attached file will also be deleted.' : '')}
      onClose={() => setPending(null)} onDelete={() => remove(pending.id)} />}
    {photo && <Attachment receipt={photo} close={() => view(null)} review={review} />}
  </div>;
}
