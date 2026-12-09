import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestReceiptFields } from '../backend/ocr/receipt_fields.mjs';

test('suggestions prefer a labeled purchase date and the grand total', () => {
  const text = [
    'SALES RECEIPT', '123 MAIN ST', 'CAMPUS MARKET',
    'Purchase date: Dec 7, 2026', 'Expires 2030-01-01',
    'SUBTOTAL 1098.60', 'TOTAL 1200.00', 'GRAND TOTAL',
    'CAD $1,248.50', 'CASH 1300.00', 'CHANGE 51.50',
  ].join('\n');
  assert.deepEqual(suggestReceiptFields(text), {
    merchant: 'CAMPUS MARKET', purchaseDate: '2026-12-07', amount: '1248.50',
  });
});

test('ambiguous dates and conflicting totals are left for the user', () => {
  const text = 'Bookshop\nDate: 07/12/2026\nSUBTOTAL 5.00\nTOTAL 6.00\nTOTAL 7.00';
  assert.deepEqual(suggestReceiptFields(text), { merchant: 'Bookshop', purchaseDate: null, amount: null });
  assert.equal(suggestReceiptFields('Bookshop\n13/12/2026\nTOTAL 6.00').purchaseDate, '2026-12-13');
  assert.equal(suggestReceiptFields('Bookshop\n2026-02-30\nTOTAL 6.00').purchaseDate, null);
});

test('subtotal, card payment, invalid total, and foreign currency do not become the CAD total', () => {
  for (const line of ['SUBTOTAL 8.48', 'VISA 8.48', 'TOTAL 0.00', 'TOTAL 8.48 USD']) {
    assert.equal(suggestReceiptFields('Bookshop\n' + line).amount, null, line);
  }
  assert.deepEqual(suggestReceiptFields('Date: 07/12/2026 10:00 AM\nTHANK YOU'), {
    merchant: null, purchaseDate: null, amount: null,
  });
});
