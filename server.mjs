import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './backend/http_server.mjs';

export { createApp };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const server = createApp();
  server.listen(port, '127.0.0.1', () => {
    console.log('SnapSpend is running at http://127.0.0.1:' + server.address().port);
  });
}
