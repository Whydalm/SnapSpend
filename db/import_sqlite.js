import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { one, openStore, transaction } from './database.js';

const tables = [
  ['users', 'id, name, email, password_hash', 'id'],
  ['sessions', 'token_hash, user_id, expires_at', 'token_hash'],
  ['categories', 'id, user_id, name, color', 'id'],
  ['budgets', 'user_id, limit_cents', 'user_id'],
  ['receipts', 'id, user_id, merchant, purchase_date, total_cents, category_id', 'id'],
  ['receipt_items', 'receipt_id, position, name, quantity, unit_price_cents', 'receipt_id, position'],
  ['receipt_files', 'receipt_id, mime_type, file_bytes, preview', 'receipt_id'],
  ['budget_allocations', 'user_id, category_id, limit_cents', 'user_id, category_id'],
];

function comparable(value) {
  if (value instanceof Uint8Array) return Buffer.from(value);
  return value === null ? null : String(value);
}

async function copyTable(source, client, [name, columns, order]) {
  const keys = columns.split(', ');
  const params = keys.map((_, index) => '$' + (index + 1)).join(', ');
  const sql = 'INSERT INTO ' + name + ' (' + columns + ') VALUES (' + params + ')';
  const rows = source.prepare('SELECT ' + columns + ' FROM ' + name + ' ORDER BY ' + order);
  let count = 0;
  for (const row of rows.iterate()) {
    const values = keys.map(key => row[key] instanceof Uint8Array ? Buffer.from(row[key]) : row[key]);
    await client.query(sql, values);
    count++;
  }

  const selection = columns.replace('purchase_date', "to_char(purchase_date, 'YYYY-MM-DD') AS purchase_date");
  const saved = await client.query('SELECT ' + selection + ' FROM ' + name + ' ORDER BY ' + order);
  if (saved.rowCount !== count) throw new Error('Row count mismatch for ' + name);
  let index = 0;
  for (const row of rows.iterate()) {
    const target = saved.rows[index++];
    if (!keys.every(key => isDeepStrictEqual(comparable(row[key]), comparable(target[key])))) {
      throw new Error('Data mismatch for ' + name + ' at row ' + index);
    }
  }

  if (order === 'id') {
    const next = (saved.rows.at(-1)?.id ?? 0) + 1;
    await client.query('ALTER TABLE ' + name + ' ALTER COLUMN id RESTART WITH ' + next);
  }
  return count;
}

export async function importSqlite(pool, filename) {
  const source = new DatabaseSync(filename, { readOnly: true });
  try {
    source.exec('BEGIN');
    if (source.prepare('PRAGMA user_version').get().user_version !== 2) {
      throw new Error('Expected a SnapSpend SQLite version 2 database.');
    }
    if (source.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
        source.prepare('PRAGMA foreign_key_check').get()) {
      throw new Error('Source database integrity check failed.');
    }
    const names = source.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all().map(row => row.name);
    if (names.some(name => !tables.some(([table]) => table === name))) {
      throw new Error('Unexpected source tables. Review the SQLite schema before importing.');
    }

    return await transaction(pool, async client => {
      if (names.includes('budget_allocations')) {
        await client.query(`CREATE TABLE IF NOT EXISTS budget_allocations (
          user_id INTEGER NOT NULL REFERENCES budgets(user_id) ON DELETE CASCADE,
          category_id INTEGER NOT NULL,
          limit_cents INTEGER NOT NULL CHECK (limit_cents BETWEEN 1 AND 999999999),
          PRIMARY KEY (user_id, category_id),
          FOREIGN KEY (user_id, category_id) REFERENCES categories(user_id, id) ON DELETE CASCADE
        )`);
      }
      const active = tables.filter(([name]) => name !== 'budget_allocations' || names.includes(name));
      await client.query('LOCK TABLE ' + active.map(([name]) => name).join(', ') + ' IN ACCESS EXCLUSIVE MODE');
      for (const [name] of active) {
        if (await one(client, 'SELECT 1 FROM ' + name + ' LIMIT 1')) {
          throw new Error('Import requires an empty target database.');
        }
      }
      const counts = {};
      for (const table of active) counts[table[0]] = await copyTable(source, client, table);
      return counts;
    });
  } finally {
    source.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const filename = process.argv[2] ?? fileURLToPath(new URL('../data/snapspend.sqlite', import.meta.url));
  const pool = await openStore();
  try {
    console.log('Copied and verified', await importSqlite(pool, filename));
  } catch (error) {
    console.error('Import failed:', error.code ?? error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
