import { HttpError, json, readJson } from '../server/http_helpers.js';
import { requireUser } from './authentication_routes.js';

export async function budgetRoute(db, req, res) {
  const user = await requireUser(db, req);
  if (req.method === 'DELETE') {
    await db.query('DELETE FROM budgets WHERE user_id = $1', [user.id]);
    return json(res, 200, { budgetCents: null });
  }
  if (req.method !== 'PUT') throw new HttpError(405, 'Use PUT or DELETE for the monthly budget.');

  const { budgetCents } = await readJson(req);
  await requireUser(db, req);
  if (!Number.isInteger(budgetCents) || budgetCents <= 0 || budgetCents > 999999999) {
    throw new HttpError(400, 'Enter a positive monthly limit with up to two decimal places.');
  }
  await db.query(`
    INSERT INTO budgets (user_id, limit_cents) VALUES ($1, $2)
    ON CONFLICT(user_id) DO UPDATE SET limit_cents = excluded.limit_cents
  `, [user.id, budgetCents]);
  return json(res, 200, { budgetCents });
}
