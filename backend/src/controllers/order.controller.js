import { Order, Payment, ReturnRequest, Cart, Product } from '../models/index.js';
import { ok, paged, fail, pageParams, pick, formatLkr } from '../utils/core.js';
import { placeOrder, transition, allowedNext } from '../services/order.service.js';
import { checkoutForm, verifyNotification } from '../services/payment.service.js';
import { saveReceipt, receiptPath } from '../services/storage.service.js';
import { getSettings, deliveryOptions, quote, stripQuote } from '../services/pricing.service.js';
import { notifyAdmins, notifyUser } from '../services/notify.service.js';
import { payhereConfigured } from '../config/env.js';

export function publicOrder(o) {
  const j = o.toObject();
  delete j.idempotencyKey; delete j.stockState; delete j.checkoutState; delete j.__v;
  j.items = j.items.map(({ costPrice, imageKey, ...i }) => i);
  j.history = j.history.map(({ by, ...h }) => h);
  return j;
}

async function ownOrder(req) {
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id, checkoutState: 'placed' });
  if (!order) fail(404, 'Order not found');
  return order;
}

export async function checkoutQuote(req, res) {
  const cart = await Cart.findOne({ user: req.user._id });
  ok(res, stripQuote(await quote({ items: cart?.items || [], couponCode: cart?.couponCode, district: req.query.district, deliveryMethod: req.query.deliveryMethod, userId: req.user._id })));
}

export async function create(req, res) {
  const { customer, address, deliveryMethod, paymentMethod, expectedTotal } = req.body;
  const input = {
    customer: pick(customer, ['firstName', 'lastName', 'email', 'phone', 'altPhone']),
    address: pick(address, ['firstName', 'lastName', 'phone', 'altPhone', 'houseNo', 'street', 'building', 'city', 'district', 'province', 'postalCode', 'instructions']),
    deliveryMethod, paymentMethod, expectedTotal,
  };
  if (paymentMethod === 'payhere' && !payhereConfigured()) fail(422, 'Online payment is not configured');
  const { order, duplicate } = await placeOrder(req.user, input, req.get('Idempotency-Key'));
  ok(res, { order: publicOrder(order), duplicate }, duplicate ? 'Your order was already placed' : 'Order placed', duplicate ? 200 : 201);
}

export async function myOrders(req, res) {
  const { page, limit, skip } = pageParams(req.query, 10, 50);
  const filter = { user: req.user._id, checkoutState: 'placed' };
  const [items, total] = await Promise.all([Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit), Order.countDocuments(filter)]);
  paged(res, items.map(publicOrder), total, page, limit);
}

export async function getOne(req, res) {
  const order = await ownOrder(req);
  const [payment, returnRequest, settings] = await Promise.all([Payment.findOne({ order: order._id }), ReturnRequest.findOne({ order: order._id }), getSettings()]);
  const deadline = order.deliveredAt && new Date(order.deliveredAt.getTime() + settings.returnWindowDays * 86400000);
  ok(res, {
    ...publicOrder(order),
    canCancel: ['Pending', 'Confirmed'].includes(order.status) && order.paymentStatus !== 'Paid',
    canReturn: order.status === 'Delivered' && !returnRequest && deadline > new Date(),
    returnDeadline: deadline,
    returnRequest,
    hasReceipt: Boolean(payment?.receipt?.file), paymentNote: payment?.note,
    bank: order.paymentMethod === 'bank_transfer' ? settings.bank : undefined,
  });
}

export async function cancel(req, res) {
  const order = await ownOrder(req);
  if (!['Pending', 'Confirmed'].includes(order.status)) fail(422, 'This order can no longer be cancelled. Please contact us.');
  if (order.paymentStatus === 'Paid') fail(422, 'This order is already paid. Please contact us to cancel and arrange a refund.');
  const updated = await transition(order, 'Cancelled', req.user, String(req.body.reason || 'Cancelled by customer').slice(0, 200));
  await notifyAdmins({ type: 'cancel', title: 'Order cancelled by customer', message: order.orderNumber, link: `/admin/orders/${order._id}` });
  ok(res, publicOrder(updated), 'Order cancelled');
}

export async function requestReturn(req, res) {
  const order = await ownOrder(req);
  const settings = await getSettings();
  if (order.status !== 'Delivered') fail(422, 'Only delivered orders can be returned');
  if (Date.now() - order.deliveredAt.getTime() > settings.returnWindowDays * 86400000) fail(422, `The ${settings.returnWindowDays}-day return window has closed`);
  const reason = String(req.body.reason || '').trim();
  if (!reason) fail(422, 'Tell us why you are returning the order');
  if (await ReturnRequest.exists({ order: order._id })) fail(409, 'A return was already requested for this order');
  await ReturnRequest.create({ order: order._id, user: req.user._id, reason: reason.slice(0, 200), details: String(req.body.details || '').slice(0, 2000) });
  const updated = await transition(order, 'Return Requested', req.user, reason.slice(0, 200));
  await notifyAdmins({ type: 'return', title: 'Return requested', message: order.orderNumber, link: '/admin/returns' });
  ok(res, publicOrder(updated), 'Return request sent', 201);
}

export async function myReturns(req, res) {
  ok(res, await ReturnRequest.find({ user: req.user._id }).sort({ createdAt: -1 }).populate('order', 'orderNumber grandTotal status'));
}

export async function reorder(req, res) {
  const order = await ownOrder(req);
  const cart = await Cart.findOneAndUpdate({ user: req.user._id }, { $setOnInsert: { items: [] } }, { upsert: true, returnDocument: 'after' });
  let added = 0; const skipped = [];
  for (const item of order.items) {
    const product = await Product.findOne({ _id: item.product, status: 'active' });
    const v = product?.colours.filter((c) => c.isActive).flatMap((c) => c.variants).find((x) => String(x._id) === String(item.variantId) && x.isActive);
    if (!v || v.stock < 1) { skipped.push(`${item.name} (${item.colourName} / ${item.size})`); continue; }
    const existing = cart.items.find((i) => String(i.variantId) === String(v._id));
    const qty = Math.min(v.stock, 20, item.quantity);
    if (existing) existing.quantity = Math.max(existing.quantity, qty);
    else cart.items.push({ product: product._id, variantId: v._id, quantity: qty });
    added += 1;
  }
  await cart.save();
  ok(res, { added, skipped }, added ? `${added} item(s) added to your bag` : 'None of these items are available');
}

export async function uploadReceipt(req, res) {
  const order = await ownOrder(req);
  if (order.paymentMethod !== 'bank_transfer') fail(422, 'This order is not a bank transfer');
  if (!['Pending', 'Pending Verification', 'Rejected'].includes(order.paymentStatus) || order.status === 'Cancelled') fail(422, 'A receipt can no longer be uploaded for this order');
  const receipt = await saveReceipt(req.file);
  await Payment.updateOne({ order: order._id }, { $set: { receipt, status: 'Pending Verification', reference: String(req.body.reference || '').slice(0, 100) }, $setOnInsert: { method: order.paymentMethod, amount: order.grandTotal } }, { upsert: true });
  await Order.updateOne({ _id: order._id }, { paymentStatus: 'Pending Verification' });
  await notifyAdmins({ type: 'payment', title: 'Payment receipt uploaded', message: `${order.orderNumber} awaits verification`, link: `/admin/orders/${order._id}` });
  ok(res, null, 'Receipt received. We will verify your payment shortly.', 201);
}

export async function downloadReceipt(req, res) {
  const filter = { _id: req.params.id, ...(req.user.role === 'admin' ? {} : { user: req.user._id }) };
  const order = await Order.findOne(filter);
  const payment = order && await Payment.findOne({ order: order._id });
  if (!payment?.receipt?.file) fail(404, 'No receipt found');
  res.setHeader('Content-Type', payment.receipt.mime);
  res.setHeader('Content-Disposition', `inline; filename="${order.orderNumber}-receipt.${payment.receipt.mime.split('/')[1]}"`);
  res.sendFile(receiptPath(payment.receipt.file), { dotfiles: 'allow' });
}

export async function payhereStart(req, res) {
  const order = await ownOrder(req);
  if (!payhereConfigured()) fail(503, 'Online payment is not configured');
  if (order.paymentMethod !== 'payhere' || order.paymentStatus === 'Paid' || order.status === 'Cancelled') fail(422, 'This order cannot be paid online');
  ok(res, checkoutForm(order));
}

/** Server-to-server callback. Nothing is trusted until the signature and amount match. */
export async function payhereNotify(req, res) {
  const b = req.body || {};
  if (!verifyNotification(b)) fail(400, 'Invalid signature');
  const order = await Order.findOne({ orderNumber: String(b.order_id), checkoutState: 'placed', paymentMethod: 'payhere' });
  if (!order) fail(404, 'Unknown order');
  if (b.payhere_currency !== 'LKR' || Math.round(Number(b.payhere_amount) * 100) !== order.grandTotal) fail(400, 'Amount mismatch');
  const status = String(b.status_code) === '2' ? 'Paid' : String(b.status_code) === '0' ? 'Pending' : String(b.status_code) === '-3' ? 'Refunded' : 'Failed';
  if (order.paymentStatus === 'Paid' && status !== 'Refunded') return res.sendStatus(200); // repeat or late callback
  await Order.updateOne({ _id: order._id }, { paymentStatus: status });
  await Payment.updateOne({ order: order._id }, { status, gatewayPaymentId: String(b.payment_id || ''), verifiedAt: new Date() });
  if (status === 'Paid') {
    await notifyUser(order.user, { type: 'payment', title: 'Payment received', message: `We received ${formatLkr(order.grandTotal)} for ${order.orderNumber}.`, link: `/account/orders/${order._id}` });
    if (order.status === 'Cancelled') await notifyAdmins({ type: 'payment', title: 'Paid after cancellation: refund needed', message: order.orderNumber, link: `/admin/orders/${order._id}` });
  }
  return res.sendStatus(200);
}
