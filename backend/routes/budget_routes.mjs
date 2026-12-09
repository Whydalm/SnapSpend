import { transaction } from '../../db/database.mjs';
import { HttpError, json, readJson } from '../http_helpers.mjs';
import { requireUser } from './auth_routes.mjs';

export function readBudgetAllocations(db, userId) {
  return db.prepare(`
    SELECT a.category_id AS categoryId, c.name, a.limit_cents AS limitCents
    FROM budget_allocations a
    JOIN categories c ON c.user_id = a.user_id AND c.id = a.category_id
    WHERE a.user_id = ?
    ORDER BY c.name
  `).all(userId);
}

export async function budgetRoute(db, req, res) {
  const user = requireUser(db, req);
  if (req.method === 'DELETE') {
    db.prepare('DELETE FROM budgets WHERE user_id = ?').run(user.id);
    return json(res, 200, { budgetCents: null, allocations: [] });
  }
  if (req.method !== 'PUT') throw new HttpError(405, 'Use PUT or DELETE for the monthly budget.');

  const { budgetCents, allocations } = await readJson(req);
  requireUser(db, req);
  if (!Number.isInteger(budgetCents) || budgetCents <= 0 || budgetCents > 999999999) {
    throw new HttpError(400, 'Enter a positive monthly limit with up to two decimal places.');
  }
  const saved = transaction(db, () => {
    const plan = allocations === undefined ? readBudgetAllocations(db, user.id) : allocations;
    if (!Array.isArray(plan)) throw new HttpError(400, 'Enter a valid category plan.');
    const ownCategory = db.prepare('SELECT id FROM categories WHERE user_id = ? AND id = ?');
    const seen = new Set();
    let plannedTotal = 0;
    for (const item of plan) {
      const { categoryId, limitCents } = item ?? {};
      if (!Number.isSafeInteger(categoryId) || seen.has(categoryId) || !ownCategory.get(user.id, categoryId)) {
        throw new HttpError(400, 'Choose each of your budget categories once.');
      }
      if (!Number.isInteger(limitCents) || limitCents <= 0 || limitCents > 999999999) {
        throw new HttpError(400, 'Enter a positive amount for each selected category.');
      }
      seen.add(categoryId);
      plannedTotal += limitCents;
    }
    if (plannedTotal > budgetCents) throw new HttpError(400, 'The monthly limit must cover the amounts planned by category.');
    db.prepare(`
      INSERT INTO budgets (user_id, limit_cents) VALUES (?, ?)
      ON CONFLICT(user_id) DO UPDATE SET limit_cents = excluded.limit_cents
    `).run(user.id, budgetCents);
    if (allocations === undefined) return plan;

    db.prepare('DELETE FROM budget_allocations WHERE user_id = ?').run(user.id);
    const insert = db.prepare('INSERT INTO budget_allocations (user_id, category_id, limit_cents) VALUES (?, ?, ?)');
    for (const { categoryId, limitCents } of plan) insert.run(user.id, categoryId, limitCents);
    return readBudgetAllocations(db, user.id);
  });
  return json(res, 200, { budgetCents, allocations: saved });
}
