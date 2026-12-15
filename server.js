import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './db/database.js';
import { startLocalPostgres } from './db/local_postgres.js';
import { createApp } from './backend/server/http_server.js';
import { createTurnstile } from './backend/security/cloudflare_turnstile.js';
import { publicOrigin } from './backend/security/request_policy.js';

export { createApp };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const origin = publicOrigin();
  const turnstile = createTurnstile();
  if (!origin) startLocalPostgres();
  const database = await openStore();
  const server = createApp({ database, turnstile, origin });
  server.on('close', () => database.end());
  server.listen(port, origin ? '0.0.0.0' : '127.0.0.1', () => {
    console.log('SnapSpend is running at ' + (origin ?? 'http://127.0.0.1:' + server.address().port));
  });
  process.once('SIGTERM', () => server.close());
}
