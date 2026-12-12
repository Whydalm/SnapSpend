import { transaction } from '../../db/database.mjs';
import { cleanText, HttpError, json, readJson } from '../http_helpers.mjs';
import { requireUser } from './auth_routes.mjs';
import { receiptImageRoute } from './receipt_image_routes.mjs';

const receiptFields = `
  SELECT r.id, r.merchant, r.purchase_date AS purchaseDate,
         r.total_cents AS totalCents, r.category_id AS categoryId, c.name AS categoryName, c.color AS categoryColor,
         EXISTS(SELECT 1 FROM receipt_images i WHERE i.receipt_id = r.id) AS hasImage,
         (SELECT count(*) FROM receipt_items item WHERE item.receipt_id = r.id) AS itemCount
  FROM receipts r
  LEFT JOIN categories c ON c.id = r.category_id AND c.user_id = r.user_id
  WHERE r.user_id = ?
`;

function positiveId(value) {
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function amountInCents(value) {
  const match = typeof value === 'string' && /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}

function validateItems(items) {
  if (!Array.isArray(items) || items.length > 50) {
    throw new HttpError(400, 'A receipt can contain up to 50 items.');
  }
  return items.map((item, index) => {
    const label = 'Item ' + (index + 1);
    const name = cleanText(item?.name, 120, label + ' name');
    if (name.includes('\0')) throw new HttpError(400, label + ' needs a valid name.');
    const quantity = item.quantity;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
      throw new HttpError(400, label + ' quantity must be a whole number from 1 to 9,999.');
    }
    const unitPriceCents = amountInCents(item.unitPrice);
    if (unitPriceCents === null) {
      throw new HttpError(400, label + ' needs a unit price with up to two decimal places.');
    }
    return { name, quantity, unitPriceCents };
  });
}

function purchaseDate(value) {
  const date = typeof value === 'string' ? value : '';
  const parsedDate = new Date(date + 'T00:00:00Z');
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== date) {
    throw new HttpError(400, 'Enter a valid purchase date.');
  }
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  if (parsedDate.getTime() > today) throw new HttpError(400, 'Purchase date cannot be in the future.');
  return date;
}

export function filteredReceipts(userId, searchParams) {
  const search = (searchParams.get('search') ?? '').trim().slice(0, 120);
  const category = searchParams.get('category');
  const categoryId = positiveId(category);
  if (category && !categoryId) throw new HttpError(400, 'Choose a valid category filter.');
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  if (from) purchaseDate(from);
  if (to) purchaseDate(to);
  if (from && to && from > to) throw new HttpError(400, 'The start date must be on or before the end date.');
  return {
    sql: `${receiptFields}
      AND r.purchase_date BETWEEN ? AND ?
      AND instr(lower(r.merchant), lower(?)) > 0 AND (? IS NULL OR r.category_id = ?)`,
    values: [userId, from || '1000-01-01', to || '9999-12-31', search, categoryId, categoryId],
  };
}

function receiptData(db, userId, input) {
  const merchant = cleanText(input.merchant, 120, 'Merchant');
  const date = purchaseDate(input.purchaseDate);

  const cents = amountInCents(input.amount);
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
    const { sql, values } = filteredReceipts(user.id, searchParams);
    const receipts = db.prepare(sql + ' ORDER BY r.purchase_date DESC, r.id DESC').all(...values);
    return json(res, 200, { receipts });
  }
  if (req.method === 'GET' && id) {
    const receipt = db.prepare(receiptFields + ' AND r.id = ?').get(user.id, id);
    if (!receipt) throw new HttpError(404, 'Receipt not found.');
    receipt.items = db.prepare(`
      SELECT name, quantity, unit_price_cents AS unitPriceCents
      FROM receipt_items WHERE receipt_id = ? ORDER BY position
    `).all(id);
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
  const data = await readJson(req, 65_536);
  requireUser(db, req);
  const items = data.items === undefined ? null : validateItems(data.items);
  const receipt = transaction(db, () => {
    const values = receiptData(db, user.id, data);
    const saved = isCreate
      ? db.prepare(`INSERT INTO receipts (user_id, merchant, purchase_date, total_cents, category_id)
          VALUES (?, ?, ?, ?, ?) RETURNING id`).get(user.id, ...values)
      : db.prepare(`UPDATE receipts SET merchant = ?, purchase_date = ?, total_cents = ?, category_id = ?
          WHERE user_id = ? AND id = ? RETURNING id`).get(...values, user.id, id);
    if (!saved) throw new HttpError(404, 'Receipt not found.');
    if (items !== null) {
      db.prepare('DELETE FROM receipt_items WHERE receipt_id = ?').run(saved.id);
      const insert = db.prepare(`
        INSERT INTO receipt_items (receipt_id, position, name, quantity, unit_price_cents)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const [position, item] of items.entries()) {
        insert.run(saved.id, position, item.name, item.quantity, item.unitPriceCents);
      }
    }
    return saved;
  });
  return json(res, isCreate ? 201 : 200, { receipt });
}
