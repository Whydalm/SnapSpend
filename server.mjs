import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { authRoute } from './auth.mjs';
import { categoriesRoute } from './categories.mjs';
import { receiptsRoute } from './receipts.mjs';
import { summaryRoute } from './reports.mjs';
import { budgetRoute } from './budgets.mjs';
import { HttpError, json } from './http.mjs';
import { openStore } from './store.mjs';
import { createRecognizer } from './ocr.mjs';
import { receiptScanRoute } from './receipt-scan.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
]);

export function createApp({
  database = fileURLToPath(new URL('./data/snapspend.sqlite', import.meta.url)),
  recognize = createRecognizer(),
} = {}) {
  const db = openStore(database);
  const server = createServer(async (req, res) => {
    try {
      const host = req.headers.host;
      if (!host || !/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(host)) {
        throw new HttpError(403, 'Use the local SnapSpend address.');
      }
      if (req.method !== 'GET' && (req.headers['sec-fetch-site'] === 'cross-site' ||
        (req.headers.origin && req.headers.origin !== 'http://' + host))) {
        throw new HttpError(403, 'Cross-site requests are not accepted.');
      }
      const url = new URL(req.url, 'http://localhost');
      const { pathname } = url;
      if (pathname.startsWith('/api/auth/')) return await authRoute(db, req, res, pathname);
      if (pathname === '/api/categories' || pathname.startsWith('/api/categories/')) {
        return await categoriesRoute(db, req, res, pathname);
      }
      const scanId = pathname.match(/^\/api\/receipts\/([1-9]\d*)\/scan$/)?.[1];
      if (scanId) return await receiptScanRoute(db, req, res, scanId, recognize);
      if (pathname === '/api/receipts' || pathname.startsWith('/api/receipts/')) {
        return await receiptsRoute(db, req, res, url);
      }
      if (pathname === '/api/reports/summary') return summaryRoute(db, req, res, url);
      if (pathname === '/api/budget') return await budgetRoute(db, req, res);
      if (pathname.startsWith('/api/')) throw new HttpError(404, 'API endpoint not found.');

      const asset = req.method === 'GET' && assets.get(pathname);
      if (!asset) return res.writeHead(404).end('Not found');
      const bytes = await readFile(new URL('./public/' + asset[0], import.meta.url));
      res.writeHead(200, {
        'Content-Type': asset[1],
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
      });
      res.end(bytes);
    } catch (error) {
      if (error instanceof HttpError) return json(res, error.status, { error: error.message });
      console.error(error);
      json(res, 500, { error: 'Something went wrong.' });
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const server = createApp();
  server.listen(port, '127.0.0.1', () => {
    console.log('SnapSpend is running at http://127.0.0.1:' + server.address().port);
  });
}
