import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../server.mjs';

test('receipt totals stay private and signing out revokes access', async t => {
  const server = createApp({ database: ':memory:' });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';

  async function request(path, { method = 'GET', body, cookie, status = 200 } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert.equal(response.status, status, method + ' ' + path);
    return {
      body: await response.json(),
      cookie: response.headers.get('set-cookie')?.split(';')[0],
    };
  }

  async function register(name) {
    const result = await request('/auth/register', {
      method: 'POST',
      body: { name, email: name + '@example.test', password: 'example-password' },
      status: 201,
    });
    assert.ok(result.cookie);
    return result.cookie;
  }

  const owner = await register('owner');
  const guest = await register('guest');
  const { body: { categories } } = await request('/categories', { cookie: owner });
  const food = categories.find(category => category.name === 'Food');
  assert.ok(food);

  const payload = {
    merchant: 'Campus Cafe', purchaseDate: '2026-11-30', amount: '12.34', categoryId: food.id,
  };
  const { body: { receipt } } = await request('/receipts', {
    method: 'POST', body: payload, cookie: owner, status: 201,
  });
  const detail = '/receipts/' + receipt.id;
  const november = '/reports/summary?month=2026-11';
  const december = '/reports/summary?month=2026-12';
  const { body: { receipts } } = await request('/receipts?search=CAFE&category=' + food.id, { cookie: owner });
  assert.deepEqual(receipts.map(entry => entry.id), [receipt.id]);

  assert.deepEqual((await request('/receipts', { cookie: guest })).body.receipts, []);
  await request(detail, { cookie: guest, status: 404 });
  await request(detail, { method: 'DELETE', cookie: guest, status: 404 });
  assert.equal((await request(november, { cookie: guest })).body.totalCents, 0);

  await request(detail, { method: 'PUT', body: { ...payload, amount: '22.06' }, cookie: owner });
  const updated = (await request(november, { cookie: owner })).body;
  assert.equal(updated.totalCents, 2206);
  assert.equal(updated.receiptCount, 1);
  assert.equal(updated.groups[0].categoryId, food.id);
  assert.equal((await request(december, { cookie: owner })).body.totalCents, 0);
  await request(detail, { method: 'DELETE', cookie: owner });
  assert.equal((await request(november, { cookie: owner })).body.totalCents, 0);

  await request('/auth/logout', { method: 'POST', cookie: owner });
  await request('/receipts', { cookie: owner, status: 401 });
  await request(november, { cookie: owner, status: 401 });
});
