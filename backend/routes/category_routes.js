import { one, transaction } from '../../db/database.js';
import { cleanText, HttpError, json, readJson } from '../server/http_helpers.js';
import { requireUser } from './authentication_routes.js';

export async function categoriesRoute(db, req, res) {
  const user = await requireUser(db, req);
  const { id } = req.params;
  if (req.method === 'GET' && !id) {
    const { rows: categories } = await db.query(
      'SELECT id, name, color FROM categories WHERE user_id = $1 ORDER BY lower(name), id', [user.id]);
    return json(res, 200, { categories });
  }

  if (req.method === 'DELETE' && id) {
    await transaction(db, async client => {
      const category = await one(client, 'SELECT id FROM categories WHERE user_id = $1 AND id = $2 FOR UPDATE', [user.id, id]);
      if (!category) throw new HttpError(404, 'Category not found.');
      await client.query('UPDATE receipts SET category_id = NULL WHERE user_id = $1 AND category_id = $2', [user.id, id]);
      await client.query('DELETE FROM categories WHERE user_id = $1 AND id = $2', [user.id, id]);
    });
    return json(res, 200, { ok: true });
  }

  const isCreate = req.method === 'POST' && !id;
  const isEdit = req.method === 'PUT' && id;
  if (!isCreate && !isEdit) throw new HttpError(404, 'Category endpoint not found.');

  const body = await readJson(req);
  await requireUser(db, req);
  const name = cleanText(body.name, 40, 'Category name');
  const color = typeof body.color === 'string' ? body.color.toLowerCase() : '';
  if (!/^#[a-f0-9]{6}$/.test(color)) throw new HttpError(400, 'Choose a valid category color.');

  try {
    const category = isCreate
      ? await one(db, 'INSERT INTO categories (user_id, name, color) VALUES ($1, $2, $3) RETURNING id, name, color',
        [user.id, name, color])
      : await one(db, 'UPDATE categories SET name = $1, color = $2 WHERE user_id = $3 AND id = $4 RETURNING id, name, color',
        [name, color, user.id, id]);
    if (!category) throw new HttpError(404, 'Category not found.');
    return json(res, isCreate ? 201 : 200, { category });
  } catch (error) {
    if (error.code === '23505') throw new HttpError(409, 'This category name is already in use.');
    throw error;
  }
}
