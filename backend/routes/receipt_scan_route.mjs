import { HttpError, json } from '../http_helpers.mjs';
import { suggestReceiptFields } from '../ocr/receipt_fields.mjs';
import { requireUser } from './auth_routes.mjs';

export async function receiptScanRoute(db, req, res, receiptId, recognize) {
  const user = requireUser(db, req);
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to scan a receipt photo.');

  const findImage = db.prepare(`
    SELECT i.image_bytes
    FROM receipts r LEFT JOIN receipt_images i ON i.receipt_id = r.id
    WHERE r.user_id = ? AND r.id = ?
  `);
  const receipt = findImage.get(user.id, receiptId);
  if (!receipt) throw new HttpError(404, 'Receipt not found.');
  if (!receipt.image_bytes) throw new HttpError(400, 'Attach a photo before scanning this receipt.');
  const image = Buffer.from(receipt.image_bytes);
  const result = await recognize(image);

  requireUser(db, req);
  const current = findImage.get(user.id, receiptId);
  if (!current) throw new HttpError(404, 'Receipt not found.');
  if (!current.image_bytes || !image.equals(Buffer.from(current.image_bytes))) {
    throw new HttpError(409, 'The photo changed while scanning. Scan the current photo again.');
  }
  return json(res, 200, { ...result, fields: suggestReceiptFields(result.text) });
}
