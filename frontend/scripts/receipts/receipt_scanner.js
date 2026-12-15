import { localDate } from '../shared/formatters.js';
import { draftItems } from './receipt_items.js';

export const photoTypes = new Set(['image/jpeg', 'image/png', 'application/pdf']);

export function scanFeedback(scan) {
  const count = scan.items.length;
  const summary = count ? count + (count === 1 ? ' item found. ' : ' items found. ') : '';
  return summary + (scan.confidence < 65
    ? 'Some text was hard to read. Check the names, prices and date before saving.'
    : 'Review the suggested details before saving.');
}

export function validateFile(file) {
  if (!file || !photoTypes.has(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a JPEG, PNG or PDF file up to 5 MiB.');
  }
}

export function makeDraft(receipt, scan, file, current) {
  const fields = scan?.fields ?? {};
  const today = localDate();
  const date = current?.purchaseDate || receipt?.purchaseDate || today;
  const validDate = fields.purchaseDate && fields.purchaseDate <= today;
  const useDate = validDate && (!current || date === today);
  const items = current?.items.length ? current.items : draftItems(receipt?.items ?? []);
  const suggestedItems = !items.length && Boolean(scan?.items.length);
  return {
    id: receipt?.id,
    merchant: current?.merchant || fields.merchant || receipt?.merchant || '',
    purchaseDate: useDate ? fields.purchaseDate : date,
    amount: current?.amount || fields.amount || (receipt ? (receipt.totalCents / 100).toFixed(2) : ''),
    categoryId: current?.categoryId ?? receipt?.categoryId ?? '',
    items: suggestedItems ? draftItems(scan.items) : items,
    file,
    text: scan?.text,
    note: scan?.text ? scanFeedback(scan) + (suggestedItems ? ' Add any missing items.' : '') +
      (validDate ? '' : ' Check the purchase date. The scan could not confirm it.') : '',
  };
}
