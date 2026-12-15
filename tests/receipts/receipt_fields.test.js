import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestReceiptFields } from '../../backend/ocr/receipt_field_parser.js';
import { reconstructItemLines, restoreItemPrices, suggestReceiptItems } from '../../backend/ocr/receipt_item_parser.js';

test('noisy line items and quantities are recovered only with complete prices', () => {
  const text = ['Market', 'Tea 2 @ 3.25 6.50', '3 x Bagel $6.00', 'Bread 2 @ 2.00 3.99',
    '123456789012 MILK $4.50', 'CARROTS 628915409190 $2 44/4', 'ORANGE 012345678910 $3.2',
    'Noodles 880104301409 unreadable', 'T0TAL $26.41', 'Visa 26.41'].join('\n');
  const recovered = restoreItemPrices(text, 'Noodles 880104301409 $6.97');
  assert.deepEqual(suggestReceiptItems(recovered), [
    { name: 'Tea', quantity: 2, unitPriceCents: 325 },
    { name: 'Bagel', quantity: 3, unitPriceCents: 200 },
    { name: 'MILK', quantity: 1, unitPriceCents: 450 },
    { name: 'CARROTS', quantity: 1, unitPriceCents: 244 },
    { name: 'Noodles', quantity: 1, unitPriceCents: 697 },
  ]);
  assert.equal(suggestReceiptFields(text).amount, '26.41');
});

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

test('scanned items match product codes with complete prices on the same row', () => {
  const word = (left, top, width, text) => [5, 1, 1, 1, 1, 1, left, top, width, 12, 90, text].join('\t');
  const layout = [
    word(50, 10, 70, 'CARROTS'), word(135, 10, 100, '123456789012'), word(255, 15, 36, '$2.44'),
    word(50, 40, 62, 'APPLES'), word(135, 40, 100, '123456789013'), word(255, 44, 22, '$4.5'),
  ].join('\n');
  assert.deepEqual(suggestReceiptItems(reconstructItemLines(layout)), [
    { name: 'CARROTS', quantity: 1, unitPriceCents: 244 },
  ]);
  assert.deepEqual(suggestReceiptItems('MARKET\nCARROTS 2.44\nSUBTOTAL 2.44\nVISA 2.77'), [
    { name: 'CARROTS', quantity: 1, unitPriceCents: 244 },
  ]);
  assert.equal(suggestReceiptFields('MARKET\n$2.77 TOTAL PURCHASE').amount, '2.77');
});
