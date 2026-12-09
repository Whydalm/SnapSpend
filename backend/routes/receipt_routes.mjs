import { cleanText, HttpError, json, readJson } from '../http_helpers.mjs';
import { requireUser } from './auth_routes.mjs';
import { receiptImageRoute } from './receipt_image_routes.mjs';

const receiptFields = `
  SELECT r.id, r.merchant, r.purchase_date AS purchaseDate,
         r.total_cents AS totalCents, r.category_id AS categoryId, c.name AS categoryName, c.color AS categoryColor,
         EXISTS(SELECT 1 FROM receipt_images i WHERE i.receipt_id = r.id) AS hasImage
  FROM receipts r
  LEFT JOIN categories c ON c.id = r.category_id AND c.user_id = r.user_id
  WHERE r.user_id = ?
`;

function positiveId(value) {
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function receiptData(db, userId, input) {
  const merchant = cleanText(input.merchant, 120, 'Merchant');
  const date = typeof input.purchaseDate === 'string' ? input.purchaseDate : '';
  const parsedDate = new Date(date + 'T00:00:00Z');
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== date) {
    throw new HttpError(400, 'Enter a valid purchase date.');
  }
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  if (parsedDate.getTime() > today) throw new HttpError(400, 'Purchase date cannot be in the future.');

  const amount = typeof input.amount === 'string' && /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(input.amount.trim());
  const cents = amount ? Number(amount[1]) * 100 + Number((amount[2] || '').padEnd(2, '0')) : 0;
  if (!cents) throw new HttpError(400, 'Enter a positive amount with up to two decimal places.');

  let categoryId = null;
  if (input.categoryId != null && input.categoryId !== '') {
    categoryId = positiveId(input.categoryId);
    const ownCategory = categoryId &&
      db.prepare('SELECT id FROM categories WHERE user_id = ? AND id = ?').get(userId, categoryId);
    if (!ownCategory) throw new HttpError(400, 'Choose one of your categories.');
  }
  return [merchant, date, cents, categoryId];
}

export async function receiptsRoute(db, req, res, url) {
  const user = requireUser(db, req);
  const { pathname, searchParams } = url;
  const root = '/api/receipts';
  const id = positiveId(pathname.match(/^\/api\/receipts\/(\d+)$/)?.[1]);
  const imageId = positiveId(pathname.match(/^\/api\/receipts\/(\d+)\/image$/)?.[1]);

  if (imageId) return receiptImageRoute(db, req, res, user.id, imageId);
  if (req.method === 'GET' && pathname === root) {
    const search = (searchParams.get('search') ?? '').trim().slice(0, 120);
    const category = searchParams.get('category');
    const categoryId = positiveId(category);
    if (category && !categoryId) throw new HttpError(400, 'Choose a valid category filter.');
    const receipts = db.prepare(`
      ${receiptFields}
        AND instr(lower(r.merchant), lower(?)) > 0 AND (? IS NULL OR r.category_id = ?)
      ORDER BY r.purchase_date DESC, r.id DESC
    `).all(user.id, search, categoryId, categoryId);
    return json(res, 200, { receipts });
  }
  if (req.method === 'GET' && id) {
    const receipt = db.prepare(receiptFields + ' AND r.id = ?').get(user.id, id);
    if (!receipt) throw new HttpError(404, 'Receipt not found.');
    return json(res, 200, { receipt });
  }
  if (req.method === 'DELETE' && id) {
    const result = db.prepare('DELETE FROM receipts WHERE user_id = ? AND id = ?').run(user.id, id);
    if (!result.changes) throw new HttpError(404, 'Receipt not found.');
    return json(res, 200, { ok: true });
  }

  const isCreate = req.method === 'POST' && pathname === root;
  const isEdit = req.method === 'PUT' && id;
  if (!isCreate && !isEdit) throw new HttpError(404, 'Receipt endpoint not found.');
  const data = await readJson(req);
  requireUser(db, req);
  const values = receiptData(db, user.id, data);
  const receipt = isCreate
    ? db.prepare(`INSERT INTO receipts (user_id, merchant, purchase_date, total_cents, category_id)
        VALUES (?, ?, ?, ?, ?) RETURNING id`).get(user.id, ...values)
    : db.prepare(`UPDATE receipts SET merchant = ?, purchase_date = ?, total_cents = ?, category_id = ?
        WHERE user_id = ? AND id = ? RETURNING id`).get(...values, user.id, id);
  if (!receipt) throw new HttpError(404, 'Receipt not found.');
  return json(res, isCreate ? 201 : 200, { receipt });
}
