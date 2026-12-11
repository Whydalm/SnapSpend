import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const defaultCategories = [
  ['Food', '#397a56'],
  ['Entertainment', '#783a86'],
  ['Transport', '#326988'],
  ['Shopping', '#b06639'],
  ['Utilities', '#657132'],
  ['Other', '#64748b'],
];

export function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function seedCategories(db, userId) {
  const insert = db.prepare(`
    INSERT INTO categories (user_id, name, color) VALUES (?, ?, ?)
    ON CONFLICT(user_id, name) DO NOTHING
  `);
  for (const [name, color] of defaultCategories) insert.run(userId, name, color);
}

export function openStore(filename) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL COLLATE NOCASE,
      color TEXT NOT NULL,
      UNIQUE(user_id, name),
      UNIQUE(user_id, id)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS budgets (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      limit_cents INTEGER NOT NULL CHECK (limit_cents BETWEEN 1 AND 999999999)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS budget_allocations (
      user_id INTEGER NOT NULL REFERENCES budgets(user_id) ON DELETE CASCADE,
      category_id INTEGER NOT NULL,
      limit_cents INTEGER NOT NULL CHECK (limit_cents BETWEEN 1 AND 999999999),
      PRIMARY KEY (user_id, category_id),
      FOREIGN KEY (user_id, category_id) REFERENCES categories(user_id, id) ON DELETE CASCADE
    ) STRICT;

    CREATE TABLE IF NOT EXISTS receipts (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      merchant TEXT NOT NULL,
      purchase_date TEXT NOT NULL,
      total_cents INTEGER NOT NULL CHECK (total_cents > 0),
      category_id INTEGER,
      FOREIGN KEY (user_id, category_id) REFERENCES categories(user_id, id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS receipts_user_date ON receipts(user_id, purchase_date);

    CREATE TABLE IF NOT EXISTS receipt_items (
      receipt_id INTEGER NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 49),
      name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
      quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 9999),
      unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents BETWEEN 0 AND 999999999),
      PRIMARY KEY (receipt_id, position)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS receipt_images (
      receipt_id INTEGER PRIMARY KEY REFERENCES receipts(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png')),
      image_bytes BLOB NOT NULL CHECK (length(image_bytes) BETWEEN 1 AND 5242880)
    ) STRICT;
  `);
  if (db.prepare('PRAGMA user_version').get().user_version === 0) {
    transaction(db, () => {
      if (db.prepare('PRAGMA user_version').get().user_version !== 0) return;
      for (const { id } of db.prepare('SELECT id FROM users').iterate()) {
        seedCategories(db, id);
      }
      db.exec('PRAGMA user_version = 1');
    });
  }
  return db;
}
