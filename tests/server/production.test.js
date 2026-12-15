import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { test } from 'node:test';
import { createApp } from '../../server.js';
import { createTurnstile } from '../../backend/security/cloudflare_turnstile.js';
import { publicOrigin } from '../../backend/security/request_policy.js';
import { testDatabase } from '../helpers/test_database.js';

const origin = 'https://snapspend.example.test';
const env = {
  NODE_ENV: 'production', PUBLIC_ORIGIN: origin,
  TURNSTILE_SITE_KEY: 'example-public', TURNSTILE_SECRET_KEY: 'example-private',
};

test('public configuration requires HTTPS and refuses missing or test Turnstile credentials', () => {
  assert.equal(publicOrigin({}), null);
  assert.equal(publicOrigin(env), origin);
  for (const value of ['', 'http://localhost', origin + '/path', origin + '?x', 'https://user@site.test']) {
    assert.throws(() => publicOrigin({ ...env, PUBLIC_ORIGIN: value }));
  }
  for (const invalid of [
    { TURNSTILE_MODE: 'test' }, { TURNSTILE_SITE_KEY: '' }, { TURNSTILE_SECRET_KEY: '' },
    { TURNSTILE_SITE_KEY: '1x00000000000000000000AA' },
    { TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' },
  ]) assert.throws(() => createTurnstile({ ...env, ...invalid }), /live Turnstile/);
  assert.equal(createTurnstile({ TURNSTILE_MODE: 'test' }).testMode, true);
});

test('HTTPS proxy, origins, session cookies, verification and request limits work together', async t => {
  const database = await testDatabase(t);
  const turnstile = createTurnstile(env, async (url, options) => {
    if (options.body.get('response') === 'offline') return new Response(null, { status: 503 });
    return Response.json({ success: true, hostname: 'snapspend.example.test', action: 'register' });
  });
  const server = createApp({ database, origin, turnstile });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));

  function send(path, fields, headers = {}) {
    return new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1', port: server.address().port, path, method: fields ? 'POST' : 'GET',
        headers: {
          Host: 'snapspend.example.test', Origin: origin, 'Content-Type': 'application/json',
          'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '192.0.2.1', ...headers,
        },
      }, res => {
        res.resume();
        res.on('end', () => resolve(res));
      });
      req.on('error', reject);
      req.end(fields ? JSON.stringify(fields) : undefined);
    });
  }

  const health = await send('/healthz');
  assert.equal(health.statusCode, 200);
  assert.match(health.headers['strict-transport-security'], /max-age=/);
  assert.equal((await send('/', null, { Host: 'elsewhere.example' })).statusCode, 403);
  assert.equal((await send('/', null, { 'X-Forwarded-Proto': 'http' })).statusCode, 403);
  assert.equal((await send('/api/auth/logout', {}, { Origin: 'https://example.test' })).statusCode, 403);
  assert.equal((await send('/api/auth/register', { turnstileToken: 'offline' })).statusCode, 503);
  const password = 'Example%123';
  const response = await send('/api/auth/register', {
    name: 'Demo', email: 'demo@example.test', password, passwordConfirmation: password, turnstileToken: 'valid',
  });
  assert.equal(response.statusCode, 201);
  const cookie = response.headers['set-cookie'][0];
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(cookie.includes(flag));
  const logout = await send('/api/auth/logout', {}, { Cookie: cookie.split(';')[0] });
  assert.match(logout.headers['set-cookie'][0], /Max-Age=0; Secure/);
  for (let i = 0; i < 18; i++) assert.equal((await send('/api/auth/login', {})).statusCode, 403);
  const limited = await send('/api/auth/login', {});
  assert.equal(limited.statusCode, 429);
  assert.ok(Number(limited.headers['retry-after']) > 0);
  assert.equal((await send('/api/auth/login', {}, { 'X-Forwarded-For': '192.0.2.2' })).statusCode, 403);
});
