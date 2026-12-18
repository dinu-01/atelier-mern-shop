import { start, stop, api, admin, customer, auth, baseData, product, variantOf, addToCart, checkout, delivery, key, png, m, env } from './helpers.js';
import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

const { hooks, reconcile, compensate } = await import('../src/services/order.service.js');
let cats; let adm;
before(async () => { await start(); cats = await baseData(); adm = await admin(); });
after(stop);
afterEach(() => { hooks.afterHold = null; hooks.afterPlaced = null; });

const order = async (token, prod, qty = 1, over = {}) => {
  const added = await addToCart(token, prod, qty);
  assert.equal(added.status, 201, added.body.message);
  const res = await checkout(token, over);
  assert.equal(res.status, 201, res.body.message);
  return res.body.data.order;
};
const status = (id, s) => api().patch(`/api/admin/orders/${id}/status`).set(auth(adm)).send({ status: s });
const advance = async (id, ...steps) => { for (const s of steps) { const r = await status(id, s); assert.equal(r.status, 200, `${s}: ${r.body.message}`); } };
const stockState = async (id) => { const v = await variantOf(id); return [v.stock, v.reservedQuantity, v.holds.length]; };

describe('cart and coupons', () => {
  it('stores the exact variant, caps quantity to stock and ignores client prices', async () => {
    const c = await customer(); const p = await product(cats, { stock: 3, sizes: ['S', 'M'] });
    assert.equal((await addToCart(c.token, p, 4)).status, 409);
    const res = await api().post('/api/cart/items').set(auth(c.token)).send({ productId: p._id, variantId: p.colours[0].variants[1]._id, quantity: 2, price: 1 });
    assert.equal(res.body.data.lines[0].size, 'M');
    assert.equal(res.body.data.subtotal, 600000);
    const item = res.body.data.lines[0].variantId;
    assert.equal((await api().patch(`/api/cart/items/${item}`).set(auth(c.token)).send({ quantity: 3 })).body.data.subtotal, 900000);
    assert.equal((await api().delete(`/api/cart/items/${item}`).set(auth(c.token))).body.data.lines.length, 0);
    await addToCart(c.token, p, 1);
    assert.equal((await api().delete('/api/cart').set(auth(c.token))).body.data.lines.length, 0);
  });
  it('prices a guest cart and merges it without doubling', async () => {
    const c = await customer(); const p = await product(cats);
    const items = [{ productId: String(p._id), variantId: String(p.colours[0].variants[0]._id), quantity: 2 }];
    assert.equal((await api().post('/api/cart/quote').send({ items })).body.data.subtotal, 600000);
    await api().post('/api/cart/merge').set(auth(c.token)).send({ items });
    const res = await api().post('/api/cart/merge').set(auth(c.token)).send({ items });
    assert.equal(res.body.data.lines[0].quantity, 2);
  });
  it('applies valid coupons and rejects invalid ones', async () => {
    const c = await customer(); const p = await product(cats);
    await m.Coupon.create([{ code: 'TEN', type: 'percentage', value: 10, maxDiscount: 20000 }, { code: 'OLD', type: 'fixed', value: 1000, expiresAt: new Date(0) }, { code: 'BIG', type: 'fixed', value: 1000, minOrder: 99999999 }]);
    await addToCart(c.token, p, 1);
    const apply = (code) => api().post('/api/cart/apply-coupon').set(auth(c.token)).send({ code });
    for (const code of ['NOPE', 'OLD', 'BIG']) assert.equal((await apply(code)).status, 422, code);
    assert.equal((await apply('ten')).body.data.couponDiscount, 20000);
    assert.equal((await api().delete('/api/cart/coupon').set(auth(c.token))).body.data.couponDiscount, 0);
  });
});

describe('checkout', () => {
  it('places a cash-on-delivery order with server prices, delivery fee, snapshot and number', async () => {
    const c = await customer(); const p = await product(cats);
    const o = await order(c.token, p, 2);
    assert.match(o.orderNumber, /^ATL-\d{4}-\d{6}$/);
    assert.deepEqual([o.subtotal, o.deliveryFee, o.grandTotal], [600000, 30000, 630000]);
    assert.equal(o.customer.phone, '0771234567');
    assert.equal(o.items[0].costPrice, undefined);
    assert.deepEqual(await stockState(p._id), [8, 0, 0]);
    assert.equal((await api().get('/api/cart').set(auth(c.token))).body.data.lines.length, 0);
    await m.Product.updateOne({ _id: p._id }, { name: 'Renamed', sellingPrice: 1, regularPrice: 1 });
    const again = (await api().get(`/api/orders/${o._id}`).set(auth(c.token))).body.data;
    assert.equal(again.items[0].name, p.name);
    assert.equal(again.items[0].unitPrice, 300000);
  });
  it('calculates district, province, default, express and free delivery', async () => {
    const c = await customer(); const p = await product(cats, { stock: 20 });
    await addToCart(c.token, p, 1);
    const fee = async (district, deliveryMethod = 'standard') => (await api().get(`/api/checkout/quote?district=${district}&deliveryMethod=${deliveryMethod}`).set(auth(c.token))).body.data.deliveryFee;
    assert.equal(await fee('Colombo'), 30000);
    assert.equal(await fee('Gampaha'), 35000);
    assert.equal(await fee('Jaffna'), 45000);
    assert.equal(await fee('Colombo', 'express'), 95000);
    await addToCart(c.token, p, 6);
    assert.equal(await fee('Colombo'), 0);
  });
  it('refuses a stale total, a bad address and a missing idempotency key', async () => {
    const c = await customer(); const p = await product(cats);
    await addToCart(c.token, p, 1);
    assert.equal((await checkout(c.token, { expectedTotal: 1 })).status, 409);
    assert.equal((await checkout(c.token, { address: { ...delivery.address, province: 'Uva' } })).status, 422);
    assert.equal((await api().post('/api/orders').set(auth(c.token)).send(delivery)).status, 400);
    assert.deepEqual(await stockState(p._id), [10, 0, 0]);
  });
  it('never oversells when many customers buy the last items at once', async () => {
    const p = await product(cats, { stock: 3 });
    const buyers = await Promise.all(Array.from({ length: 8 }, () => customer()));
    await Promise.all(buyers.map((b) => addToCart(b.token, p, 1)));
    const results = await Promise.all(buyers.map((b) => checkout(b.token)));
    const codes = results.map((r) => r.status);
    assert.equal(codes.filter((s) => s === 201).length, 3, codes.join());
    assert.equal(codes.filter((s) => s === 409).length, 5, codes.join());
    assert.deepEqual(await stockState(p._id), [0, 0, 0]);
    assert.equal(await m.Order.countDocuments({ 'items.product': p._id, checkoutState: 'placed' }), 3);
    const numbers = results.filter((r) => r.status === 201).map((r) => r.body.data.order.orderNumber);
    assert.equal(new Set(numbers).size, 3);
  });
  it('creates one order for repeated and simultaneous submissions', async () => {
    const c = await customer(); const p = await product(cats);
    await addToCart(c.token, p, 1);
    const idem = key();
    const burst = await Promise.all([1, 2, 3, 4].map(() => checkout(c.token, {}, idem)));
    assert.equal(burst.filter((r) => r.status === 201).length, 1, burst.map((r) => r.status).join());
    const later = await checkout(c.token, {}, idem);
    assert.equal(later.status, 200);
    assert.equal(later.body.data.duplicate, true);
    assert.equal(await m.Order.countDocuments({ user: c.user.id }), 1);
    assert.deepEqual(await stockState(p._id), [9, 0, 0]);
    assert.equal((await checkout(c.token, { paymentMethod: 'bank_transfer' }, idem)).status, 422);
  });
  it('gives back every item and the coupon when checkout fails part-way', async () => {
    const c = await customer(); const a = await product(cats); const b = await product(cats);
    await m.Coupon.create({ code: 'PART', type: 'fixed', value: 1000 });
    await addToCart(c.token, a, 2); await addToCart(c.token, b, 1);
    await api().post('/api/cart/apply-coupon').set(auth(c.token)).send({ code: 'PART' });
    hooks.afterHold = async (i) => { if (i === 1) throw new Error('simulated database failure'); };
    const idem = key();
    const failed = await checkout(c.token, {}, idem);
    assert.equal(failed.status, env.transactions ? failed.status : 500);
    assert.ok(failed.status >= 400);
    assert.deepEqual(await stockState(a._id), [10, 0, 0]);
    assert.deepEqual(await stockState(b._id), [10, 0, 0]);
    assert.equal((await m.Coupon.findOne({ code: 'PART' })).usedCount, 0);
    assert.equal(await m.Order.countDocuments({ user: c.user.id, checkoutState: 'placed' }), 0);
    assert.equal((await api().get('/api/orders/my-orders').set(auth(c.token))).body.data.total, 0);
    assert.equal((await api().get('/api/cart').set(auth(c.token))).body.data.lines.length, 2, 'cart is kept');
    hooks.afterHold = null;
    assert.equal((await checkout(c.token, {}, idem)).status, 201, 'the same key can be retried');
    assert.deepEqual(await stockState(a._id), [8, 0, 0]);
  });
  it('recovers a checkout that died before the order was placed', { skip: env.transactions && 'standalone mode only' }, async () => {
    const c = await customer(); const p = await product(cats);
    await addToCart(c.token, p, 3);
    let release;
    hooks.afterHold = () => new Promise((resolve) => { release = resolve; }); // the request "hangs"
    const pending = checkout(c.token).then((r) => r);
    while (!release) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(await stockState(p._id), [7, 3, 1]);
    assert.equal((await reconcile({ olderThanMs: 0 })).aborted, 1);
    assert.deepEqual(await stockState(p._id), [10, 0, 0]);
    release();
    assert.equal((await pending).status, 409, 'the late request cannot resurrect the order');
    assert.deepEqual(await stockState(p._id), [10, 0, 0]);
    await reconcile({ olderThanMs: 0 });
    assert.deepEqual(await stockState(p._id), [10, 0, 0], 'running twice changes nothing');
  });
  it('finishes an order that died just after it was placed', { skip: env.transactions && 'standalone mode only' }, async () => {
    const c = await customer(); const p = await product(cats);
    await addToCart(c.token, p, 2);
    hooks.afterPlaced = async () => { throw new Error('process crashed'); };
    const idem = key();
    await checkout(c.token, {}, idem);
    assert.deepEqual(await stockState(p._id), [8, 2, 1]);
    assert.equal((await reconcile({ olderThanMs: 0 })).finalised, 1);
    assert.deepEqual(await stockState(p._id), [8, 0, 0]);
    hooks.afterPlaced = null;
    const retry = await checkout(c.token, {}, idem);
    assert.equal(retry.body.data.duplicate, true);
    assert.equal(await m.Order.countDocuments({ user: c.user.id }), 1);
  });
  it('never lets two customers share a single-use coupon', async () => {
    const p = await product(cats);
    await m.Coupon.create({ code: 'ONCE', type: 'fixed', value: 1000, usageLimit: 1 });
    const buyers = await Promise.all([customer(), customer()]);
    for (const b of buyers) { await addToCart(b.token, p, 1); await api().post('/api/cart/apply-coupon').set(auth(b.token)).send({ code: 'ONCE' }); }
    const results = await Promise.all(buyers.map((b) => checkout(b.token)));
    assert.equal(results.filter((r) => r.status === 201).length, 1, results.map((r) => r.body.message).join(' | '));
    assert.equal((await m.Coupon.findOne({ code: 'ONCE' })).usedCount, 1);
    assert.deepEqual(await stockState(p._id), [9, 0, 0]);
  });
});

describe('orders after checkout', () => {
  it('only shows customers their own orders', async () => {
    const a = await customer(); const b = await customer(); const p = await product(cats);
    const o = await order(a.token, p);
    for (const [method, url] of [['get', ''], ['post', '/cancel'], ['post', '/return'], ['post', '/reorder'], ['get', '/receipt'], ['post', '/payhere']]) {
      assert.equal((await api()[method](`/api/orders/${o._id}${url}`).set(auth(b.token))).status, 404, url);
    }
  });
  it('cancels once and restores stock exactly once', async () => {
    const c = await customer(); const p = await product(cats);
    const o = await order(c.token, p, 4);
    const results = await Promise.all([1, 2, 3].map(() => api().post(`/api/orders/${o._id}/cancel`).set(auth(c.token))));
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    assert.deepEqual(await stockState(p._id), [10, 0, 0]);
    await reconcile({ olderThanMs: 0 });
    assert.deepEqual(await stockState(p._id), [10, 0, 0]);
    assert.equal(await compensate(o._id, 'late'), false);
  });
  it('enforces the status workflow and records history', async () => {
    const c = await customer(); const p = await product(cats);
    const o = await order(c.token, p);
    assert.equal((await status(o._id, 'Delivered')).status, 422);
    await advance(o._id, 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered');
    const full = (await api().get(`/api/admin/orders/${o._id}`).set(auth(adm))).body.data;
    assert.equal(full.paymentStatus, 'Paid');
    assert.equal(full.history.length, 7);
    assert.ok(full.history.every((h) => h.at && h.byName));
    assert.equal((await api().post(`/api/orders/${o._id}/cancel`).set(auth(c.token))).status, 422);
    assert.equal((await api().patch(`/api/admin/orders/${o._id}/tracking`).set(auth(adm)).send({ courier: 'X', number: '1', url: 'javascript:x' })).status, 422);
    assert.equal((await api().patch(`/api/admin/orders/${o._id}/tracking`).set(auth(adm)).send({ courier: 'X', number: 'TRK1' })).status, 200);
  });
  it('handles review, return, restock and refund for a delivered order', async () => {
    const c = await customer(); const p = await product(cats);
    const review = () => api().post('/api/reviews').set(auth(c.token)).field('productId', String(p._id)).field('rating', '5').field('body', 'Lovely fabric and fit');
    const o = await order(c.token, p, 2);
    assert.equal((await review()).status, 403);
    await advance(o._id, 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Delivered');
    const made = await review();
    assert.equal(made.status, 201, made.body.message);
    assert.equal((await review()).status, 409);
    assert.equal((await api().patch(`/api/admin/reviews/${made.body.data._id}`).set(auth(adm)).send({ status: 'approved' })).status, 200);
    assert.equal((await m.Product.findById(p._id)).ratingAverage, 5);
    assert.equal((await api().post(`/api/orders/${o._id}/return`).set(auth(c.token)).send({ reason: 'Wrong size' })).status, 201);
    assert.equal((await status(o._id, 'Returned')).status, 422);
    const ret = (await api().get('/api/admin/returns').set(auth(adm))).body.data.items[0];
    const act = (action) => api().patch(`/api/admin/returns/${ret._id}`).set(auth(adm)).send({ action });
    assert.equal((await act('approve')).status, 200);
    assert.equal((await act('complete')).status, 200);
    assert.equal((await act('complete')).status, 409);
    assert.deepEqual(await stockState(p._id), [10, 0, 0]);
    const pay = (body) => api().patch(`/api/admin/orders/${o._id}/payment`).set(auth(adm)).send(body);
    assert.equal((await pay({ action: 'refund', amount: 99999999, reference: 'R1' })).status, 422);
    const refunded = await pay({ action: 'refund', amount: o.grandTotal, reference: 'R1' });
    assert.equal(refunded.body.data.status, 'Refunded');
    assert.equal(refunded.body.data.payment.refund.reference, 'R1');
  });
  it('verifies a bank transfer receipt and keeps it private', async () => {
    const c = await customer(); const p = await product(cats);
    const o = await order(c.token, p, 1, { paymentMethod: 'bank_transfer' });
    await advance(o._id, 'Confirmed', 'Processing', 'Packed');
    assert.equal((await status(o._id, 'Shipped')).status, 422, 'unpaid orders do not ship');
    const up = await api().post(`/api/orders/${o._id}/receipt`).set(auth(c.token)).attach('receipt', await png(), 'slip.png');
    assert.equal(up.status, 201, up.body.message);
    assert.equal(fs.readdirSync(env.privateDir).length, 1);
    assert.equal((await api().get(`/api/orders/${o._id}/receipt`)).status, 401);
    assert.equal((await api().get(`/api/admin/orders/${o._id}/receipt`).set(auth(adm))).status, 200);
    const pay = (action) => api().patch(`/api/admin/orders/${o._id}/payment`).set(auth(adm)).send({ action });
    assert.equal((await pay('reject')).body.data.paymentStatus, 'Rejected');
    await api().post(`/api/orders/${o._id}/receipt`).set(auth(c.token)).attach('receipt', Buffer.from('%PDF-1.4 test'), 'slip.pdf');
    assert.equal((await pay('verify')).body.data.paymentStatus, 'Paid');
    await advance(o._id, 'Shipped');
  });
  it('accepts an online payment only with a valid signature and amount', async () => {
    const c = await customer(); const p = await product(cats);
    const o = await order(c.token, p, 1, { paymentMethod: 'payhere' });
    const form = (await api().post(`/api/orders/${o._id}/payhere`).set(auth(c.token))).body.data;
    assert.equal(form.fields.amount, (o.grandTotal / 100).toFixed(2));
    const md5 = (s) => crypto.createHash('md5').update(s).digest('hex').toUpperCase();
    const body = { merchant_id: '1210000', order_id: o.orderNumber, payhere_amount: form.fields.amount, payhere_currency: 'LKR', status_code: '2', payment_id: 'PH1' };
    const sign = (b) => md5(b.merchant_id + b.order_id + b.payhere_amount + b.payhere_currency + b.status_code + md5('sandbox-secret'));
    const notify = (b) => api().post('/api/payments/payhere/notify').type('form').send(b);
    assert.equal((await notify({ ...body, md5sig: 'F'.repeat(32) })).status, 400);
    const cheap = { ...body, payhere_amount: '1.00' };
    assert.equal((await notify({ ...cheap, md5sig: sign(cheap) })).status, 400);
    assert.equal((await api().patch(`/api/admin/orders/${o._id}/payment`).set(auth(adm)).send({ action: 'mark-paid' })).status, 422);
    assert.equal((await notify({ ...body, md5sig: sign(body) })).status, 200);
    assert.equal((await m.Order.findById(o._id)).paymentStatus, 'Paid');
  });
  it('reorders what is still available', async () => {
    const c = await customer(); const p = await product(cats, { stock: 2 });
    const o = await order(c.token, p, 2);
    const res = await api().post(`/api/orders/${o._id}/reorder`).set(auth(c.token));
    assert.equal(res.body.data.added, 0);
    assert.equal(res.body.data.skipped.length, 1);
  });
  it('reports real numbers on the dashboard, reports and exports', async () => {
    const dash = (await api().get('/api/admin/dashboard').set(auth(adm))).body.data;
    const paid = await m.Order.aggregate([{ $match: { checkoutState: 'placed', paymentStatus: 'Paid', status: { $nin: ['Cancelled', 'Returned', 'Refunded'] } } }, { $group: { _id: null, v: { $sum: '$grandTotal' } } }]);
    assert.equal(dash.cards.revenue, paid[0].v);
    assert.equal(dash.cards.totalOrders, await m.Order.countDocuments({ checkoutState: 'placed' }));
    for (const type of ['sales', 'products', 'categories', 'customers', 'inventory', 'low-stock', 'orders', 'payments', 'returns', 'profit']) {
      const res = await api().get(`/api/admin/reports/${type}?from=2020-01-01&to=2099-01-01`).set(auth(adm));
      assert.equal(res.status, 200, `${type}: ${res.body.message}`);
      assert.ok(Array.isArray(res.body.data.rows), type);
      const csv = await api().get(`/api/admin/reports/${type}?format=csv`).set(auth(adm));
      assert.match(csv.headers['content-type'], /text\/csv/);
    }
    for (const group of ['weekly', 'monthly', 'yearly']) assert.equal((await api().get(`/api/admin/reports/sales?group=${group}`).set(auth(adm))).status, 200);
    assert.equal((await api().get('/api/admin/orders/export').set(auth(adm))).status, 200);
    assert.equal((await api().get('/api/admin/orders?q=ATL&status=Refunded&from=2020-01-01').set(auth(adm))).status, 200);
  });
  it('adjusts inventory with history and never goes negative', async () => {
    const p = await product(cats, { stock: 5 });
    const adjust = (type, quantity) => api().post('/api/admin/inventory/adjust').set(auth(adm)).send({ productId: p._id, variantId: p.colours[0].variants[0]._id, type, quantity, reason: 'count' });
    assert.equal((await adjust('out', 6)).status, 422);
    assert.equal((await adjust('in', 5)).body.data.stock, 10);
    assert.equal((await adjust('set', 1)).body.data.stock, 1);
    const log = (await api().get(`/api/admin/inventory/movements?product=${p._id}`).set(auth(adm))).body.data.items;
    assert.deepEqual(log.map((x) => [x.previous, x.change, x.next]), [[10, -9, 1], [5, 5, 10]]);
  });
});
