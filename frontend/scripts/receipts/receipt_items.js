import { useContext, useRef, useState } from 'react';
import { Workspace } from '../shared/workspace.js';
import { api } from '../shared/api_client.js';
import { money, parseCadCents } from '../shared/formatters.js';

export function draftItems(items) {
  return items.map(({ name, quantity, unitPriceCents }) => ({
    name, quantity, unitPrice: (unitPriceCents / 100).toFixed(2),
  }));
}

export function ItemsEditor({ items, update }) {
  const list = useRef(null);
  const add = useRef(null);
  const subtotal = items.reduce((total, { quantity, unitPrice }) => {
    const cents = parseCadCents(unitPrice);
    return cents === null || !/^[1-9][0-9]{0,3}$/.test(quantity) ? NaN : total + cents * quantity;
  }, 0);

  function change(index, field, value) {
    update(items.map((item, i) => i === index ? { ...item, [field]: value } : item));
  }

  function remove(index) {
    update(items.filter((_, i) => i !== index));
    const next = Math.min(index, items.length - 2);
    if (next < 0) add.current.focus();
    else list.current.children[next].querySelector('input').focus();
  }

  return <section className="receipt-items-editor fields" aria-labelledby="receipt-items-title">
    <div className="row">
      <h3 id="receipt-items-title">Receipt items <span className="muted">(optional)</span></h3>
      <button id="receipt-item-add" ref={add} className="secondary" type="button" disabled={items.length >= 50}
        onClick={() => update([...items, { name: '', quantity: 1, unitPrice: '' }])}>Add item</button>
    </div>
    <div id="receipt-item-fields" className="fields" ref={list}>
      {items.map((item, i) => <div className="receipt-item-fields" key={i}>
        <label>Item name <input data-item-name="" maxLength="120" required value={item.name}
          autoFocus={!item.name} onChange={e => change(i, 'name', e.target.value)} /></label>
        <label>Quantity <input data-item-quantity="" inputMode="numeric" pattern="[1-9][0-9]{0,3}" maxLength="4"
          required value={item.quantity} onChange={e => change(i, 'quantity', e.target.value)} /></label>
        <label>Unit price (CAD) <input data-item-price="" inputMode="decimal" pattern="[0-9]{1,7}(\.[0-9]{1,2})?"
          maxLength="10" placeholder="0.00" required value={item.unitPrice} onChange={e => change(i, 'unitPrice', e.target.value)} /></label>
        <button type="button" className="secondary" onClick={() => remove(i)}>Remove item</button>
      </div>)}
    </div>
    {items.length > 0 && Number.isFinite(subtotal) &&
      <p id="receipt-items-subtotal" className="muted amount">Items subtotal: {money.format(subtotal / 100)}</p>}
  </section>;
}

export function ItemDetails({ receipt }) {
  const { signal, onError } = useContext(Workspace);
  const [items, setItems] = useState(null);
  const [message, setMessage] = useState('');
  async function open(event) {
    if (!event.currentTarget.open || items || message === 'Loading items…') return;
    setMessage('Loading items…');
    try {
      const result = await api('/receipts/' + receipt.id, { signal });
      setItems(result.receipt.items);
      setMessage(result.receipt.items.length ? '' : 'No items in this receipt.');
    } catch (error) {
      onError(error, text => setMessage(text + ' Close and reopen to retry.'));
    }
  }
  return <details className="receipt-items-view" onToggle={open}>
    <summary>View items ({receipt.itemCount})</summary>
    <div className="receipt-items-content" aria-live="polite">
      {message}
      {items?.length > 0 && <>
        <ul className="record-list">
          {items.map(({ name, quantity, unitPriceCents }, i) => <li key={i} className="row">
            <div className="receipt-item-name"><strong>{name}</strong>
              <div className="muted">{quantity} × {money.format(unitPriceCents / 100)}</div>
            </div>
            <span className="amount">{money.format(quantity * unitPriceCents / 100)}</span>
          </li>)}
        </ul>
        <p className="amount">Items subtotal: {money.format(items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0) / 100)}</p>
      </>}
    </div>
  </details>;
}
