import { one } from '../../db/database.js';
import { HttpError, json, parseJson, readBody } from '../server/http_helpers.js';
import { requireUser } from './authentication_routes.js';

const maxBytes = 5 * 1024 * 1024;
const signatures = new Map([
  ['image/jpeg', Buffer.from('ffd8ff', 'hex')],
  ['image/png', Buffer.from('89504e470d0a1a0a', 'hex')],
  ['application/pdf', Buffer.from('%PDF-')],
]);

function attachmentFile(type, bytes) {
  const signature = signatures.get(type);
  if (!signature) throw new HttpError(415, 'Choose a JPEG, PNG or PDF file.');
  if (bytes.length > maxBytes) throw new HttpError(413, 'Choose a file up to 5 MiB.');
  if (bytes.length <= signature.length || !bytes.subarray(0, signature.length).equals(signature)) {
    throw new HttpError(400, 'The file does not match its format.');
  }
  return { type, bytes };
}

export async function readAttachment(req) {
  const type = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
  return attachmentFile(type, await readBody(req, maxBytes));
}

async function prepareAttachment(file, recognize) {
  if (file.type === 'application/pdf') {
    const { preview } = await recognize(file.bytes, file.type, true);
    file.preview = Buffer.from(preview, 'base64');
  }
  return file;
}

export async function readReceiptSubmission(req, recognize) {
  const bytes = await readBody(req, maxBytes + 70_000);
  let form;
  try {
    form = await new Response(bytes, { headers: { 'Content-Type': req.headers['content-type'] } }).formData();
  } catch {
    throw new HttpError(400, 'Invalid receipt upload.');
  }
  const file = form.get('file');
  const fields = form.get('receipt');
  if (!(file instanceof File) || typeof fields !== 'string' || Buffer.byteLength(fields) > 65_536) {
    throw new HttpError(400, 'Choose a file and enter the receipt details.');
  }
  const data = parseJson(fields);
  const attachment = attachmentFile(file.type, Buffer.from(await file.arrayBuffer()));
  return { data, attachment: await prepareAttachment(attachment, recognize) };
}

export async function saveAttachment(db, userId, receiptId, { type, bytes, preview }) {
  const result = await db.query(`
    INSERT INTO receipt_files (receipt_id, mime_type, file_bytes, preview)
    SELECT id, $1, $2, $3 FROM receipts WHERE user_id = $4 AND id = $5
    ON CONFLICT(receipt_id) DO UPDATE
      SET mime_type = excluded.mime_type, file_bytes = excluded.file_bytes, preview = excluded.preview
  `, [type, bytes, preview ?? null, userId, receiptId]);
  if (!result.rowCount) throw new HttpError(404, 'Receipt not found.');
}

export async function receiptImageRoute(db, req, res, recognize) {
  const { id: userId } = await requireUser(db, req);
  const receiptId = req.params.id;
  const ownReceipt = await one(db, 'SELECT id FROM receipts WHERE user_id = $1 AND id = $2', [userId, receiptId]);
  if (!ownReceipt) throw new HttpError(404, 'Receipt not found.');

  if (req.method === 'GET') {
    const preview = req.query.get('preview') === '1';
    const file = await one(db, `
      SELECT mime_type, CASE WHEN $1 THEN preview ELSE file_bytes END AS bytes
      FROM receipt_files WHERE receipt_id = $2
    `, [preview, receiptId]);
    if (!file?.bytes) throw new HttpError(404, 'Receipt file not found.');
    const type = preview ? 'image/jpeg' : file.mime_type;
    if (type === 'application/pdf') res.setHeader('Content-Disposition', 'attachment; filename="receipt.pdf"');
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': file.bytes.length,
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    }).end(file.bytes);
    return;
  }

  if (req.method === 'DELETE') {
    await db.query('DELETE FROM receipt_files WHERE receipt_id = $1', [receiptId]);
    return json(res, 200, { ok: true });
  }

  if (req.method !== 'PUT') throw new HttpError(405, 'Use GET, PUT or DELETE for a receipt file.');
  const file = await prepareAttachment(await readAttachment(req), recognize);
  await requireUser(db, req);
  await saveAttachment(db, userId, receiptId, file);
  return json(res, 200, { ok: true });
}
