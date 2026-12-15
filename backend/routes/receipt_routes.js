import { one, transaction } from '../../db/database.js';
import { cleanText, HttpError, json, readJson } from '../server/http_helpers.js';
import { requireUser } from './authentication_routes.js';
import { readReceiptSubmission, saveAttachment } from './attachment_routes.js';

const receiptFields = `
  SELECT r.id, r.merchant, to_char(r.purchase_date, 'YYYY-MM-DD') AS "purchaseDate",
         r.total_cents AS "totalCents", r.category_id AS "categoryId", c.name AS "categoryName", c.color AS "categoryColor",
         (f.receipt_id IS NOT NULL)::int AS "hasImage", f.mime_type AS "attachmentType",
         (SELECT count(*)::int FROM receipt_items item WHERE item.receipt_id = r.id) AS "itemCount"
  FROM receipts r
  LEFT JOIN receipt_files f ON f.receipt_id = r.id
  LEFT JOIN categories c ON c.id = r.category_id AND c.user_id = r.user_id
  WHERE r.user_id = $1
`;

function positiveId(value) {
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value > 0 && value <= 2147483647 ? value : null;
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
  if (search.includes('\0')) throw new HttpError(400, 'Enter a valid merchant name.');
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
      AND r.purchase_date BETWEEN $2 AND $3
      AND strpos(lower(r.merchant), lower($4)) > 0 AND ($5::integer IS NULL OR r.category_id = $5)`,
    values: [userId, from || '1000-01-01', to || '9999-12-31', search, categoryId],
  };
}

async function receiptData(db, userId, input) {
  const merchant = cleanText(input.merchant, 120, 'Merchant');
  const date = purchaseDate(input.purchaseDate);

  const cents = amountInCents(input.amount);
  if (!cents) throw new HttpError(400, 'Enter a positive amount with up to two decimal places.');

  let categoryId = null;
  if (input.categoryId != null && input.categoryId !== '') {
    categoryId = positiveId(input.categoryId);
    const ownCategory = categoryId &&
      await one(db, 'SELECT id FROM categories WHERE user_id = $1 AND id = $2 FOR KEY SHARE', [userId, categoryId]);
    if (!ownCategory) throw new HttpError(400, 'Choose one of your categories.');
  }
  return [merchant, date, cents, categoryId];
}

export async function receiptsRoute(db, req, res, recognize) {
  const user = await requireUser(db, req);
  const { id } = req.params;
  if (req.method === 'GET' && !id) {
    const { sql, values } = filteredReceipts(user.id, req.query);
    const { rows: receipts } = await db.query(sql + ' ORDER BY r.purchase_date DESC, r.id DESC', values);
    return json(res, 200, { receipts });
  }
  if (req.method === 'GET' && id) {
    const receipt = await one(db, receiptFields + ' AND r.id = $2', [user.id, id]);
    if (!receipt) throw new HttpError(404, 'Receipt not found.');
    const { rows } = await db.query(`
      SELECT name, quantity, unit_price_cents AS "unitPriceCents"
      FROM receipt_items WHERE receipt_id = $1 ORDER BY position
    `, [id]);
    receipt.items = rows;
    return json(res, 200, { receipt });
  }
  if (req.method === 'DELETE' && id) {
    const result = await db.query('DELETE FROM receipts WHERE user_id = $1 AND id = $2', [user.id, id]);
    if (!result.rowCount) throw new HttpError(404, 'Receipt not found.');
    return json(res, 200, { ok: true });
  }

  const isCreate = req.method === 'POST' && !id;
  const isEdit = req.method === 'PUT' && id;
  if (!isCreate && !isEdit) throw new HttpError(404, 'Receipt endpoint not found.');
  const { data, attachment } = isCreate && req.headers['content-type']?.startsWith('multipart/form-data')
    ? await readReceiptSubmission(req, recognize)
    : { data: await readJson(req, 65_536) };
  await requireUser(db, req);
  const items = data.items === undefined ? null : validateItems(data.items);
  const receipt = await transaction(db, async client => {
    const values = await receiptData(client, user.id, data);
    const saved = isCreate
      ? await one(client, `INSERT INTO receipts (user_id, merchant, purchase_date, total_cents, category_id)
          VALUES ($1, $2, $3, $4, $5) RETURNING id`, [user.id, ...values])
      : await one(client, `UPDATE receipts SET merchant = $1, purchase_date = $2, total_cents = $3, category_id = $4
          WHERE user_id = $5 AND id = $6 RETURNING id`, [...values, user.id, id]);
    if (!saved) throw new HttpError(404, 'Receipt not found.');
    if (attachment) await saveAttachment(client, user.id, saved.id, attachment);
    if (items !== null) {
      await client.query('DELETE FROM receipt_items WHERE receipt_id = $1', [saved.id]);
      if (items.length) {
        await client.query(`
          INSERT INTO receipt_items (receipt_id, position, name, quantity, unit_price_cents)
          SELECT $1, ordinality - 1, name, quantity, price
          FROM unnest($2::text[], $3::int[], $4::int[]) WITH ORDINALITY AS item(name, quantity, price, ordinality)
        `, [saved.id, items.map(item => item.name), items.map(item => item.quantity), items.map(item => item.unitPriceCents)]);
      }
    }
    return saved;
  });
  return json(res, isCreate ? 201 : 200, { receipt });
}
