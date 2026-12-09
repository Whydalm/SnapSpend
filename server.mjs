import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { createApp } from './backend/http_server.mjs';
import { createTurnstile } from './backend/turnstile.mjs';

export { createApp };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envPath = fileURLToPath(new URL('./.env', import.meta.url));
  if (existsSync(envPath)) loadEnvFile(envPath);
  const port = Number(process.env.PORT ?? 3000);
  const server = createApp({ turnstile: createTurnstile() });
  server.listen(port, '127.0.0.1', () => {
    console.log('SnapSpend is running at http://127.0.0.1:' + server.address().port);
  });
}
