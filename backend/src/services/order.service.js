/**
 * Checkout without multi-document transactions (standalone MongoDB).
 *
 *  1. CheckoutAttempt (unique user+key) makes the request idempotent.
 *  2. An order is written with checkoutState=pending (invisible to customers and admins).
 *  3. Each line: reservation record, then an atomic conditional stock hold.
 *  4. Coupon redeemed atomically.
 *  5. checkoutState pending -> placed is the single commit point.
 *  6. Holds are committed, payment record created, cart cleared.
 *
 * Failure before step 5 is compensated; anything left behind by a crash is repaired by reconcile().
 * With MONGODB_TRANSACTIONS=true the same steps run inside one transaction.
 */
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Order, Cart, Coupon, Counter, CheckoutAttempt, InventoryReservation, Payment, Product, ORDER_STATUSES } from '../models/index.js';
import * as inventory from './inventory.service.js';
import { quote, getSettings } from './pricing.service.js';
import { notifyUser, notifyAdmins } from './notify.service.js';
import { fail, ApiError, sha256, formatLkr } from '../utils/core.js';

/** Test-only fault injection points. */
export const hooks = { afterHold: null, afterPlaced: null };

export async function nextOrderNumber() {
  const year = new Date().getFullYear();
  const c = await Counter.findOneAndUpdate({ _id: `order-${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
  return `ATL-${year}-${String(c.seq).padStart(6, '0')}`;
}

async function redeemCoupon(coupon, userId, orderId, session) {
  const conditions = [
    coupon.usageLimit ? { $lt: ['$usedCount', coupon.usageLimit] } : true,
    coupon.perCustomerLimit ? { $lt: [{ $size: { $filter: { input: { $ifNull: ['$redemptions', []] }, cond: { $eq: ['$$this.user', userId] } } } }, coupon.perCustomerLimit] } : true,
  ];
  const res = await Coupon.updateOne(
    { _id: coupon._id, status: 'active', 'redemptions.order': { $ne: orderId }, $expr: { $and: conditions } },
    { $inc: { usedCount: 1 }, $push: { redemptions: { user: userId, order: orderId, at: new Date() } } }, { session },
  );
  if (!res.modifiedCount) fail(409, 'That coupon has just reached its usage limit');
}
export const releaseCoupon = (orderId, session) =>
  Coupon.updateOne({ 'redemptions.order': orderId }, { $inc: { usedCount: -1 }, $pull: { redemptions: { order: orderId } } }, { session });

/** Undo an order that never reached the commit point. Safe to run repeatedly. */
export async function compensate(orderId, reason) {
  const claimed = await Order.findOneAndUpdate(
    { _id: orderId, checkoutState: { $in: ['pending', 'aborting', 'failed'] } },
    { checkoutState: 'aborting' }, { returnDocument: 'after' });
  if (!claimed) return false;
  for (const r of await InventoryReservation.find({ order: orderId, status: { $in: ['pending', 'held'] } })) await inventory.release(r);
  await releaseCoupon(orderId);
  await Order.updateOne({ _id: orderId }, { checkoutState: 'failed', stockState: 'none', status: 'Cancelled', $push: { history: { status: 'Cancelled', note: `Checkout failed: ${reason}` } } });
  return true;
}

/** Everything after the commit point. Idempotent, so reconcile() can finish it. */
export async function finalise(order, session) {
  for (const r of await InventoryReservation.find({ order: order._id, status: { $in: ['pending', 'held'] } }).session(session || null)) await inventory.commit(r, order, session);
  await Order.updateOne({ _id: order._id }, { stockState: 'committed' }, { session });
  await Payment.updateOne({ order: order._id }, { $setOnInsert: { method: order.paymentMethod, amount: order.grandTotal, status: order.paymentStatus } }, { upsert: true, session });
  await Cart.updateOne({ user: order.user }, { $pull: { items: { variantId: { $in: order.items.map((i) => i.variantId) } } }, $unset: { couponCode: 1 } }, { session });
}

async function place(ctx, session) {
  const { user, input, orderId, q } = ctx;
  const orderNumber = ctx.orderNumber;
  const [order] = await Order.create([{
    _id: orderId, orderNumber, user: user._id, idempotencyKey: ctx.key,
    customer: input.customer, address: input.address,
    deliveryMethod: input.deliveryMethod, deliveryEstimate: q.delivery.estimate,
    items: q.lines.map((l) => ({ product: l.productId, ...l })),
    subtotal: q.subtotal, savings: q.savings, couponCode: q.couponCode, couponDiscount: q.couponDiscount, deliveryFee: q.deliveryFee, grandTotal: q.grandTotal,
    paymentMethod: input.paymentMethod, paymentStatus: 'Pending', status: 'Pending', checkoutState: 'pending', stockState: 'none',
    history: [{ status: 'Pending', by: user._id, byName: `${user.firstName} ${user.lastName}`, note: 'Order placed' }],
  }], { session });
  await CheckoutAttempt.updateOne({ user: user._id, key: ctx.key }, { order: orderId }, { session });

  for (const [index, line] of q.lines.entries()) {
    const [r] = await InventoryReservation.create([{ order: orderId, product: line.productId, variantId: line.variantId, quantity: line.quantity }], { session });
    if (!(await inventory.hold(r, session))) fail(409, `${line.name} (${line.colourName} / ${line.size}) just sold out. Please update your cart.`);
    await InventoryReservation.updateOne({ _id: r._id }, { status: 'held' }, { session });
    if (hooks.afterHold) await hooks.afterHold(index);
  }
  if (q.coupon) await redeemCoupon(q.coupon, user._id, orderId, session);

  const placed = await Order.findOneAndUpdate({ _id: order._id, checkoutState: 'pending' }, { checkoutState: 'placed', stockState: 'held', placedAt: new Date() }, { returnDocument: 'after', session });
  if (!placed) fail(409, 'Checkout timed out. Please try again.');
  return placed;
}

export async function placeOrder(user, input, key) {
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(key || '')) fail(400, 'A valid Idempotency-Key header is required');
  const requestHash = sha256(JSON.stringify([input.deliveryMethod, input.paymentMethod, input.address, input.customer]));
  try {
    await CheckoutAttempt.create({ user: user._id, key, requestHash });
  } catch (err) {
    if (err.code !== 11000) throw err;
    const attempt = await CheckoutAttempt.findOne({ user: user._id, key });
    if (attempt.requestHash !== requestHash) fail(422, 'This checkout key was already used for a different order');
    const existing = attempt.order && await Order.findOne({ _id: attempt.order, checkoutState: 'placed' });
    if (existing) return { order: existing, duplicate: true };
    const retry = await CheckoutAttempt.findOneAndUpdate({ _id: attempt._id, status: 'failed' }, { status: 'processing', $unset: { order: 1, error: 1 } });
    if (!retry) fail(409, 'This order is already being processed. Check "My orders" before trying again.');
  }

  const orderId = new mongoose.Types.ObjectId();
  let committed = false;
  try {
    const cart = await Cart.findOne({ user: user._id });
    if (!cart?.items.length) fail(422, 'Your cart is empty');
    const q = await quote({ items: cart.items, couponCode: cart.couponCode, district: input.address.district, deliveryMethod: input.deliveryMethod, userId: user._id });
    if (q.hasProblems) fail(409, `${q.lines.find((l) => l.problem).name}: ${q.lines.find((l) => l.problem).problem}`);
    if (q.couponError) fail(422, q.couponError);
    if (!q.delivery) fail(422, 'That delivery method is not available');
    if (input.expectedTotal !== undefined && Number(input.expectedTotal) !== q.grandTotal) fail(409, `Prices changed. The total is now ${formatLkr(q.grandTotal)}. Please review your order.`);
    const settings = await getSettings();
    const enabled = { cod: settings.enableCod, bank_transfer: settings.enableBankTransfer && settings.bank?.accountNumber, payhere: settings.enablePayhere };
    if (!enabled[input.paymentMethod]) fail(422, 'That payment method is not available');

    const ctx = { user, input, key, orderId, q, orderNumber: await nextOrderNumber() };
    let order;
    if (env.transactions) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => { order = await place(ctx, session); await finalise(order, session); });
      } finally { await session.endSession(); }
      committed = true;
    } else {
      order = await place(ctx);
      committed = true;
      if (hooks.afterPlaced) await hooks.afterPlaced();
      // The order exists from here on. A failure now is repaired by reconcile(), not rolled back.
      await finalise(order).catch((err) => console.error(`Order ${order.orderNumber} needs reconciliation:`, err.message));
    }
    await CheckoutAttempt.updateOne({ user: user._id, key }, { status: 'completed', order: order._id });
    await notifyUser(user._id, { type: 'order', title: `Order ${order.orderNumber} received`, message: `Thank you. Your order total is ${formatLkr(order.grandTotal)}.`, link: `/account/orders/${order._id}` });
    await notifyAdmins({ type: 'new-order', title: 'New order', message: `${order.orderNumber} — ${formatLkr(order.grandTotal)}`, link: `/admin/orders/${order._id}` });
    return { order: await Order.findById(order._id), duplicate: false };
  } catch (err) {
    if (!committed) {
      await compensate(orderId, err.message).catch((e) => console.error('Compensation deferred to reconcile:', e.message));
      await CheckoutAttempt.updateOne({ user: user._id, key }, { status: 'failed', error: String(err.message).slice(0, 300) });
    }
    if (err instanceof ApiError || committed) throw err;
    console.error('Checkout failed:', err.message);
    throw new ApiError(500, 'We could not place your order. You have not been charged; please try again.');
  }
}

export const TRANSITIONS = {
  Pending: ['Confirmed', 'Cancelled'], Confirmed: ['Processing', 'Cancelled'], Processing: ['Packed', 'Cancelled'],
  Packed: ['Shipped', 'Cancelled'], Shipped: ['Out for Delivery', 'Delivered'], 'Out for Delivery': ['Delivered'],
  Delivered: ['Return Requested'], 'Return Requested': ['Returned', 'Delivered'], Returned: ['Refunded'], Cancelled: ['Refunded'], Refunded: [],
};
export function allowedNext(order) {
  let next = TRANSITIONS[order.status] || [];
  if (order.deliveryMethod === 'pickup' && order.status === 'Packed') next = ['Delivered', 'Cancelled'];
  if (order.status === 'Cancelled' && order.paymentStatus !== 'Paid') next = [];
  return next.filter((s) => ORDER_STATUSES.includes(s));
}

/** Puts committed stock back exactly once, however many times it is called. */
export async function restoreStock(orderId, reason) {
  const order = await Order.findOneAndUpdate({ _id: orderId, stockState: { $in: ['held', 'committed', 'restoring'] } }, { stockState: 'restoring' }, { returnDocument: 'after' });
  if (!order) return false;
  for (const r of await InventoryReservation.find({ order: orderId, status: { $ne: 'restored' } })) {
    if (r.status === 'committed') await inventory.restock(r, order, reason);
    else if (['pending', 'held'].includes(r.status)) await inventory.release(r);
  }
  await Order.updateOne({ _id: orderId }, { stockState: 'restored' });
  return true;
}

/** The only way an order's status changes. Atomic on the current status, so two requests cannot both win. */
export async function transition(order, to, actor, note = '', { force = false } = {}) {
  if (!force && !allowedNext(order).includes(to)) fail(422, `An order cannot move from ${order.status} to ${to}`);
  if (['Shipped', 'Out for Delivery'].includes(to) && order.paymentMethod !== 'cod' && order.paymentStatus !== 'Paid') fail(422, 'Payment must be verified before this order is shipped');
  if (to === 'Delivered' && order.deliveryMethod === 'pickup' && order.paymentMethod !== 'cod' && order.paymentStatus !== 'Paid') fail(422, 'Payment must be verified first');
  if (to === 'Refunded' && order.paymentStatus !== 'Refunded') fail(422, 'Record the verified refund first');
  const set = { status: to };
  if (to === 'Delivered') {
    set.deliveredAt = order.deliveredAt || new Date();
    if (order.paymentMethod === 'cod' && order.paymentStatus === 'Pending') set.paymentStatus = 'Paid';
  }
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    { $set: set, $push: { history: { status: to, by: actor?._id, byName: actor ? `${actor.firstName} ${actor.lastName}` : 'System', note } } },
    { returnDocument: 'after' });
  if (!updated) fail(409, 'This order was just updated by someone else. Reload and try again.');
  if (set.paymentStatus) await Payment.updateOne({ order: order._id }, { status: set.paymentStatus, verifiedAt: new Date(), verifiedBy: actor?._id });
  if (to === 'Cancelled') { await restoreStock(order._id, `Order ${order.orderNumber} cancelled`); await releaseCoupon(order._id); }
  const titles = { Shipped: 'Your order has shipped', Delivered: 'Your order was delivered', Cancelled: 'Your order was cancelled' };
  await notifyUser(order.user, { type: 'order-status', title: titles[to] || `Order ${order.orderNumber}: ${to}`, message: `Order ${order.orderNumber} is now "${to}".`, link: `/account/orders/${order._id}` });
  return updated;
}

/** Repairs anything an interrupted request left behind. */
export async function reconcile({ olderThanMs = 2 * 60000 } = {}) {
  const cutoff = new Date(Date.now() - olderThanMs);
  const result = { aborted: 0, finalised: 0, restored: 0, expired: 0 };
  for (const o of await Order.find({ checkoutState: { $in: ['pending', 'aborting'] }, createdAt: { $lte: cutoff } }).select('_id')) {
    if (await compensate(o._id, 'interrupted checkout')) result.aborted += 1;
  }
  await CheckoutAttempt.updateMany({ status: 'processing', updatedAt: { $lte: cutoff } }, [{ $set: { status: 'failed' } }], { updatePipeline: true });
  for (const attempt of await CheckoutAttempt.find({ status: 'failed', order: { $ne: null }, updatedAt: { $gte: new Date(Date.now() - 86400000) } })) {
    if (await Order.exists({ _id: attempt.order, checkoutState: 'placed' })) await CheckoutAttempt.updateOne({ _id: attempt._id }, { status: 'completed' });
  }
  for (const o of await Order.find({ checkoutState: 'placed', stockState: 'held', placedAt: { $lte: cutoff }, status: { $ne: 'Cancelled' } })) { await finalise(o); result.finalised += 1; }
  for (const o of await Order.find({ checkoutState: 'placed', stockState: { $in: ['held', 'committed', 'restoring'] }, status: 'Cancelled' }).select('_id orderNumber')) {
    if (await restoreStock(o._id, `Order ${o.orderNumber} cancelled`)) result.restored += 1;
  }
  // Unpaid online-payment orders must not hold stock forever.
  const stale = new Date(Date.now() - 60 * 60000);
  for (const o of await Order.find({ checkoutState: 'placed', paymentMethod: 'payhere', status: 'Pending', paymentStatus: { $in: ['Pending', 'Failed'] }, placedAt: { $lte: stale } })) {
    await transition(o, 'Cancelled', null, 'Online payment was not completed'); result.expired += 1;
  }
  // End a finished flash sale: remove the sale price so it really ends.
  const settings = await getSettings();
  if (settings.flashSale?.enabled && settings.flashSale.endsAt && settings.flashSale.endsAt <= new Date()) {
    for (const p of await Product.find({ isFlashSale: true })) { p.discountPrice = undefined; p.isFlashSale = false; await p.save(); }
    settings.flashSale.enabled = false; await settings.save();
  }
  return result;
}
