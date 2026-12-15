import express from 'express';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { HttpError, json } from './http_helpers.js';
import { createRecognizer } from '../ocr/receipt_recognizer.js';
import { registerAuthRoutes } from '../routes/authentication_routes.js';
import { budgetRoute } from '../routes/budget_routes.js';
import { categoriesRoute } from '../routes/category_routes.js';
import { receiptsRoute } from '../routes/receipt_routes.js';
import { receiptImageRoute } from '../routes/attachment_routes.js';
import { receiptScanRoute } from '../routes/scanner_routes.js';
import { exportRoute, summaryRoute } from '../routes/report_routes.js';
import { publicAssets } from './public_assets.js';
import { authLimit, requestPolicy } from '../security/request_policy.js';

function createApi(db, recognize, turnstile) {
  const api = express.Router({ caseSensitive: true, strict: true });
  api.param('id', (req, res, next, id) => {
    if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647) {
      throw new HttpError(404, 'API endpoint not found.');
    }
    next();
  });

  api.use(['/auth/register', '/auth/login', '/auth/email', '/auth/password'], authLimit());
  registerAuthRoutes(api, db, turnstile);
  api.all(['/categories', '/categories/:id'], (req, res) => categoriesRoute(db, req, res));
  api.all(['/receipts/scan', '/receipts/:id/scan'], (req, res) =>
    receiptScanRoute(db, req, res, req.params.id, recognize));
  api.all('/receipts/:id/image', (req, res) => receiptImageRoute(db, req, res, recognize));
  api.all(['/receipts', '/receipts/:id'], (req, res) => receiptsRoute(db, req, res, recognize));
  api.get('/reports/summary', (req, res) => summaryRoute(db, req, res));
  api.get('/reports/export', (req, res) => exportRoute(db, req, res));
  api.all('/budget', (req, res) => budgetRoute(db, req, res));
  api.use((req, res) => json(res, 404, { error: 'API endpoint not found.' }));
  return api;
}

function handleError(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return json(res, error.status, { error: error.message });
  if (error instanceof URIError && error.status === 400) {
    return json(res, 400, { error: 'Invalid URL.' });
  }
  console.error('Request failed:', error.code ?? error.name);
  json(res, 500, { error: 'Something went wrong.' });
}

export function createApp({
  database: db,
  recognize = createRecognizer(),
  turnstile = null,
  origin = null,
} = {}) {
  if (!db) throw new Error('A PostgreSQL pool is required.');
  if (origin && (!turnstile || turnstile.testMode)) throw new Error('Live Turnstile is required.');
  const basePolicy = "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'";
  const contentPolicy = turnstile
    ? basePolicy + "; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com"
    : basePolicy;
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.enable('case sensitive routing');
  app.set('query parser', query => new URLSearchParams(query));
  if (origin) app.set('trust proxy', 1);
  app.use(requestPolicy(origin));
  app.get('/healthz', async (req, res) => {
    try {
      await db.query('SELECT 1');
      json(res, 200, { ready: true });
    } catch {
      json(res, 503, { ready: false });
    }
  });
  app.use('/api', createApi(db, recognize, turnstile));

  app.use(async (req, res) => {
    const asset = req.method === 'GET' && publicAssets.get(req.path);
    if (!asset) return res.status(404).type('text').send('Not found');
    const { file, contentType } = asset;
    const body = req.path === '/' && turnstile
      ? (await readFile(file, 'utf8')).replace('data-turnstile-site-key=""',
        () => 'data-turnstile-site-key="' + turnstile.siteKey + '"' + (turnstile.testMode ? ' data-turnstile-test' : ''))
      : await readFile(file);
    res.set({
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': contentPolicy,
    }).send(body);
  });
  app.use(handleError);

  return createServer(app);
}
