import { HttpError, json, readBody } from '../http_helpers.mjs';
import { requireUser } from './auth_routes.mjs';

const maxImageBytes = 5 * 1024 * 1024;
const signatures = new Map([
  ['image/jpeg', Buffer.from('ffd8ff', 'hex')],
  ['image/png', Buffer.from('89504e470d0a1a0a', 'hex')],
]);

export async function receiptImageRoute(db, req, res, userId, receiptId) {
  const ownReceipt = db.prepare('SELECT id FROM receipts WHERE user_id = ? AND id = ?');
  if (!ownReceipt.get(userId, receiptId)) throw new HttpError(404, 'Receipt not found.');

  if (req.method === 'GET') {
    const image = db.prepare(`
      SELECT i.mime_type, i.image_bytes
      FROM receipt_images i JOIN receipts r ON r.id = i.receipt_id
      WHERE r.user_id = ? AND i.receipt_id = ?
    `).get(userId, receiptId);
    if (!image) throw new HttpError(404, 'This receipt has no image.');
    res.writeHead(200, {
      'Content-Type': image.mime_type,
      'Content-Length': image.image_bytes.length,
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    }).end(image.image_bytes);
    return;
  }

  if (req.method === 'DELETE') {
    db.prepare(`
      DELETE FROM receipt_images
      WHERE receipt_id = (SELECT id FROM receipts WHERE user_id = ? AND id = ?)
    `).run(userId, receiptId);
    return json(res, 200, { ok: true });
  }

  if (req.method !== 'PUT') throw new HttpError(405, 'Use GET, PUT or DELETE for a receipt image.');
  const mimeType = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
  const signature = signatures.get(mimeType);
  if (!signature) throw new HttpError(415, 'Choose a JPEG or PNG image.');

  const image = await readBody(req, maxImageBytes);
  requireUser(db, req);
  if (!image.subarray(0, signature.length).equals(signature) || image.length === signature.length) {
    throw new HttpError(400, 'The file does not match its image format.');
  }
  const result = db.prepare(`
    INSERT INTO receipt_images (receipt_id, mime_type, image_bytes)
    SELECT id, ?, ? FROM receipts WHERE user_id = ? AND id = ?
    ON CONFLICT(receipt_id) DO UPDATE
      SET mime_type = excluded.mime_type, image_bytes = excluded.image_bytes
  `).run(mimeType, image, userId, receiptId);
  if (!result.changes) throw new HttpError(404, 'Receipt not found.');
  return json(res, 200, { ok: true });
}
