import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import axe from 'axe-core';
import { createTurnstile } from '../backend/security/cloudflare_turnstile.js';
import { createApp } from '../server.js';
import { testDatabase } from '../tests/helpers/test_database.js';

test('keyboard navigation, responsive layout and automated accessibility checks', async t => {
  const actions = [];
  const turnstile = createTurnstile({
    TURNSTILE_SITE_KEY: 'browser-public', TURNSTILE_SECRET_KEY: 'browser-private',
  }, async (url, { body }) => {
    const action = body.get('response');
    actions.push(action);
    return Response.json({ success: true, action, hostname: '127.0.0.1' });
  });
  const server = createApp({ database: await testDatabase(t), turnstile });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true });
  page.setDefaultTimeout(6000);
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  await page.addInitScript({ content: axe.source });
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.turnstile = {
      render(container, options) {
        container.textContent = options.action;
        options.callback(options.action);
        return 1;
      },
      remove() {},
      reset() {}
    };`,
  }));
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.waitForSelector('#login-form');

  async function check(screen) {
    const issues = await page.evaluate(async () => {
      await document.fonts.ready;
      const results = await window.axe.run();
      const issues = results.violations.map(rule => rule.id + ' ' + rule.nodes.map(n => n.target.join(' ')).join(', '));
      for (const el of document.querySelectorAll('html, dialog[open], .panel, .actions, .receipt-row, .bar, .fields')) {
        if (el.scrollWidth > el.clientWidth + 1) issues.push('Overflow: ' + (el.id || el.className || el.tagName));
      }
      return issues;
    });
    failures.push(...issues.map(issue => screen + ': ' + issue));
  }

  async function downloadCsv(selector, filename) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click(selector),
    ]);
    assert.match(download.suggestedFilename(), filename);
    return readFile(await download.path(), 'utf8');
  }

  await page.keyboard.press('Tab');
  assert.equal(await page.locator('.skip-link:focus').count(), 1);
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('main:focus').count(), 1);
  await check('Sign in');
  await page.click('#auth-toggle');
  await page.waitForSelector('#register-form');
  await page.waitForSelector('#register-form #turnstile-widget');
  await check('Sign up');
  const password = 'Example%123';
  const user = { name: 'Sample', email: 'sample@example.test', password, passwordConfirmation: password };
  for (const [key, value] of Object.entries(user)) await page.fill('#register-form [name=' + key + ']', value);
  await page.click('#register-form button[type=submit]');
  await page.click('#report-month');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#report-month:focus').count(), 1);
  await page.click('#budget-toggle');
  await check('Budget');
  await page.fill('#budget-form input[name=limit]', '100');
  await page.click('#budget-form button[type=submit]');
  await page.waitForSelector('#budget-settings', { state: 'hidden' });
  await page.click('#navigation a[href="#receipts"]');
  await page.click('[data-open-categories]');
  await check('Categories');
  await page.keyboard.press('Escape');
  await page.click('#receipt-add');
  await page.click('#receipt-item-add');
  await page.fill('[data-item-name]', 'Coffee');
  await page.fill('[data-item-quantity]', '1');
  await page.fill('[data-item-price]', '12.34');
  await page.fill('#receipt-form [name=merchant]', 'SampleMarket'.repeat(10));
  await page.fill('#receipt-form [name=amount]', '12.34');
  await check('Receipt form');
  await page.click('#receipt-save');
  await page.waitForSelector('#receipt-list .receipt-row');
  await page.click('#filter-toggle');
  await check('History and filters');
  await page.click('[data-receipt-photo]');
  await check('Attachment');
  await page.keyboard.press('Escape');
  await page.click('#receipt-list .receipt-remove');
  await check('Confirm deletion');
  await page.keyboard.press('Escape');
  await page.click('#settings-open');
  await page.selectOption('[data-preference=theme]', 'light');
  await page.selectOption('[data-preference=textSize]', 'large');
  await check('Settings');
  await page.keyboard.press('Escape');
  await check('Large text');
  await page.click('#navigation a[href="#overview"]');
  await page.reload();
  await page.waitForSelector('#budget-balance');
  assert.match(await page.innerText('#budget-balance'), /87\.66/);
  await page.click('#comparison-details summary');
  const bars = page.locator('#comparison-bars button');
  const titles = () => bars.evaluateAll(buttons => buttons.map(button => button.title));
  const initialTitles = await titles();
  const period = await page.innerText('#comparison-period');
  const headings = await page.locator('#comparison-table thead th').allTextContents();
  assert.equal(initialTitles.length, 6);
  await bars.nth(4).click();
  await page.waitForSelector('#month-export:disabled');
  assert.deepEqual(await titles(), initialTitles);
  assert.equal(await page.innerText('#comparison-period'), period);
  assert.equal(await bars.nth(4).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#comparison-details[open]').count(), 1);
  assert.deepEqual(await page.locator('#comparison-table thead th').allTextContents(), headings);
  assert.ok((await page.innerText('#comparison-change')).includes(headings[4]));
  await bars.first().click();
  await page.waitForSelector('#comparison-bars button:first-child[aria-pressed=true]');
  assert.deepEqual(await titles(), initialTitles);
  await bars.last().click();
  await page.waitForSelector('#month-export:enabled');
  assert.match(await page.innerText('#budget-balance'), /87\.66/);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await check('Overview ' + width);
  }
  await page.click('#settings-open');
  await page.click('#logout');
  await page.waitForSelector('#login-form #turnstile-widget');
  await page.fill('#login-form [name=email]', user.email);
  await page.fill('#login-form [name=password]', password);
  await page.click('#login-form button[type=submit]');
  await page.waitForSelector('#budget-balance');
  const monthCsv = await downloadCsv('#month-export', /^snapspend-\d{4}-\d{2}\.csv$/);
  assert.match(monthCsv, /12\.34,"Coffee",1,12\.34,12\.34/);
  await page.click('#navigation a[href="#receipts"]');
  await page.setInputFiles('#scan-file', fileURLToPath(new URL('../tests/fixtures/digital_receipt.pdf', import.meta.url)));
  await page.waitForSelector('#scan-attachment');
  assert.equal(await page.inputValue('[name=merchant]'), 'SUNRISE MARKET');
  assert.equal(await page.inputValue('[name=purchaseDate]'), '2024-02-29');
  assert.equal(await page.locator('[data-item-name]').count(), 2);
  await page.click('#receipt-save');
  await page.waitForSelector('.receipt-row:has-text("SUNRISE MARKET")');
  await page.fill('#receipt-filters [name=search]', 'Sunrise');
  const filtered = await downloadCsv('#receipt-export', /^snapspend-receipts\.csv$/);
  assert.match(filtered, /"Tea",2,3\.25,6\.50/);
  assert.doesNotMatch(filtered, /Coffee/);
  await page.click('#navigation a[href="#overview"]');
  await page.click('#report-month');
  const year = Number(await page.innerText('#month-picker-year'));
  for (let y = year; y > 2023; y--) await page.click('#month-prev-year');
  await page.click('[data-month="2023-12"]');
  await page.waitForSelector('#comparison-bars button:first-child[aria-pressed=true]');
  const winter = await titles();
  assert.match(winter[0], /Dec 2023/);
  assert.match(winter[1], /Jan 2024/);
  assert.match(winter[2], /Feb 2024 .*8\.94/);
  await bars.nth(1).click();
  assert.match(await page.innerText('#comparison-change'), /Dec 2023/);
  await bars.nth(2).click();
  assert.match(await page.innerText('#summary'), /8\.94/);
  assert.deepEqual(await titles(), winter);
  await page.click('#navigation a[href="#receipts"]');
  await page.click('[data-receipt-photo][aria-label*="SUNRISE"]');
  await page.waitForSelector('#pdf-download');
  await page.click('#photo-scan-start');
  await page.click('#photo-scan-review');
  await page.waitForSelector('#receipt-review-note');
  await page.fill('[name=amount]', '10.12');
  await page.click('#receipt-save');
  await page.waitForSelector('.receipt-row:has-text("10.12")');
  await page.click('.receipt-remove');
  await page.click('#receipt-delete .danger');
  await page.waitForSelector('#receipt-list .empty');
  await page.click('#filter-toggle');
  await page.click('#receipt-clear-filters');
  await page.click('.receipt-items-view summary');
  await page.waitForSelector('.receipt-item-name:has-text("Coffee")');
  await page.click('[data-open-categories]');
  await page.fill('#category-form [name=name]', 'Test category');
  await page.click('#category-save');
  await page.click('[aria-label="Edit Test category"]');
  await page.fill('#category-form [name=name]', 'Test renamed');
  await page.click('#category-save');
  await page.click('[aria-label="Delete Test renamed"]');
  await page.click('#category-delete .danger');
  await page.waitForSelector('#category-status:has-text("deleted")');
  await page.keyboard.press('Escape');
  assert.deepEqual(actions, ['register', 'login']);
  assert.deepEqual(failures, []);
});
