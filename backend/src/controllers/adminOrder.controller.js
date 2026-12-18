import mongoose from 'mongoose';
import { Order, Payment, ReturnRequest, User, RefreshSession, Address, Product, InventoryMovement, Review, Notification, AuditLog } from '../models/index.js';
import { ok, paged, fail, pageParams, rx, sendCsv, formatLkr } from '../utils/core.js';
import { transition, allowedNext, restoreStock } from '../services/order.service.js';
import { adjustStock } from '../services/inventory.service.js';
import { notifyUser } from '../services/notify.service.js';
import { removeIfUnused } from '../services/storage.service.js';
import { refreshRating } from './account.controller.js';
import { publicUser } from './auth.controller.js';

const day = (s, end) => new Date(`${s}T${end ? '23:59:59.999' : '00:00:00.000'}+05:30`);
export function dateRange(q) {
  const range = {};
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.from)) range.$gte = day(q.from);
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.to)) range.$lte = day(q.to, true);
  return Object.keys(range).length ? range : null;
}

function orderFilter(q) {
  const filter = { checkoutState: 'placed' };
  if (q.q) {
    const r = rx(q.q);
    filter.$or = [{ orderNumber: r }, { 'customer.email': r }, { 'customer.firstName': r }, { 'customer.lastName': r }, { 'customer.phone': r }];
  }
  if (q.status) filter.status = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (dateRange(q)) filter.placedAt = dateRange(q);
  return filter;
}

export async function listOrders(req, res) {
  const { page, limit, skip } = pageParams(req.query, 15);
  const filter = orderFilter(req.query);
  const [items, total] = await Promise.all([Order.find(filter).sort({ placedAt: -1 }).skip(skip).limit(limit), Order.countDocuments(filter)]);
  paged(res, items, total, page, limit);
}

export async function exportOrders(req, res) {
  const orders = await Order.find(orderFilter(req.query)).sort({ placedAt: -1 }).limit(10000);
  sendCsv(res, 'orders', [
    { key: 'orderNumber', label: 'Order' }, { key: 'date', label: 'Date' }, { key: 'name', label: 'Customer' }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' },
    { key: 'district', label: 'District' }, { key: 'items', label: 'Items' }, { key: 'status', label: 'Status' }, { key: 'paymentMethod', label: 'Method' }, { key: 'paymentStatus', label: 'Payment' },
    { key: 'grandTotal', label: 'Total (LKR)', money: true },
  ], orders.map((o) => ({ ...o.toObject(), date: o.placedAt, name: `${o.customer.firstName} ${o.customer.lastName}`, email: o.customer.email, phone: o.customer.phone, district: o.address.district, items: o.items.reduce((n, i) => n + i.quantity, 0) })));
}

const loadOrder = async (id) => (await Order.findOne({ _id: id, checkoutState: 'placed' })) || fail(404, 'Order not found');
async function orderView(order) {
  const [payment, returnRequest] = await Promise.all([Payment.findOne({ order: order._id }).populate('verifiedBy', 'firstName lastName'), ReturnRequest.findOne({ order: order._id })]);
  return { ...order.toObject(), payment, returnRequest, allowedNext: allowedNext(order).filter((s) => !['Return Requested', 'Returned'].includes(s) && !(order.status === 'Return Requested' && s === 'Delivered')) };
}
export const getOrder = async (req, res) => ok(res, await orderView(await loadOrder(req.params.id)));

export async function updateStatus(req, res) {
  const order = await loadOrder(req.params.id);
  const { status, note } = req.body;
  // Return statuses are driven by the return-request workflow so stock is handled correctly.
  if (['Return Requested', 'Returned'].includes(status) || order.status === 'Return Requested') fail(422, 'Manage this from the Returns page');
  const updated = await transition(order, status, req.user, String(note || '').slice(0, 300));
  ok(res, await orderView(updated), `Order marked ${status}`);
}

export async function updatePayment(req, res) {
  const order = await loadOrder(req.params.id);
  const { action } = req.body;
  const note = String(req.body.note || '').slice(0, 300);
  const reference = String(req.body.reference || '').slice(0, 100);
  const payment = await Payment.findOneAndUpdate({ order: order._id }, { $setOnInsert: { method: order.paymentMethod, amount: order.grandTotal, status: order.paymentStatus } }, { upsert: true, returnDocument: 'after' });
  let status;
  if (action === 'verify' || action === 'mark-paid') {
    if (order.paymentStatus === 'Paid' || order.paymentStatus === 'Refunded') fail(422, `Payment is already ${order.paymentStatus}`);
    if (order.paymentMethod === 'payhere') fail(422, 'Online payments are confirmed only by the verified gateway callback');
    if (order.status === 'Cancelled') fail(422, 'This order is cancelled');
    if (action === 'verify' && order.paymentStatus !== 'Pending Verification') fail(422, 'There is no receipt awaiting verification');
    status = 'Paid';
  } else if (action === 'reject') {
    if (order.paymentStatus !== 'Pending Verification') fail(422, 'There is no receipt awaiting verification');
    status = 'Rejected';
  } else if (action === 'refund') {
    if (order.paymentStatus !== 'Paid') fail(422, 'Only paid orders can be refunded');
    if (!['Returned', 'Cancelled'].includes(order.status)) fail(422, 'Cancel the order or complete the return before refunding');
    const amount = Number(req.body.amount);
    if (!Number.isInteger(amount) || amount <= 0 || amount > order.grandTotal) fail(422, `Refund amount must be between 0.01 and ${formatLkr(order.grandTotal)}`);
    if (!reference) fail(422, 'Enter the bank or gateway reference of the refund');
    payment.refund = { amount, reference, at: new Date(), by: req.user._id };
    status = 'Refunded';
  } else fail(422, 'Unknown payment action');
  // Claim on the current status so two admins cannot both act.
  const claimed = await Order.findOneAndUpdate({ _id: order._id, paymentStatus: order.paymentStatus },
    { paymentStatus: status, $push: { history: { status: order.status, by: req.user._id, byName: `${req.user.firstName} ${req.user.lastName}`, note: `Payment ${status}${note ? `: ${note}` : ''}` } } }, { returnDocument: 'after' });
  if (!claimed) fail(409, 'Payment was just updated. Reload and try again.');
  payment.set({ status, note, ...(reference ? { reference } : {}), verifiedBy: req.user._id, verifiedAt: new Date() });
  await payment.save();
  let result = claimed;
  if (status === 'Refunded') result = await transition(claimed, 'Refunded', req.user, `Refund ${reference}`, { force: true });
  else await notifyUser(order.user, { type: 'payment', title: status === 'Paid' ? 'Payment verified' : 'Payment could not be verified', message: status === 'Paid' ? `Payment for ${order.orderNumber} is confirmed.` : `Please upload a valid receipt for ${order.orderNumber}. ${note}`, link: `/account/orders/${order._id}` });
  ok(res, await orderView(result), 'Payment updated');
}

export async function updateTracking(req, res) {
  const order = await loadOrder(req.params.id);
  const tracking = { courier: String(req.body.courier || '').slice(0, 80), number: String(req.body.number || '').slice(0, 80), url: String(req.body.url || '').slice(0, 500) };
  if (tracking.url && !/^https?:\/\//i.test(tracking.url)) fail(422, 'Tracking link must start with https://');
  order.tracking = tracking;
  await order.save();
  if (tracking.number) await notifyUser(order.user, { type: 'shipping', title: 'Tracking number added', message: `${tracking.courier} ${tracking.number} for ${order.orderNumber}`, link: `/account/orders/${order._id}` });
  ok(res, await orderView(order), 'Tracking saved');
}

// ---------- returns ----------
export async function listReturns(req, res) {
  const { page, limit, skip } = pageParams(req.query, 15);
  const filter = req.query.status ? { status: req.query.status } : {};
  const [items, total] = await Promise.all([ReturnRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('order', 'orderNumber grandTotal status paymentStatus').populate('user', 'firstName lastName email'), ReturnRequest.countDocuments(filter)]);
  paged(res, items, total, page, limit);
}
export async function updateReturn(req, res) {
  const request = (await ReturnRequest.findById(req.params.id)) || fail(404, 'Return not found');
  const { action, restock = true } = req.body;
  const from = { approve: ['requested'], reject: ['requested', 'approved'], complete: ['approved'] }[action];
  if (!from) fail(422, 'Unknown action');
  const next = { approve: 'approved', reject: 'rejected', complete: 'completed' }[action];
  const claimed = await ReturnRequest.findOneAndUpdate({ _id: request._id, status: { $in: from } }, { status: next, adminNote: String(req.body.note || '').slice(0, 500), ...(action === 'complete' ? { restocked: Boolean(restock) } : {}) }, { returnDocument: 'after' });
  if (!claimed) fail(409, `A ${request.status} return cannot be ${next}`);
  const order = await loadOrder(request.order);
  if (action === 'reject') await transition(order, 'Delivered', req.user, 'Return rejected', { force: true });
  else if (action === 'complete') {
    await transition(order, 'Returned', req.user, 'Returned items received');
    if (restock) await restoreStock(order._id, `Return of ${order.orderNumber}`);
  } else await notifyUser(order.user, { type: 'return', title: 'Return approved', message: `Please send back the items from ${order.orderNumber}.`, link: `/account/orders/${order._id}` });
  ok(res, claimed, `Return ${next}`);
}

// ---------- customers ----------
export const SPEND_MATCH = { checkoutState: 'placed', paymentStatus: 'Paid', status: { $nin: ['Cancelled', 'Returned', 'Refunded'] } };
async function spendFor(ids) {
  const rows = await Order.aggregate([{ $match: { ...SPEND_MATCH, user: { $in: ids } } }, { $group: { _id: '$user', spent: { $sum: '$grandTotal' } } }]);
  const counts = await Order.aggregate([{ $match: { checkoutState: 'placed', user: { $in: ids } } }, { $group: { _id: '$user', orders: { $sum: 1 } } }]);
  const map = (list, key) => Object.fromEntries(list.map((r) => [String(r._id), r[key]]));
  return { spent: map(rows, 'spent'), orders: map(counts, 'orders') };
}
export async function listCustomers(req, res) {
  const { page, limit, skip } = pageParams(req.query, 15);
  const filter = { role: 'customer' };
  if (req.query.q) { const r = rx(req.query.q); filter.$or = [{ firstName: r }, { lastName: r }, { email: r }, { phone: r }]; }
  if (req.query.status) filter.status = req.query.status;
  const [users, total] = await Promise.all([User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit), User.countDocuments(filter)]);
  const stats = await spendFor(users.map((u) => u._id));
  paged(res, users.map((u) => ({ ...publicUser(u), orders: stats.orders[u._id] || 0, spent: stats.spent[u._id] || 0 })), total, page, limit);
}
const loadCustomer = async (id) => (await User.findOne({ _id: id, role: 'customer' })) || fail(404, 'Customer not found');
export async function getCustomer(req, res) {
  const user = await loadCustomer(req.params.id);
  const [stats, orders, addresses] = await Promise.all([spendFor([user._id]), Order.find({ user: user._id, checkoutState: 'placed' }).sort({ createdAt: -1 }).limit(50), Address.find({ user: user._id })]);
  ok(res, { ...publicUser(user), spent: stats.spent[user._id] || 0, orderCount: stats.orders[user._id] || 0, orders, addresses });
}
export async function setCustomerStatus(req, res) {
  if (!['active', 'inactive', 'blocked'].includes(req.body.status)) fail(422, 'Unknown status');
  const user = await loadCustomer(req.params.id);
  await User.updateOne({ _id: user._id }, { status: req.body.status });
  if (req.body.status !== 'active') await RefreshSession.deleteMany({ user: user._id });
  ok(res, null, `Customer is now ${req.body.status}`);
}

// ---------- inventory ----------
export async function inventoryRows(q = {}) {
  const match = { status: { $ne: 'archived' } };
  if (mongoose.isValidObjectId(q.product) && q.product) match._id = new mongoose.Types.ObjectId(String(q.product));
  const after = {};
  if (q.filter === 'out') after.available = 0;
  if (q.filter === 'low') after.$expr = { $and: [{ $gt: ['$available', 0] }, { $lte: ['$available', '$threshold'] }] };
  if (q.q) { const r = rx(q.q); after.$or = [{ name: r }, { sku: r }, { colour: r }]; }
  return [
    { $match: match }, { $unwind: '$colours' }, { $unwind: '$colours.variants' },
    { $match: { 'colours.isActive': true, 'colours.variants.isActive': true } },
    { $project: { _id: 0, productId: '$_id', variantId: '$colours.variants._id', name: 1, sku: '$colours.variants.sku', colour: '$colours.name', hex: '$colours.hex', size: '$colours.variants.sizeLabel', available: '$colours.variants.stock', reserved: '$colours.variants.reservedQuantity', threshold: '$colours.variants.lowStockThreshold', price: { $ifNull: ['$colours.variants.priceOverride', '$effectivePrice'] }, cost: '$costPrice' } },
    { $match: after },
  ];
}
export async function listInventory(req, res) {
  const { page, limit, skip } = pageParams(req.query, 20);
  const [r] = await Product.aggregate([...(await inventoryRows(req.query)), { $sort: { available: 1, name: 1, sku: 1 } }, { $facet: { items: [{ $skip: skip }, { $limit: limit }], count: [{ $count: 'n' }] } }]);
  paged(res, r.items, r.count[0]?.n || 0, page, limit);
}
export async function adjust(req, res) {
  const { productId, variantId, type, reason } = req.body;
  const quantity = Number(req.body.quantity);
  if (!['in', 'out', 'set'].includes(type) || !Number.isInteger(quantity) || quantity < 0 || quantity > 100000 || (type !== 'set' && quantity < 1)) fail(422, 'Enter a valid quantity');
  if (!String(reason || '').trim()) fail(422, 'Enter a reason for the adjustment');
  const stock = await adjustStock({ productId, variantId, type, quantity, reason: String(reason).slice(0, 200), adminId: req.user._id });
  ok(res, { stock }, 'Stock updated');
}
export async function movements(req, res) {
  const { page, limit, skip } = pageParams(req.query, 20);
  const filter = {};
  if (req.query.product) filter.product = req.query.product;
  if (req.query.q) { const r = rx(req.query.q); filter.$or = [{ productName: r }, { sku: r }, { reason: r }]; }
  const [items, total] = await Promise.all([InventoryMovement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('admin', 'firstName lastName'), InventoryMovement.countDocuments(filter)]);
  paged(res, items, total, page, limit);
}

// ---------- reviews ----------
export async function listReviews(req, res) {
  const { page, limit, skip } = pageParams(req.query, 15);
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.rating) filter.rating = Number(req.query.rating);
  if (req.query.q) filter.$or = [{ body: rx(req.query.q) }, { title: rx(req.query.q) }];
  const [items, total] = await Promise.all([Review.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('product', 'name slug').populate('user', 'firstName lastName email'), Review.countDocuments(filter)]);
  paged(res, items, total, page, limit);
}
export async function moderateReview(req, res) {
  const review = (await Review.findById(req.params.id)) || fail(404, 'Review not found');
  if (req.body.status !== undefined) review.status = req.body.status;
  if (req.body.featured !== undefined) review.featured = Boolean(req.body.featured);
  if (review.status !== 'approved') review.featured = false;
  await review.save();
  await refreshRating(review.product);
  ok(res, review, 'Review updated');
}
export async function deleteReview(req, res) {
  const review = (await Review.findByIdAndDelete(req.params.id)) || fail(404, 'Review not found');
  await removeIfUnused(review.images.map((i) => i.storageKey));
  await refreshRating(review.product);
  ok(res, null, 'Review deleted');
}

// ---------- notifications & audit ----------
export async function adminNotifications(_req, res) {
  const [items, unread] = await Promise.all([Notification.find({ audience: 'admin' }).sort({ createdAt: -1 }).limit(50), Notification.countDocuments({ audience: 'admin', readAt: null })]);
  ok(res, { items, unread });
}
export async function readAdminNotifications(_req, res) {
  await Notification.updateMany({ audience: 'admin', readAt: null }, { readAt: new Date() });
  ok(res, null);
}
export async function auditLogs(req, res) {
  const { page, limit, skip } = pageParams(req.query, 30);
  const [items, total] = await Promise.all([AuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(limit), AuditLog.countDocuments()]);
  paged(res, items, total, page, limit);
}
