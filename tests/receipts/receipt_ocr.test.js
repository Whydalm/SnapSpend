import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createRecognizer } from '../../backend/ocr/receipt_recognizer.js';
import { createApp } from '../../server.js';
import { testDatabase } from '../helpers/test_database.js';

const image = await readFile(new URL('../fixtures/sample_receipt.png', import.meta.url));

test('local OCR reads receipt text and can recover after a bad image', { timeout: 30_000 }, async () => {
  const recognize = createRecognizer();
  await assert.rejects(recognize(Buffer.from('invalid image')), { status: 422 });
  const scan = recognize(image);
  await assert.rejects(recognize(image), { status: 429 });
  const result = await scan;
  assert.match(result.text, /CAMPUS MARKET/);
  assert.match(result.text, /2026-12-07/);
  assert.match(result.text, /TOTAL\s+8\.48/);
  assert.ok(result.confidence >= 0 && result.confidence <= 100);
  await assert.rejects(createRecognizer({ timeoutMs: 1 })(image), { status: 504 });
});

test('scanning checks ownership, session, and the current photo without changing a receipt', { timeout: 15_000 }, async t => {
  let finishScan;
  let notifyScan;
  let scans = 0;
  const server = createApp({
    database: await testDatabase(t),
    recognize() {
      scans++;
      notifyScan();
      return new Promise(resolve => { finishScan = resolve; });
    },
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';

  async function request(path, { method = 'GET', body, cookie, status = 200 } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, {
      method, headers, body: body && JSON.stringify(body),
    });
    assert.equal(response.status, status, method + ' ' + path);
    return {
      data: await response.json(),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
    };
  }

  async function register(name) {
    return (await request('/auth/register', {
      method: 'POST', status: 201,
      body: { name, email: name + '@example.test', password: 'Test%password', passwordConfirmation: 'Test%password' },
    })).cookie;
  }

  const owner = await register('owner');
  const guest = await register('guest');
  const original = { merchant: 'Entered manually', purchaseDate: '2026-11-01', amount: '10.00' };
  const created = await request('/receipts', { method: 'POST', body: original, cookie: owner, status: 201 });
  const receiptPath = '/receipts/' + created.data.receipt.id;
  const scanPath = receiptPath + '/scan';

  await request(scanPath, { method: 'POST', status: 401 });
  await request(scanPath, { method: 'POST', cookie: guest, status: 404 });
  await request(scanPath, { method: 'POST', cookie: owner, status: 400 });
  assert.equal(scans, 0);

  async function upload() {
    const response = await fetch(base + receiptPath + '/image', {
      method: 'PUT', headers: { Cookie: owner, 'Content-Type': 'image/png' }, body: image,
    });
    assert.equal(response.status, 200);
    await response.json();
  }

  async function startScan(status = 200) {
    const started = new Promise(resolve => { notifyScan = resolve; });
    const pending = request(scanPath, { method: 'POST', cookie: owner, status });
    await started;
    return { pending };
  }

  await upload();
  const { pending } = await startScan();
  finishScan({ text: 'CAMPUS MARKET\n2026-12-07\nCOFFEE 4.25\nBAGEL 3.50\nTOTAL 8.48', confidence: 95 });
  const draft = (await pending).data;
  assert.match(draft.text, /TOTAL 8\.48/);
  assert.deepEqual(draft.fields, { merchant: 'CAMPUS MARKET', purchaseDate: '2026-12-07', amount: '8.48' });
  assert.deepEqual(draft.items, [
    { name: 'COFFEE', quantity: 1, unitPriceCents: 425 },
    { name: 'BAGEL', quantity: 1, unitPriceCents: 350 },
  ]);
  const saved = (await request(receiptPath, { cookie: owner })).data.receipt;
  assert.equal(saved.merchant, original.merchant);
  assert.equal(saved.totalCents, 1000);
  assert.deepEqual(saved.items, []);

  const { pending: changed } = await startScan(409);
  await request(receiptPath + '/image', { method: 'DELETE', cookie: owner });
  finishScan({ text: 'old photo', confidence: 99 });
  await changed;

  await upload();
  const { pending: revoked } = await startScan(401);
  await request('/auth/logout', { method: 'POST', cookie: owner });
  finishScan({ text: 'private text', confidence: 99 });
  await revoked;
});
