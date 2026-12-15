const defaultCategories = [
  ['Food', '#397a56'],
  ['Entertainment', '#783a86'],
  ['Transport', '#326988'],
  ['Shopping', '#b06639'],
  ['Utilities', '#657132'],
  ['Other', '#64748b'],
];

export async function seedCategories(db, userId) {
  await db.query(`
    INSERT INTO categories (user_id, name, color)
    SELECT $1, name, color FROM unnest($2::text[], $3::text[]) AS defaults(name, color)
    ON CONFLICT DO NOTHING
  `, [userId, defaultCategories.map(([name]) => name), defaultCategories.map(([, color]) => color)]);
}
