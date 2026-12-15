import { one } from '../../db/database.js';
import { HttpError, json } from '../server/http_helpers.js';
import { suggestReceiptFields } from '../ocr/receipt_field_parser.js';
import { suggestReceiptItems } from '../ocr/receipt_item_parser.js';
import { requireUser } from './authentication_routes.js';
import { readAttachment } from './attachment_routes.js';

async function savedFile(db, userId, receiptId) {
  const file = await one(db, `
    SELECT f.mime_type, f.file_bytes
    FROM receipts r LEFT JOIN receipt_files f ON f.receipt_id = r.id
    WHERE r.user_id = $1 AND r.id = $2
  `, [userId, receiptId]);
  if (!file) throw new HttpError(404, 'Receipt not found.');
  return file;
}

export async function receiptScanRoute(db, req, res, receiptId, recognize) {
  const user = await requireUser(db, req);
  if (req.method !== 'POST') throw new HttpError(405, 'Use POST to scan a receipt.');
  let file;
  if (receiptId) {
    const saved = await savedFile(db, user.id, receiptId);
    if (!saved.file_bytes) throw new HttpError(400, 'Attach a file before scanning this receipt.');
    file = { type: saved.mime_type, bytes: Buffer.from(saved.file_bytes) };
  } else {
    file = await readAttachment(req);
  }
  const result = await recognize(file.bytes, file.type);
  await requireUser(db, req);
  if (receiptId) {
    const current = await savedFile(db, user.id, receiptId);
    if (!current.file_bytes || !file.bytes.equals(current.file_bytes)) {
      throw new HttpError(409, 'The file changed while scanning. Scan the current file again.');
    }
  }
  let text = result.text || result.supplementalText || '';
  const fields = suggestReceiptFields(text);
  if (result.supplementalText) {
    const extra = suggestReceiptFields(result.supplementalText);
    fields.amount ??= extra.amount;
    fields.purchaseDate ??= extra.purchaseDate;
  }
  const primary = suggestReceiptItems(text);
  const recovered = suggestReceiptItems(result.itemLines ?? '');
  const items = recovered.length > primary.length ? recovered : primary;
  if (items === recovered) text = result.itemLines + '\n\n' + text;
  if (result.confidence < 55 && result.supplementalText) {
    fields.merchant = suggestReceiptFields(result.header ?? '').merchant;
    if (fields.merchant) text = fields.merchant + '\n' + text;
  }
  return json(res, 200, { text, confidence: result.confidence, fields, items });
}
