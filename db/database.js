import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { createSchema } from './database_schema.js';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envPath)) loadEnvFile(envPath);

export async function one(db, sql, values = []) {
  const result = await db.query(sql, values);
  return result.rows[0];
}

export async function transaction(pool, operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function openStore({ connectionString = process.env.DATABASE_URL, schema } = {}) {
  if (!connectionString) throw new Error('Set DATABASE_URL to a PostgreSQL connection string.');
  if (schema && !/^test_[a-f0-9]{32}$/.test(schema)) throw new Error('Invalid test schema.');
  const pool = new Pool({
    connectionString,
    options: schema ? '-c search_path=' + schema : undefined,
    connectionTimeoutMillis: 5000,
  });
  pool.on('error', error => console.error('Idle PostgreSQL connection error:', error.code));
  try {
    await transaction(pool, async client => {
      if (schema) {
        await client.query('CREATE SCHEMA ' + schema);
        const result = await one(client, 'SELECT current_schema() AS name');
        if (result.name !== schema) throw new Error('Test schema isolation failed.');
      }
      await createSchema(client);
    });
    return pool;
  } catch (error) {
    await pool.end();
    throw error;
  }
}
