import { HttpError, json } from '../server/http_helpers.js';
import { requireUser } from './authentication_routes.js';
import { filteredReceipts } from './receipt_routes.js';
import { buildReceiptCsv } from '../reports/csv_export.js';
import { monthlySummary } from '../reports/monthly_summary.js';

export async function exportRoute(db, req, res) {
  const user = await requireUser(db, req);
  const csv = await buildReceiptCsv(db, filteredReceipts(user.id, req.query));
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="snapspend-receipts.csv"',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }).end(csv);
}

export async function summaryRoute(db, req, res) {
  const user = await requireUser(db, req);
  const month = req.query.get('month');
  if (typeof month !== 'string' || !/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(month)) {
    throw new HttpError(400, 'Choose a month in YYYY-MM format.');
  }
  const now = new Date();
  const currentMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  if (month > currentMonth) throw new HttpError(400, 'Report month cannot be in the future.');
  return json(res, 200, await monthlySummary(db, user.id, month, currentMonth));
}
