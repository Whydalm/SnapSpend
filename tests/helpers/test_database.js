import { randomUUID } from 'node:crypto';
import { openStore } from '../../db/database.js';

export async function testDatabase(t) {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString || new URL(connectionString).pathname === new URL(process.env.DATABASE_URL).pathname) {
    throw new Error('Set TEST_DATABASE_URL to a separate PostgreSQL database.');
  }
  const schema = 'test_' + randomUUID().replaceAll('-', '');
  const database = await openStore({ connectionString, schema });
  t.after(async () => {
    try {
      await database.query('DROP SCHEMA ' + schema + ' CASCADE');
    } finally {
      await database.end();
    }
  });
  return database;
}
