/**
 * Second browser walkthrough: bank transfer, delivery, reviews, returns,
 * password reset, settings and banners.
 *
 * WRITES TEST DATA. Run it against a disposable database, not your live shop.
 * Needs the same servers and variables as shop.e2e.mjs, plus DEV_MAIL_DIR
 * (default ../backend/.dev-mail) and no SMTP configured.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const API = process.env.API_URL || 'http://localhost:5000/api';
const SHOTS = process.env.SHOTS || 'screenshots';
const MAIL = process.env.DEV_MAIL_DIR || path.join(import.meta.dirname, '../backend/.dev-mail');
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
assert.ok(ADMIN.email && ADMIN.password, 'Set ADMIN_EMAIL and ADMIN_PASSWORD');
mkdirSync(SHOTS, { recursive: true });

const results = [];
const problems = [];
const stamp = Date.now();
const email = `flows.${stamp}@example.com`;
let password = 'Str0ng!Passw0rd';

const browser = await chromium.launch();
async function open() {
  const context = await browser.newContext({ viewport: { width: 1366, height: 850 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => problems.push(`page error @ ${page.url()}: ${e.message}`));
  page.on('response', async (r) => {
    if (r.status() < 400) return;
    const message = await r.json().then((b) => b.message).catch(() => '');
    problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url()} ${message}`);
  });
  return page;
}
const customer = await open();
const admin = await open();

async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); console.log('PASS', name); }
  catch (e) {
    results.push(['FAIL', name]);
    console.log('FAIL', name, '-', e.message.split('\n').slice(0, 14).join(' | '));
    await customer.screenshot({ path: path.join(SHOTS, `fail-${results.length}-customer.png`) }).catch(() => {});
    await admin.screenshot({ path: path.join(SHOTS, `fail-${results.length}-admin.png`) }).catch(() => {});
  }
}
const go = async (page, url) => { await page.goto(BASE + url); await page.waitForLoadState('networkidle'); };
const toast = (page, text) => page.getByRole('status').filter({ hasText: text }).first().waitFor();
const confirm = (page) => page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();

// A real image to upload, taken from the seeded catalogue.
const catalogue = await (await fetch(`${API}/products?limit=12&sort=price-desc`)).json();
const product = catalogue.data.items.find((p) => !p.name.startsWith('E2E'));
const image = path.join(SHOTS, 'upload.webp');
writeFileSync(image, Buffer.from(await (await fetch(new URL(product.image, API))).arrayBuffer()));
let orderId; let orderNumber;

await step('admin signs in and saves bank details in Settings', async () => {
  await go(admin, '/admin/login');
  await admin.getByLabel('Email address').fill(ADMIN.email);
  await admin.getByLabel('Password', { exact: true }).fill(ADMIN.password);
  await admin.getByRole('button', { name: 'Login' }).click();
  await admin.getByRole('heading', { name: 'Dashboard' }).waitFor();
  await go(admin, '/admin/settings');
  await admin.getByLabel('Bank name').fill('Test Bank');
  await admin.getByLabel('Account name').fill('Atelier Test');
  await admin.getByLabel('Account number').fill('000123456789');
  await admin.getByRole('button', { name: 'Save settings' }).first().click();
  await toast(admin, /saved/i);
  await admin.reload();
  assert.equal(await admin.getByLabel('Account number').inputValue(), '000123456789');
});

await step('customer places a bank-transfer order and uploads a receipt', async () => {
  await go(customer, '/register');
  await customer.getByLabel('First name').fill('Kamala');
  await customer.getByLabel('Last name').fill('Silva');
  await customer.getByLabel('Email address', { exact: true }).fill(email);
  await customer.getByLabel('Phone number').fill('0719876543');
  await customer.getByLabel('Password', { exact: true }).fill(password);
  await customer.getByLabel('Confirm password').fill(password);
  await customer.getByLabel(/I agree/).check();
  await customer.getByRole('button', { name: 'Register' }).click();
  await customer.waitForURL(/\/account/);
  await go(customer, `/product/${product.slug}`);
  await customer.getByRole('group', { name: 'Size' }).locator('button:not([disabled])').first().click();
  await customer.getByRole('button', { name: 'Add to cart' }).click();
  await customer.getByRole('dialog', { name: 'Your bag' }).waitFor();
  await go(customer, '/checkout');
  await customer.getByRole('button', { name: 'Continue' }).click();
  await customer.getByLabel('House number').fill('7');
  await customer.getByLabel('Street address').fill('Lake Road');
  await customer.getByLabel('City').fill('Kandy');
  await customer.getByLabel('District').selectOption('Kandy');
  await customer.getByRole('button', { name: 'Continue' }).click();
  await customer.getByRole('radio', { name: /standard delivery/i }).waitFor();
  await customer.getByRole('button', { name: 'Continue' }).click();
  await customer.getByRole('radio', { name: /bank transfer/i }).check();
  await customer.getByRole('button', { name: 'Review order' }).click();
  await customer.getByRole('button', { name: /place order/i }).click();
  await customer.waitForURL(/order-success/);
  orderId = customer.url().split('/').pop();
  orderNumber = (await customer.getByText(/ATL-\d{4}-\d{6}/).first().innerText()).match(/ATL-\d{4}-\d{6}/)[0];
  await customer.getByText('000123456789').waitFor();
  await customer.getByLabel(/Receipt \(/).setInputFiles(image);
  await customer.getByRole('button', { name: /upload/i }).click();
  await customer.getByText('Receipt received. We will verify your payment.', { exact: true }).waitFor();
});

await step('admin downloads the receipt, verifies payment and delivers the order', async () => {
  await go(admin, `/admin/orders/${orderId}`);
  const [file] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'Download receipt' }).click()]);
  assert.ok(statSync(await file.path()).size > 500);
  await admin.getByRole('button', { name: 'Verify payment' }).click();
  await confirm(admin);
  await admin.getByText('Paid', { exact: true }).first().waitFor();
  for (const [button, label] of [['Confirm order', 'Confirmed'], ['Mark Processing', 'Processing'], ['Mark Packed', 'Packed'], ['Mark Shipped', 'Shipped'], ['Mark Out for Delivery', 'Out for Delivery'], ['Mark Delivered', 'Delivered']]) {
    await admin.getByRole('button', { name: button, exact: true }).click();
    await toast(admin, `Order marked ${label}`);
  }
});

await step('customer reviews the item and the admin approves it', async () => {
  await go(customer, `/product/${product.slug}`);
  const form = customer.locator('#reviews form');
  await form.waitFor();
  await form.getByRole('radio', { name: '5 stars' }).click();
  await form.getByLabel('Your review').fill(`Lovely fabric and fit ${stamp}`);
  await form.getByRole('button', { name: 'Submit review' }).click();
  await customer.getByText(/Your review \(pending\)/).waitFor();
  await go(admin, `/admin/reviews?q=${stamp}`);
  await admin.getByRole('row').filter({ hasText: String(stamp) }).getByRole('button', { name: 'Approve' }).click();
  await admin.getByRole('row').filter({ hasText: String(stamp) }).getByText('approved').waitFor();
  await customer.reload();
  await customer.locator('#reviews').getByText(`Lovely fabric and fit ${stamp}`).first().waitFor();
});

await step('return request is approved, received and refunded', async () => {
  await go(customer, `/account/orders/${orderId}`);
  await customer.getByRole('button', { name: 'Request a return' }).click();
  await customer.getByLabel('Reason').selectOption('Wrong size');
  await customer.getByRole('button', { name: 'Send request' }).click();
  await customer.getByText(/Return requested/i).first().waitFor();
  await go(admin, '/admin/returns');
  const row = admin.getByRole('row').filter({ hasText: orderNumber });
  await row.getByRole('button', { name: 'Approve' }).click();
  await confirm(admin);
  await row.getByRole('button', { name: 'Items received' }).click();
  await confirm(admin);
  await row.getByText('completed').waitFor();
  await go(admin, `/admin/orders/${orderId}`);
  await admin.getByLabel('Refund reference').fill(`REF-${stamp}`);
  await admin.getByRole('button', { name: 'Record refund' }).click();
  await confirm(admin);
  await admin.getByText(`REF-${stamp}`).first().waitFor();
});

await step('forgotten password can be reset from the development mail file', async () => {
  await go(customer, '/account');
  await customer.getByRole('button', { name: 'Logout' }).click();
  await customer.waitForURL(/\/login/);
  await go(customer, '/forgot-password');
  await customer.getByLabel('Email address', { exact: true }).fill(email);
  await customer.getByRole('button', { name: 'Send reset link' }).click();
  await customer.getByRole('status').filter({ hasText: /dev-mail|reset/i }).first().waitFor();
  const mail = readdirSync(MAIL).map((f) => path.join(MAIL, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
    .map((f) => readFileSync(f, 'utf8')).find((t) => t.includes(email));
  const token = mail.match(/reset-password\?token=([A-Za-z0-9_-]+)/)[1];
  password = 'N3w!Passw0rd-long';
  await go(customer, `/reset-password?token=${token}`);
  await customer.getByLabel('New password').fill(password);
  await customer.getByLabel('Confirm password').fill(password);
  await customer.getByRole('button', { name: 'Reset password' }).click();
  await customer.waitForURL(/\/login/);
  await customer.getByLabel('Email address', { exact: true }).first().fill(email);
  await customer.getByLabel('Password', { exact: true }).fill(password);
  await customer.getByRole('button', { name: 'Login' }).click();
  await customer.waitForURL(/\/account/);
});

await step('admin adds a homepage banner with an image, then removes it', async () => {
  await go(admin, '/admin/banners');
  await admin.getByRole('button', { name: 'Add new' }).click();
  await admin.getByLabel('Headline').fill(`Flows banner ${stamp}`);
  await admin.getByRole('dialog').locator('input[type=file]').setInputFiles(image);
  await admin.getByRole('dialog').locator('img').waitFor();
  await admin.getByRole('button', { name: 'Save' }).click();
  await toast(admin, 'Created');
  await go(customer, '/');
  await customer.getByText(`Flows banner ${stamp}`).first().waitFor({ state: 'attached' });
  await go(admin, '/admin/banners');
  const row = admin.getByRole('row').filter({ hasText: String(stamp) });
  await row.getByRole('button', { name: 'Delete' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await toast(admin, 'Deleted');
});

await browser.close();
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
console.log(`\nBrowser errors and HTTP >= 400 seen:\n${[...new Set(problems)].slice(0, 30).join('\n') || 'none'}`);
process.exit(failed ? 1 : 0);
