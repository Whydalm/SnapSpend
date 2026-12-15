import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../../server.js';
import { testDatabase } from '../helpers/test_database.js';

test('receipts and attachments stay private and signing out revokes access', async t => {
  const server = createApp({ database: await testDatabase(t) });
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
      body: { name, email: name + '@example.test', password: 'Example%password', passwordConfirmation: 'Example%password' },
      status: 201,
    });
    assert.ok(result.cookie);
    return result.cookie;
  }

  const spacedPassword = ' '.repeat(10) + '№ S';
  for (const [password, passwordConfirmation, error] of [
    ['Too%LongPassword1', 'Too%LongPassword1', 'Password must contain 8 to 16 characters.'],
    ['lowercase%', 'lowercase%', 'Use 8 to 16 characters with an uppercase letter and a special character.'],
    ['NoSpecial', 'NoSpecial', 'Use 8 to 16 characters with an uppercase letter and a special character.'],
    [spacedPassword, spacedPassword, 'Remove spaces from the password.'],
    ['Example%password', 'Example%passworD', 'Passwords must match.'],
    ['Example%password', undefined, 'Passwords must match.'],
  ]) {
    const attempt = await request('/auth/register', {
      method: 'POST',
      body: { name: 'Invalid', email: 'owner@example.test', password, passwordConfirmation },
      status: 400,
    });
    assert.equal(attempt.body.error, error);
    assert.equal(attempt.cookie, undefined);
  }

  const owner = await register('owner');
  const guest = await register('guest');
  const { body: { categories } } = await request('/categories', { cookie: owner });
  const food = categories.find(category => category.name === 'Food');
  assert.ok(food);

  const payload = {
    merchant: 'Campus Cafe', purchaseDate: '2026-11-30', amount: '12.34', categoryId: food.id,
  };
  const items = [
    { name: 'Coffee', quantity: 2, unitPrice: '4.75' },
    { name: 'Sample', quantity: 1, unitPrice: '0.00' },
  ];
  const savedItems = [
    { name: 'Coffee', quantity: 2, unitPriceCents: 475 },
    { name: 'Sample', quantity: 1, unitPriceCents: 0 },
  ];
  const futurePurchase = { ...payload, purchaseDate: '9999-12-31' };
  const futureCreate = await request('/receipts', {
    method: 'POST', body: futurePurchase, cookie: owner, status: 400,
  });
  assert.equal(futureCreate.body.error, 'Purchase date cannot be in the future.');

  const { body: { receipt } } = await request('/receipts', {
    method: 'POST', body: { ...payload, items }, cookie: owner, status: 201,
  });
  const detail = '/receipts/' + receipt.id;
  const futureEdit = await request(detail, { method: 'PUT', body: futurePurchase, cookie: owner, status: 400 });
  assert.equal(futureEdit.body.error, 'Purchase date cannot be in the future.');
  const savedReceipt = (await request(detail, { cookie: owner })).body.receipt;
  assert.equal(savedReceipt.purchaseDate, payload.purchaseDate);
  assert.equal(savedReceipt.totalCents, 1234);
  assert.deepEqual(savedReceipt.items, savedItems);
  await request(detail, {
    method: 'PUT', body: { ...payload, merchant: 'Unexpected change', items: [{ ...items[0], quantity: 0 }] },
    cookie: owner, status: 400,
  });
  const unchanged = (await request(detail, { cookie: owner })).body.receipt;
  assert.equal(unchanged.merchant, payload.merchant);
  assert.deepEqual(unchanged.items, savedItems);
  const imagePath = detail + '/image';
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n9sAAAAASUVORK5CYII=',
    'base64',
  );
  function upload(cookie, bytes = png, type = 'image/png') {
    return fetch(base + imagePath, {
      method: 'PUT', headers: { Cookie: cookie, 'Content-Type': type }, body: bytes,
    });
  }

  const wrongType = await upload(owner, png, 'text/html');
  assert.equal(wrongType.status, 415);
  await wrongType.json();
  const wrongSignature = await upload(owner, Buffer.from('not an image'));
  assert.equal(wrongSignature.status, 400);
  await wrongSignature.json();
  const tooLarge = await upload(owner, Buffer.alloc(5 * 1024 * 1024 + 1));
  assert.equal(tooLarge.status, 413);
  await tooLarge.json();
  const savedImage = await upload(owner);
  assert.equal(savedImage.status, 200);
  await savedImage.json();

  const image = await fetch(base + imagePath, { headers: { Cookie: owner } });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.equal(image.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  await request(imagePath, { cookie: guest, status: 404 });
  const deniedUpload = await upload(guest);
  assert.equal(deniedUpload.status, 404);
  await deniedUpload.json();
  await request(imagePath, { method: 'DELETE', cookie: guest, status: 404 });
  await request(imagePath, { method: 'DELETE', cookie: owner });
  await request(imagePath, { cookie: owner, status: 404 });
  const attachedAgain = await upload(owner);
  assert.equal(attachedAgain.status, 200);
  await attachedAgain.json();

  const november = '/reports/summary?month=2026-11';
  const december = '/reports/summary?month=2026-12';
  const futureReport = await request('/reports/summary?month=9999-12', { cookie: owner, status: 400 });
  assert.equal(futureReport.body.error, 'Report month cannot be in the future.');
  const { body: { receipts } } = await request('/receipts?search=CAFE&category=' + food.id, { cookie: owner });
  assert.deepEqual(receipts.map(entry => entry.id), [receipt.id]);
  assert.equal(receipts[0].hasImage, 1);
  assert.equal(receipts[0].itemCount, 2);

  assert.deepEqual((await request('/receipts', { cookie: guest })).body.receipts, []);
  await request(detail, { cookie: guest, status: 404 });
  await request(detail, { method: 'DELETE', cookie: guest, status: 404 });
  const guestSummary = (await request(november, { cookie: guest })).body;
  assert.ok(guestSummary.months.every(entry => entry.totalCents === 0 && !entry.groups.length));
  const comparison = (await request(december, { cookie: owner })).body;
  assert.deepEqual(comparison.months.map(entry => entry.totalCents), [0, 0, 0, 0, 1234, 0]);
  assert.equal(comparison.months.at(-2).groups[0].name, 'Food');
  assert.equal(comparison.months.at(-1).month, comparison.month);
  const january = (await request('/reports/summary?month=2026-01', { cookie: owner })).body;
  assert.equal(january.months.at(-2).month, '2025-12');
  assert.equal(guestSummary.totalCents, 0);
  assert.deepEqual(guestSummary.monthsWithSpending, []);

  await request(detail, { method: 'PUT', body: { ...payload, amount: '22.06' }, cookie: owner });
  assert.deepEqual((await request(detail, { cookie: owner })).body.receipt.items, savedItems);
  await request(detail, { method: 'PUT', body: { ...payload, amount: '22.06', items: [items[1]] }, cookie: owner });
  assert.deepEqual((await request(detail, { cookie: owner })).body.receipt.items, [savedItems[1]]);
  await request(detail, { method: 'PUT', body: { ...payload, amount: '22.06', items: [] }, cookie: owner });
  assert.deepEqual((await request(detail, { cookie: owner })).body.receipt.items, []);
  const updated = (await request(november, { cookie: owner })).body;
  assert.equal(updated.totalCents, 2206);
  assert.equal(updated.receiptCount, 1);
  assert.deepEqual(updated.monthsWithSpending, ['2026-11']);
  assert.equal(updated.groups[0].categoryId, food.id);
  assert.equal(updated.budgetCents, null);

  const setBudget = { method: 'PUT', body: { budgetCents: 2500 } };
  await request('/budget', { ...setBudget, status: 401 });
  await request('/budget', { ...setBudget, cookie: owner, body: { budgetCents: 12.5 }, status: 400 });
  assert.equal((await request('/budget', { ...setBudget, cookie: owner })).body.budgetCents, 2500);
  assert.equal((await request(november, { cookie: owner })).body.budgetCents, 2500);
  assert.equal((await request(december, { cookie: owner })).body.budgetCents, 2500);
  assert.equal((await request(november, { cookie: guest })).body.budgetCents, null);
  await request('/budget', { ...setBudget, cookie: owner, body: { budgetCents: 3000 } });
  assert.equal((await request(november, { cookie: owner })).body.budgetCents, 3000);
  for (const budgetCents of [0, -1, 1000000000, '3000']) {
    await request('/budget', { ...setBudget, cookie: owner, body: { budgetCents }, status: 400 });
  }
  assert.deepEqual((await request('/budget', { ...setBudget, cookie: owner })).body, { budgetCents: 2500 });
  assert.equal((await request(november, { cookie: owner })).body.budgetCents, 2500);
  await request('/budget', { method: 'DELETE', cookie: guest });
  assert.equal((await request(november, { cookie: owner })).body.budgetCents, 2500);
  await request('/budget', { method: 'DELETE', cookie: owner });
  const removedBudget = (await request(november, { cookie: owner })).body;
  assert.equal(removedBudget.budgetCents, null);

  const categoryPath = '/categories/' + food.id;
  await request('/budget', { ...setBudget, cookie: owner, body: { budgetCents: 3000 } });
  await request(categoryPath, { method: 'DELETE', cookie: guest, status: 404 });
  assert.equal((await request(detail, { cookie: owner })).body.receipt.categoryId, food.id);
  await request(categoryPath, { method: 'DELETE', cookie: owner });
  await request(categoryPath, { method: 'DELETE', cookie: owner, status: 404 });
  const retainedReceipt = (await request(detail, { cookie: owner })).body.receipt;
  assert.equal(retainedReceipt.categoryId, null);
  assert.equal(retainedReceipt.hasImage, 1);
  const reportAfterCategoryDelete = (await request(november, { cookie: owner })).body;
  assert.equal(reportAfterCategoryDelete.totalCents, 2206);
  assert.equal(reportAfterCategoryDelete.groups[0].name, 'Uncategorized');
  assert.equal(reportAfterCategoryDelete.budgetCents, 3000);

  assert.equal((await request(december, { cookie: owner })).body.totalCents, 0);
  await request(detail, { method: 'DELETE', cookie: owner });
  await request(imagePath, { cookie: owner, status: 404 });
  const clearedReport = (await request(november, { cookie: owner })).body;
  assert.equal(clearedReport.totalCents, 0);
  assert.deepEqual(clearedReport.monthsWithSpending, []);

  const originalEmail = 'owner@example.test';
  const currentPassword = 'Example%password';
  const secondSession = await request('/auth/login', { method: 'POST', body: { email: originalEmail, password: currentPassword } });
  assert.ok(secondSession.cookie);
  const emailChange = { method: 'PUT', cookie: owner, body: { email: 'Owner.New@example.test', currentPassword } };
  await request('/auth/email', { ...emailChange, cookie: undefined, status: 401 });
  await request('/auth/email', { ...emailChange, body: { ...emailChange.body, currentPassword: 'Wrong%password' }, status: 403 });
  await request('/auth/email', { ...emailChange, body: { ...emailChange.body, email: 'guest@example.test' }, status: 409 });
  const { body: { user: updatedAccount } } = await request('/auth/email', emailChange);
  assert.deepEqual(updatedAccount, { ...secondSession.body.user, email: 'owner.new@example.test' });
  assert.deepEqual((await request('/auth/me', { cookie: owner })).body.user, updatedAccount);

  const password = 'Updated%pass2';
  const passwordChange = { method: 'PUT', cookie: owner, body: { currentPassword, password, passwordConfirmation: password } };
  const spacedChange = await request('/auth/password', {
    ...passwordChange, body: { currentPassword, password: spacedPassword, passwordConfirmation: spacedPassword }, status: 400,
  });
  assert.equal(spacedChange.body.error, 'Remove spaces from the password.');
  await request('/auth/password', { ...passwordChange, body: { ...passwordChange.body, passwordConfirmation: currentPassword }, status: 400 });
  await request('/auth/password', passwordChange);
  await request('/auth/me', { cookie: secondSession.cookie, status: 401 });
  assert.deepEqual((await request('/auth/me', { cookie: owner })).body.user, updatedAccount);
  await request('/auth/login', { method: 'POST', body: { email: originalEmail, password }, status: 401 });
  await request('/auth/login', { method: 'POST', body: { email: updatedAccount.email, password: currentPassword }, status: 401 });
  const newLogin = await request('/auth/login', { method: 'POST', body: { email: updatedAccount.email, password } });
  assert.deepEqual(newLogin.body.user, updatedAccount);

  await request('/auth/logout', { method: 'POST', cookie: owner });
  await request('/receipts', { cookie: owner, status: 401 });
  await request(november, { cookie: owner, status: 401 });
});
