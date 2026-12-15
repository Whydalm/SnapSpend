import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createTurnstile } from '../../backend/security/cloudflare_turnstile.js';
import { createApp } from '../../server.js';
import { testDatabase } from '../helpers/test_database.js';

test('registration and login require a validated Turnstile token when enabled', async t => {
  const tokens = new Map([
    ['signup-token', { success: true, action: 'register', hostname: '127.0.0.1' }],
    ['login-token', { success: true, action: 'login', hostname: '127.0.0.1' }],
    ['wrong-action', { success: true, action: 'register', hostname: '127.0.0.1' }],
    ['wrong-host', { success: true, action: 'login', hostname: 'elsewhere.example.test' }],
  ]);
  const turnstile = createTurnstile({
    TURNSTILE_SITE_KEY: 'example-site-key',
    TURNSTILE_SECRET_KEY: 'example-secret-key',
  }, async (url, { method, body }) => {
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(method, 'POST');
    assert.equal(body.get('secret'), 'example-secret-key');
    const token = body.get('response');
    if (token === 'unavailable') throw new Error('Network unavailable');
    const outcome = tokens.get(token) ?? { success: false };
    tokens.delete(token);
    return Response.json(outcome);
  });
  const server = createApp({ database: await testDatabase(t), turnstile });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const password = 'Example%password';
  const credentials = { email: 'user@example.test', password };

  async function submit(action, fields, status) {
    const response = await fetch(base + '/api/auth/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    });
    assert.equal(response.status, status);
    return response;
  }

  const register = { ...credentials, name: 'User', passwordConfirmation: password };
  await submit('register', register, 403);
  await submit('register', { ...register, turnstileToken: 'signup-token' }, 201);
  await submit('login', credentials, 403);
  await submit('login', { ...credentials, turnstileToken: 'wrong-action' }, 403);
  await submit('login', { ...credentials, turnstileToken: 'wrong-host' }, 403);
  await submit('login', { ...credentials, turnstileToken: 'unavailable' }, 503);
  const session = await submit('login', { ...credentials, turnstileToken: 'login-token' }, 200);
  assert.match(session.headers.get('set-cookie'), /snapspend_session=/);
  await submit('login', { ...credentials, turnstileToken: 'login-token' }, 403);

  const page = await fetch(base);
  const html = await page.text();
  assert.match(html, /data-turnstile-site-key="example-site-key"/);
  assert.doesNotMatch(html, /example-secret-key/);
  assert.match(page.headers.get('content-security-policy'), /frame-src https:\/\/challenges\.cloudflare\.com/);
});
