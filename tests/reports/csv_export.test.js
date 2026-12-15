import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../../server.js';
import { testDatabase } from '../helpers/test_database.js';

test('CSV matches receipt filters, preserves items and counts each receipt total once', async t => {
  const server = createApp({ database: await testDatabase(t) });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const endpoint = '/reports/export';

  async function post(path, body, cookie) {
    const headers = { 'Content-Type': 'application/json' };
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) });
    assert.equal(response.status, 201);
    return response;
  }

  async function register(name) {
    const password = 'Example%password';
    const response = await post('/auth/register', {
      name, email: name + '@example.test', password, passwordConfirmation: password,
    });
    await response.json();
    return response.headers.get('set-cookie').split(';')[0];
  }

  const owner = await register('owner');
  const guest = await register('guest');
  const get = path => fetch(base + path, { headers: { Cookie: owner } });
  assert.equal((await fetch(base + endpoint)).status, 401);
  for (const query of ['?from=2024-02-30', '?to=9999-01-01', '?from=2024-03-01&to=2024-02-29', '?category=0']) {
    assert.equal((await get(endpoint + query)).status, 400);
    assert.equal((await get('/receipts' + query)).status, 400);
  }

  const { category } = await (await post('/categories', { name: '@Food', color: '#abcdef' }, owner)).json();
  const data = { merchant: 'Café, "Мир"', purchaseDate: '2024-02-01', amount: '12.30', categoryId: category.id };
  async function save(receipt, cookie = owner) {
    const response = await post('/receipts', receipt, cookie);
    return (await response.json()).receipt.id;
  }
  const first = await save({ ...data, items: [
    { name: 'Fruit,\n"Mix"', quantity: 3, unitPrice: '1.05' },
    { name: '=1+2', quantity: 1, unitPrice: '0.00' },
  ] });
  const last = await save({ ...data, merchant: '+Market', purchaseDate: '2024-02-29', categoryId: null });
  await save({ ...data, purchaseDate: '2024-01-31' });
  await save({ ...data, purchaseDate: '2024-03-01' });
  await save({ ...data, merchant: 'Private', categoryId: null }, guest);

  const period = '?from=2024-02-01&to=2024-02-29';
  const result = await get(endpoint + period);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.match(result.headers.get('content-disposition'), /^attachment; filename=".*\.csv"$/);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  const header = 'Receipt ID,Purchase date,Merchant,Category,Receipt total (CAD),Item,Quantity,Unit price (CAD),Line total (CAD)\r\n';
  const plain = last + ',2024-02-29,"\'+Market","Uncategorized",12.30,,,,\r\n';
  const prefix = first + ',2024-02-01,"Café, ""Мир""","\'@Food",';
  const detailed = prefix + '12.30,"Fruit,\n""Mix""",3,1.05,3.15\r\n' + prefix + ',"\'=1+2",1,0.00,0.00\r\n';
  assert.equal(Buffer.from(await result.arrayBuffer()).toString(), '\uFEFF' + header + plain + detailed);

  for (const [filter, ids, csv] of [
    ['', [last, first], plain + detailed],
    ['&category=' + category.id, [first], detailed],
    ['&search=MARKET', [last], plain],
    ['&search=MARKET&category=' + category.id, [], ''],
  ]) {
    const query = period + filter;
    const { receipts } = await (await get('/receipts' + query)).json();
    assert.deepEqual(receipts.map(row => row.id), ids);
    assert.equal(await (await get(endpoint + query)).text(), header + csv);
  }
  const all = await (await get(endpoint)).text();
  assert.match(all, /2024-01-31/);
  assert.match(all, /2024-03-01/);
  assert.doesNotMatch(all, /Private/);
});
