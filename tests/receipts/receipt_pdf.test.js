import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createApp } from '../../server.js';
import { testDatabase } from '../helpers/test_database.js';
import { createRecognizer } from '../../backend/ocr/receipt_recognizer.js';

const pdf = await readFile(new URL('../fixtures/digital_receipt.pdf', import.meta.url));
const type = 'application/pdf';

test('PDFs containing only an image use local OCR', { timeout: 30000 }, async () => {
  const imagePdf = await readFile(new URL('../fixtures/scanned_receipt.pdf', import.meta.url));
  const scan = await createRecognizer()(imagePdf, type);
  assert.match(scan.text, /CAMPUS MARKET/);
  assert.match(scan.text, /TOTAL\s+8\.48/);
});

test('scan a PDF without saving, review the draft, and keep the original and preview private', async t => {
  const server = createApp({ database: await testDatabase(t) });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function register(name) {
    const password = 'Example%password';
    const result = await fetch(base + '/auth/register', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email: name + '@example.test', password, passwordConfirmation: password }),
    });
    assert.equal(result.status, 201);
    return result.headers.get('set-cookie').split(';')[0];
  }
  const owner = await register('alice');
  const guest = await register('bob');
  function request(path, { method = 'GET', body, cookie = owner } = {}) {
    const headers = { Cookie: cookie };
    if (Buffer.isBuffer(body)) headers['Content-Type'] = type;
    return fetch(base + '/receipts' + path, { method, headers, body });
  }
  assert.equal((await request('/scan', { method: 'POST', body: pdf, cookie: '' })).status, 401);
  assert.equal((await request('/scan', { method: 'POST', body: Buffer.from('bad') })).status, 400);
  const scan = await request('/scan', { method: 'POST', body: pdf });
  assert.equal(scan.status, 200);
  const draft = await scan.json();
  assert.deepEqual(draft.fields, { merchant: 'SUNRISE MARKET', purchaseDate: '2024-02-29', amount: '8.94' });
  assert.deepEqual(draft.items, [
    { name: 'Tea', quantity: 2, unitPriceCents: 325 },
    { name: 'Bagel', quantity: 1, unitPriceCents: 200 },
  ]);
  assert.deepEqual((await (await request('')).json()).receipts, []);
  const form = new FormData();
  form.set('file', new Blob([pdf], { type }), 'receipt.pdf');
  form.set('receipt', JSON.stringify({ ...draft.fields, merchant: 'Reviewed' }));
  const created = await request('', { method: 'POST', body: form });
  assert.equal(created.status, 201);
  const path = '/' + (await created.json()).receipt.id;
  const file = path + '/image';
  const receipt = (await (await request(path)).json()).receipt;
  assert.equal(receipt.merchant, 'Reviewed');
  assert.equal(receipt.attachmentType, type);
  assert.equal((await request(file, { cookie: guest })).status, 404);
  assert.equal((await request(file + '?preview=1', { cookie: guest })).status, 404);
  assert.equal((await request(path + '/scan', { method: 'POST', cookie: guest })).status, 404);
  assert.equal((await request(file, { method: 'PUT', body: Buffer.from('%PDF-1.7 damaged') })).status, 422);
  const original = await request(file);
  assert.equal(original.headers.get('content-type'), type);
  assert.equal(original.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await original.arrayBuffer()), pdf);
  const preview = await request(file + '?preview=1');
  assert.equal(preview.headers.get('content-type'), 'image/jpeg');
  assert.equal(Buffer.from(await preview.arrayBuffer()).toString('hex', 0, 3), 'ffd8ff');
  const savedScan = await request(path + '/scan', { method: 'POST' });
  assert.deepEqual((await savedScan.json()).fields, draft.fields);
  assert.equal((await request(file, { method: 'DELETE' })).status, 200);
  assert.equal((await request(file)).status, 404);
  assert.equal((await request(file + '?preview=1')).status, 404);
  assert.equal((await request(file, { method: 'PUT', body: pdf })).status, 200);
  assert.equal((await request(path, { method: 'DELETE' })).status, 200);
  assert.equal((await request(file)).status, 404);
});
