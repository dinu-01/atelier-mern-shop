/**
 * End-to-end walkthrough of the customer site and admin panel.
 * Needs: MongoDB, a seeded database, the API on :5000 and the site on :5173.
 * Env: BASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, SHOTS (folder for screenshots).
 */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:5173';
const SHOTS = process.env.SHOTS || 'screenshots';
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
assert.ok(ADMIN.email && ADMIN.password, 'Set ADMIN_EMAIL and ADMIN_PASSWORD');
mkdirSync(SHOTS, { recursive: true });

const results = [];
const problems = [];
const calls = new Map();
const stamp = Date.now();
const email = `e2e.${stamp}@example.com`;
const password = 'Str0ng!Passw0rd';

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 850 } });
const page = await context.newPage();
page.setDefaultTimeout(12000);
page.on('request', (r) => { if (r.url().includes('/api/')) { const k = `${r.method()} ${new URL(r.url()).pathname.replace(/[a-f0-9]{24}/g, ':id')}`; calls.set(k, (calls.get(k) || 0) + 1); } });
page.on('pageerror', (e) => problems.push(`page error @ ${page.url()}: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console @ ${page.url()}: ${m.text().slice(0, 300)}`); });
page.on('requestfailed', (r) => { if (!r.failure()?.errorText.includes('ABORTED')) problems.push(`request failed: ${r.url()} ${r.failure()?.errorText}`); });
page.on('response', async (r) => {
  if (r.status() < 400) return;
  const message = await r.json().then((b) => b.message).catch(() => '');
  problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url()} ${message}`);
});

async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); console.log('PASS', name); }
  catch (e) {
    results.push(['FAIL', name]);
    console.log('FAIL', name, '-', e.message.split('\n').slice(0, 30).join(' | '));
    await page.screenshot({ path: path.join(SHOTS, `fail-${results.length}.png`) }).catch(() => {});
  }
}
const go = async (url) => { await page.goto(BASE + url); await page.waitForLoadState('networkidle'); };
const shot = (name, fullPage = false) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });
const toast = (text) => page.getByRole('status').filter({ hasText: text }).first().waitFor();
const heading = (name) => page.getByRole('heading', { name }).first().waitFor();
const brokenImages = () => page.evaluate(async () => {
  const imgs = [...document.images];
  imgs.forEach((i) => { i.loading = 'eager'; });
  await Promise.all(imgs.map((i) => i.decode().catch(() => {})));
  return imgs.filter((i) => !i.naturalWidth || i.src.endsWith('/placeholder.svg')).map((i) => i.src);
});
let productUrl; let orderId; let orderNumber;

await step('home page renders with working images', async () => {
  await go('/');
  await heading(/new arrivals/i);
  assert.deepEqual(await brokenImages(), []);
  await shot('home', true);
});

await step('search, filter and sort products', async () => {
  await go('/shop/men');
  const count = () => page.locator('article').count();
  assert.ok((await count()) > 0);
  await page.getByLabel('Search within products').fill('zzzz-no-such-item');
  await heading(/nothing matches/i);
  await page.getByLabel('Search within products').fill('');
  await page.locator('article').first().waitFor();
  await Promise.all([page.waitForResponse((r) => r.url().includes('sort=price-asc')), page.getByLabel('Sort products').selectOption('price-asc')]);
  await page.locator('article').first().waitFor();
  const prices = await page.locator('article h3 + p span').allInnerTexts();
  const numbers = prices.map((t) => Number(t.replace(/[^\d.]/g, '').replace(/^\./, '')));
  assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b));
  await shot('shop');
});

await step('changing colour swaps the gallery, then add to cart as a guest', async () => {
  await go('/shop/women');
  await page.locator('article h3 a').first().click();
  await page.waitForURL(/\/product\//);
  productUrl = new URL(page.url()).pathname;
  const colours = page.getByRole('group', { name: /colour/i }).getByRole('button');
  await colours.first().waitFor();
  assert.ok((await colours.count()) > 1, 'needs two colours');
  const thumbs = () => page.locator('button[aria-label^="Show "] img').evaluateAll((els) => els.map((e) => e.getAttribute('src')));
  await colours.nth(0).click();
  const first = await thumbs();
  await colours.nth(1).click();
  const second = await thumbs();
  assert.ok(first.length >= 2 && second.length >= 2);
  assert.ok(second.every((src) => !first.includes(src)), 'gallery still shows the previous colour');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByText('Please choose a size').waitFor();
  await page.getByRole('group', { name: 'Size' }).locator('button:not([disabled])').first().click();
  await shot('product');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('dialog', { name: 'Your bag' }).waitFor();
  await page.keyboard.press('Escape');
});

await step('guest wishlist and cart: quantity and coupons', async () => {
  await page.getByRole('button', { name: 'Add to wishlist' }).click();
  await toast('Saved to wishlist');
  await go('/cart');
  await page.getByRole('button', { name: 'Increase quantity' }).click();
  await page.getByRole('group', { name: 'Quantity' }).getByText('2').waitFor();
  await page.getByLabel('Coupon code').fill('NOPE123');
  await page.getByRole('button', { name: 'Apply' }).click();
  await page.getByRole('status').filter({ hasText: /coupon|valid|found/i }).first().waitFor();
  await page.getByLabel('Coupon code').fill('WELCOME10');
  await page.getByRole('button', { name: 'Apply' }).click();
  await page.getByText('Coupon discount').waitFor();
  await shot('cart');
});

await step('register; guest cart and wishlist move to the account', async () => {
  await go('/register');
  await page.getByRole('button', { name: 'Register' }).click();
  await page.getByText('First name is required').waitFor();
  await page.getByLabel('First name').fill('Nimal');
  await page.getByLabel('Last name').fill('Perera');
  await page.getByLabel('Email address', { exact: true }).fill(email);
  await page.getByLabel('Phone number').fill('0771234567');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByLabel('Confirm password').fill(password);
  await page.getByLabel(/I agree/).check();
  await page.getByRole('button', { name: 'Register' }).click();
  await page.waitForURL(/\/account/);
  await page.getByRole('link', { name: 'Wishlist, 1 items' }).waitFor();
  await page.getByRole('button', { name: 'Shopping bag, 2 items' }).waitFor();
});

await step('session survives a reload', async () => {
  await page.reload();
  await heading(/hello, nimal/i);
});

await step('multi-step checkout places a cash-on-delivery order', async () => {
  await go('/checkout');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Recipient first name').fill('Nimal');
  await page.getByLabel('Recipient last name').fill('Perera');
  await page.getByLabel('Recipient phone').fill('0771234567');
  await page.getByLabel('House number').fill('12/A');
  await page.getByLabel('Street address').fill('Temple Road');
  await page.getByLabel('City').fill('Nugegoda');
  await page.getByLabel('District').selectOption('Colombo');
  await page.getByLabel('Save this address to my account').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: /standard delivery/i }).waitFor();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: /cash on delivery/i }).check();
  await page.getByRole('button', { name: 'Review order' }).click();
  await page.getByRole('button', { name: /place order/i }).waitFor();
  await shot('checkout-review', true);
  await page.getByRole('button', { name: /place order/i }).dblclick();
  await page.waitForURL(/order-success/);
  orderId = page.url().split('/').pop();
  orderNumber = (await page.getByText(/ATL-\d{4}-\d{6}/).first().innerText()).match(/ATL-\d{4}-\d{6}/)[0];
  await shot('order-success');
});

await step('order history has exactly one order, with invoice', async () => {
  await go('/account/orders');
  assert.equal(await page.getByRole('link', { name: /ATL-\d{4}-/ }).count(), 1);
  await go(`/account/orders/${orderId}`);
  await heading(orderNumber);
  await shot('order-detail', true);
  await page.getByRole('link', { name: 'Invoice' }).click();
  await page.getByText('Billed to').waitFor();
});

await step('customer is kept out of the admin area; sign out works', async () => {
  await go('/admin');
  await heading(/don't have access/i);
  await go('/account');
  await page.getByRole('button', { name: 'Logout' }).click();
  await page.waitForURL(/\/login/);
  await page.reload();
  await heading(/welcome back/i);
});

await step('wrong password is rejected, admin signs in', async () => {
  await go('/admin/login');
  await page.getByLabel('Email address').fill(ADMIN.email);
  await page.getByLabel('Password', { exact: true }).fill('wrong-Password1!');
  await page.getByRole('button', { name: 'Login' }).click();
  await toast('Incorrect email or password');
  await page.getByLabel('Password', { exact: true }).fill(ADMIN.password);
  await page.getByRole('button', { name: 'Login' }).click();
  await heading('Dashboard');
  await page.getByText('Total revenue').waitFor();
  await page.waitForLoadState('networkidle');
  await shot('admin-dashboard', true);
});

await step('every admin screen loads', async () => {
  for (const [url, title] of [['products', 'Products'], ['orders', 'Orders'], ['returns', 'Return requests'], ['customers', 'Customers'], ['coupons', 'Coupons'], ['delivery-rules', 'Delivery charges'],
    ['inventory', 'Inventory'], ['categories', 'Categories'], ['subcategories', 'Subcategories'], ['brands', 'Brands'], ['colours', 'Colour library'], ['sizes', 'Sizes'], ['reviews', 'Reviews'],
    ['banners', 'Banners & homepage'], ['newsletter', 'Newsletter subscribers'], ['reports', 'Reports'], ['settings', 'Settings'], ['notifications', 'Notifications'], ['audit-log', 'Audit log']]) {
    await go(`/admin/${url}`);
    await heading(title);
    assert.equal(await page.getByRole('alert').filter({ hasText: /wrong|cannot|failed/i }).count(), 0, url);
  }
  for (const type of ['products', 'categories', 'customers', 'inventory', 'low-stock', 'orders', 'payments', 'returns', 'profit']) {
    await go(`/admin/reports?type=${type}`);
    await page.locator('table').waitFor();
  }
});

await step('admin confirms the order', async () => {
  await go(`/admin/orders?q=${orderNumber}`);
  await page.getByRole('link', { name: 'Manage' }).click();
  await page.getByRole('button', { name: 'Confirm order' }).click();
  await toast('Order marked Confirmed');
  await page.getByRole('button', { name: 'Mark Processing' }).waitFor();
  await shot('admin-order', true);
});

await step('category create, edit and delete', async () => {
  await go('/admin/brands');
  await page.getByRole('button', { name: 'Add new' }).click();
  await page.getByLabel('Brand name').fill(`E2E Brand ${stamp}`);
  await page.getByRole('button', { name: 'Save' }).click();
  await toast('Created');
  await page.getByLabel('Search…', { exact: true }).last().fill(String(stamp));
  const row = page.getByRole('row').filter({ hasText: String(stamp) });
  await row.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Description').fill('Edited');
  await page.getByRole('button', { name: 'Save' }).click();
  await toast('Saved');
  await row.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await toast('Deleted');
});

// Two real image files for the upload test, taken from the seeded catalogue.
const catalogue = await (await fetch(`${process.env.API_URL || 'http://localhost:5000/api'}/products?limit=2`)).json();
const files = [];
for (const [i, product] of catalogue.data.items.entries()) {
  const src = new URL(product.image, process.env.API_URL || 'http://localhost:5000').href;
  const file = path.join(SHOTS, `upload-${i}.webp`);
  writeFileSync(file, Buffer.from(await (await fetch(src)).arrayBuffer()));
  files.push(file);
}
const name = `E2E Linen Shirt ${stamp}`;

await step('admin creates and publishes a product with images and stock', async () => {
  await go('/admin/products/new');
  await page.getByLabel('Product name').fill(name);
  await page.getByLabel('Product code').fill(`E2E-${stamp}`);
  await page.getByLabel('Main category').selectOption({ label: "Men's Fashion" });
  await page.getByLabel('Regular price').fill('5000');
  await page.getByLabel('Discount price').fill('4000');
  await page.getByText('20%', { exact: true }).waitFor();
  await page.getByLabel('From library').selectOption({ index: 1 });
  await page.locator('input[type=file]').first().setInputFiles(files);
  await page.getByText('Not uploaded yet').first().waitFor();
  await page.getByLabel('Size', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Stock quantity').fill('7');
  await page.getByRole('button', { name: 'Publish' }).first().click();
  await toast('Product published');
  await page.waitForURL(/\/edit$/);
  await heading(`Edit: ${name}`);
  await page.waitForLoadState('networkidle');
  await shot('admin-product-form', true);
});

await step('admin edits stock, then adds, replaces and deletes an image', async () => {
  await page.getByLabel('Stock quantity').fill('9');
  await page.getByRole('button', { name: 'Save product' }).first().click();
  await toast('Product saved');
  await page.locator('input[type=file][multiple]').first().setInputFiles(files[0]);
  await page.getByRole('button', { name: 'Save product' }).first().click();
  await page.getByRole('button', { name: 'Delete image' }).nth(2).waitFor();
  await page.waitForLoadState('networkidle');
  await page.getByText('Replace', { exact: true }).nth(2).locator('input').setInputFiles(files[1]);
  await toast('Image replaced');
  await page.getByRole('button', { name: 'Delete image' }).nth(2).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await toast('Image deleted');
  await page.reload();
  await page.getByLabel('Stock quantity').waitFor();
  assert.equal(await page.getByLabel('Stock quantity').inputValue(), '9');
  assert.equal(await page.getByRole('button', { name: 'Delete image' }).count(), 2);
  assert.deepEqual(await brokenImages(), []);
});

await step('the new product is on the storefront', async () => {
  await go(`/shop?q=${encodeURIComponent(name)}`);
  await page.getByRole('link', { name }).last().click();
  await heading(name);
  await page.getByText('Rs. 4,000').first().waitFor();
});

await step('no horizontal overflow at 320, 375, 425, 768 and 1920px', async () => {
  const shopPages = ['/', '/shop', '/shop/men', productUrl, '/cart', '/wishlist', '/collections', '/login', '/register', '/contact'];
  const adminPages = ['/admin', '/admin/products', '/admin/products/new', '/admin/orders', `/admin/orders/${orderId}`, '/admin/inventory', '/admin/settings', '/admin/reports', '/admin/banners', '/account', `/account/orders/${orderId}`];
  const bad = [];
  // Signed in as admin here; the storefront pages render the same for any role.
  for (const width of [320, 375, 425, 768, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    for (const url of [...shopPages.filter((u) => u !== '/login' && u !== '/register'), ...adminPages.filter((u) => !u.includes('/account/orders/'))]) {
      await go(url);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const wide = await page.evaluate(() => {
        const limit = document.documentElement.clientWidth + 1;
        const scrolls = (el) => { for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX) && p !== document.body) return true; return false; };
        return [...document.querySelectorAll('main *, header *')].filter((el) => el.getBoundingClientRect().right > limit && el.offsetParent && !scrolls(el)).slice(0, 2).map((el) => `${el.tagName}.${String(el.className).slice(0, 60)}`);
      });
      if (extra > 1 || wide.length) bad.push(`${width}px ${url} +${extra} ${wide.join(' ')}`);
      if (width === 320 && ['/', '/admin', '/admin/products/new'].includes(url)) await shot(`mobile-${url === '/' ? 'home' : url.replaceAll('/', '-').slice(1)}`);
    }
  }
  await page.setViewportSize({ width: 1366, height: 850 });
  assert.deepEqual(bad, []);
});

await browser.close();
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
console.log(`\nBrowser errors and HTTP >= 400 seen (some are deliberate, such as the wrong password):\n${[...new Set(problems)].slice(0, 40).join('\n') || 'none'}`);
console.log(`\nMost frequent API calls: ${[...calls].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${n}× ${k}`).join(', ')}`);
process.exit(failed ? 1 : 0);
