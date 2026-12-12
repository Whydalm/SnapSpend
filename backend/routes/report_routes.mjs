import { HttpError, json } from '../http_helpers.mjs';
import { requireUser } from './auth_routes.mjs';
import { readBudgetAllocations } from './budget_routes.mjs';
import { filteredReceipts } from './receipt_routes.mjs';

function csvText(value) {
  const prefix = /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]/u.test(value) ? "'" : '';
  return '"' + prefix + value.replaceAll('"', '""') + '"';
}

function cad(cents) {
  return (cents / 100).toFixed(2);
}

export function exportRoute(db, req, res, url) {
  if (req.method !== 'GET') throw new HttpError(404, 'Report endpoint not found.');
  const user = requireUser(db, req);
  const { sql, values } = filteredReceipts(user.id, url.searchParams);
  const rows = db.prepare(`
    SELECT r.id, r.purchaseDate, r.merchant, r.categoryName, r.totalCents,
           i.name, i.quantity, i.unit_price_cents AS unitPriceCents
    FROM (${sql}) r
    LEFT JOIN receipt_items i ON i.receipt_id = r.id
    ORDER BY r.purchaseDate DESC, r.id DESC, i.position
  `).iterate(...values);

  let csv = '\uFEFFReceipt ID,Purchase date,Merchant,Category,Receipt total (CAD),Item,Quantity,Unit price (CAD),Line total (CAD)\r\n';
  let lastReceiptId;
  for (const row of rows) {
    const hasItem = row.name !== null;
    csv += [
      row.id, row.purchaseDate, csvText(row.merchant), csvText(row.categoryName ?? 'Uncategorized'),
      row.id === lastReceiptId ? '' : cad(row.totalCents),
      hasItem ? csvText(row.name) : '', row.quantity ?? '',
      hasItem ? cad(row.unitPriceCents) : '', hasItem ? cad(row.unitPriceCents * row.quantity) : '',
    ].join(',') + '\r\n';
    lastReceiptId = row.id;
  }
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="snapspend-receipts.csv"',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }).end(csv);
}

export function summaryRoute(db, req, res, url) {
  if (req.method !== 'GET') throw new HttpError(404, 'Report endpoint not found.');
  const user = requireUser(db, req);
  const month = url.searchParams.get('month');
  if (!month || !/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(month)) {
    throw new HttpError(400, 'Choose a month in YYYY-MM format.');
  }
  const now = new Date();
  const currentMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  if (month > currentMonth) throw new HttpError(400, 'Report month cannot be in the future.');
  const groups = db.prepare(`
    SELECT c.id AS categoryId, coalesce(c.name, 'Uncategorized') AS name,
           coalesce(c.color, '#64748b') AS color, sum(r.total_cents) AS totalCents,
           count(*) AS receiptCount
    FROM receipts r
    LEFT JOIN categories c ON c.id = r.category_id AND c.user_id = r.user_id
    WHERE r.user_id = ? AND r.purchase_date BETWEEN ? AND ?
    GROUP BY c.id, c.name, c.color
    ORDER BY totalCents DESC, name, c.id
  `).all(user.id, month + '-01', month + '-31');
  const totalCents = groups.reduce((sum, group) => sum + group.totalCents, 0);
  const receiptCount = groups.reduce((sum, group) => sum + group.receiptCount, 0);
  const budget = db.prepare('SELECT limit_cents FROM budgets WHERE user_id = ?').get(user.id);
  const allocations = budget ? readBudgetAllocations(db, user.id) : [];
  const monthsWithSpending = db.prepare(`
    SELECT DISTINCT substr(purchase_date, 1, 7) AS month
    FROM receipts
    WHERE user_id = ? AND purchase_date <= ?
    ORDER BY month
  `).all(user.id, currentMonth + '-31').map(row => row.month);
  return json(res, 200, {
    month, totalCents, receiptCount, groups, monthsWithSpending,
    budgetCents: budget?.limit_cents ?? null, allocations,
  });
}
