import { transaction } from '../../db/database.mjs';
import { cleanText, HttpError, json, readJson } from '../http_helpers.mjs';
import { requireUser } from './auth_routes.mjs';

export async function categoriesRoute(db, req, res, pathname) {
  const user = requireUser(db, req);
  if (req.method === 'GET' && pathname === '/api/categories') {
    const categories = db.prepare(`
      SELECT id, name, color FROM categories WHERE user_id = ? ORDER BY name
    `).all(user.id);
    return json(res, 200, { categories });
  }

  const id = pathname.match(/^\/api\/categories\/([1-9]\d*)$/)?.[1];
  if (req.method === 'DELETE' && id) {
    transaction(db, () => {
      db.prepare('UPDATE receipts SET category_id = NULL WHERE user_id = ? AND category_id = ?').run(user.id, id);
      const deleted = db.prepare('DELETE FROM categories WHERE user_id = ? AND id = ?').run(user.id, id);
      if (!deleted.changes) throw new HttpError(404, 'Category not found.');
    });
    return json(res, 200, { ok: true });
  }

  const isCreate = req.method === 'POST' && pathname === '/api/categories';
  const isEdit = req.method === 'PUT' && id;
  if (!isCreate && !isEdit) throw new HttpError(404, 'Category endpoint not found.');

  const body = await readJson(req);
  requireUser(db, req);
  const name = cleanText(body.name, 40, 'Category name');
  const color = typeof body.color === 'string' ? body.color.toLowerCase() : '';
  if (!/^#[a-f0-9]{6}$/.test(color)) throw new HttpError(400, 'Choose a valid category color.');

  if (isEdit && !db.prepare('SELECT id FROM categories WHERE user_id = ? AND id = ?').get(user.id, id)) {
    throw new HttpError(404, 'Category not found.');
  }
  const duplicate = db.prepare('SELECT id FROM categories WHERE user_id = ? AND name = ?').get(user.id, name);
  if (duplicate && String(duplicate.id) !== id) {
    throw new HttpError(409, 'This category name is already in use.');
  }

  const category = isCreate
    ? db.prepare('INSERT INTO categories (user_id, name, color) VALUES (?, ?, ?) RETURNING id, name, color')
      .get(user.id, name, color)
    : db.prepare('UPDATE categories SET name = ?, color = ? WHERE user_id = ? AND id = ? RETURNING id, name, color')
      .get(name, color, user.id, id);
  return json(res, isCreate ? 201 : 200, { category });
}
