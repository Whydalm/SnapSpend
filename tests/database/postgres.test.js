import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { one, transaction } from '../../db/database.js';
import { importSqlite } from '../../db/import_sqlite.js';
import { monthlySummary } from '../../backend/reports/monthly_summary.js';
import { testDatabase } from '../helpers/test_database.js';

test('failed PostgreSQL transactions roll back and category names are unique per owner', async t => {
  const db = await testDatabase(t);
  await assert.rejects(transaction(db, async client => {
    await client.query("INSERT INTO users (name,email,password_hash) VALUES ('Test','test@example.test','hash')");
    throw new Error('cancel');
  }), /cancel/);
  assert.equal(await one(db, 'SELECT id FROM users'), undefined);
  const { id } = await one(db, "INSERT INTO users (name,email,password_hash) VALUES ('Test','test@example.test','hash') RETURNING id");
  const add = name => db.query("INSERT INTO categories (user_id,name,color) VALUES ($1,$2,'#123456')", [id, name]);
  const results = await Promise.allSettled([add('Food'), add('food')]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, '23505');
});

test('SQLite import is atomic, preserves dates and bytes, advances IDs and refuses a second import', async t => {
  const db = await testDatabase(t);
  const file = join(tmpdir(), 'snapspend-' + randomUUID() + '.sqlite');
  const source = new DatabaseSync(file);
  t.after(() => unlinkSync(file));
  source.exec(`
    PRAGMA user_version = 2;
    CREATE TABLE users(id, name, email, password_hash);
    CREATE TABLE sessions(token_hash, user_id, expires_at);
    CREATE TABLE categories(id, user_id, name, color);
    CREATE TABLE budgets(user_id, limit_cents);
    CREATE TABLE receipts(id, user_id, merchant, purchase_date, total_cents, category_id);
    CREATE TABLE receipt_items(receipt_id, position, name, quantity, unit_price_cents);
    CREATE TABLE receipt_files(receipt_id, mime_type, file_bytes, preview);
    CREATE TABLE budget_allocations(user_id, category_id, limit_cents);
    INSERT INTO users VALUES (9, 'Test', 'test@example.test', 'example');
    INSERT INTO sessions VALUES ('token',9,1800000000123);
    INSERT INTO categories VALUES (23,9,'Food','#223344');
    INSERT INTO budgets VALUES (9,100000);
    INSERT INTO budget_allocations VALUES (9,23,25000);
    INSERT INTO receipts VALUES (81,9,'Market','2024-02-29',894,23);
    INSERT INTO receipt_items VALUES (81,0,'Tea',2,325);
    INSERT INTO receipt_files VALUES (81,'invalid',X'0001FF',X'00FF');
  `);
  source.close();
  await assert.rejects(importSqlite(db, file), { code: '23514' });
  assert.equal(await one(db, 'SELECT id FROM users'), undefined);
  const corrected = new DatabaseSync(file);
  corrected.exec("UPDATE receipt_files SET mime_type = 'application/pdf'");
  corrected.close();
  const counts = await importSqlite(db, file);
  assert.equal(counts.budget_allocations, 1);
  assert.equal(counts.receipts, 1);
  assert.deepEqual((await one(db, 'SELECT file_bytes FROM receipt_files')).file_bytes, Buffer.from([0,1,255]));
  assert.equal((await monthlySummary(db, 9, '2024-02', '2024-03')).totalCents, 894);
  await assert.rejects(importSqlite(db, file), /empty target/);
  const next = await one(db, `INSERT INTO receipts (user_id,merchant,purchase_date,total_cents)
    VALUES (9,'Other','2024-03-01',100) RETURNING id`);
  assert.equal(next.id, 82);
  assert.equal((await monthlySummary(db, 9, '2024-02', '2024-03')).totalCents, 894);
});
