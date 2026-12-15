import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../../server.js';
import { testDatabase } from '../helpers/test_database.js';

async function startServer(t) {
  const server = createApp({ database: await testDatabase(t) });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

test('the site serves the page, React bundle, styles and logo from the public asset list', async t => {
  const base = await startServer(t);
  for (const [path, type] of [
    ['/', 'text/html'],
    ['/scripts/main.js', 'text/javascript'],
    ['/styles/main.css', 'text/css'],
    ['/assets/icons/snapspend.svg', 'image/svg+xml'],
  ]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('content-type').split(';')[0], type);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.ok((await response.text()).length > 0);
  }
  assert.equal((await fetch(base + '/server.js')).status, 404);
  assert.equal((await fetch(base + '/scripts/shared/workspace.js')).status, 404);
});

test('Express preserves JSON errors for invalid routes, blocked origins and rejected async requests', async t => {
  const base = await startServer(t);
  for (const [path, options, status] of [
    ['/api/unknown', {}, 404],
    ['/api/receipts/0', {}, 404],
    ['/api/auth/me', {}, 401],
    ['/api/auth/logout', { method: 'POST', headers: { Origin: 'https://other.example' } }, 403],
    ['/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' }, 400],
  ]) {
    const response = await fetch(base + path, options);
    assert.equal(response.status, status, path);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(typeof (await response.json()).error, 'string');
  }
});
