import { Schema, model, ref, str, image, status, money, ObjectId } from './helpers.js';
import { addressFields } from './user.models.js';

export const Cart = model('Cart', new Schema({
  user: ref('User', { required: true, unique: true }),
  items: [{ product: ref('Product', { required: true }), variantId: { type: ObjectId, required: true }, quantity: { type: Number, min: 1, max: 20, required: true } }],
  couponCode: String,
}, { timestamps: true }));

export const Wishlist = model('Wishlist', new Schema({ user: ref('User', { required: true, unique: true }), products: [ref('Product')] }, { timestamps: true }));

export const ORDER_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Return Requested', 'Returned', 'Refunded'];
export const PAYMENT_STATUSES = ['Pending', 'Pending Verification', 'Paid', 'Failed', 'Rejected', 'Refunded'];

const orderItem = new Schema({
  product: ref('Product'), variantId: ObjectId, category: ObjectId, categoryName: String,
  name: String, slug: String, brand: String, sku: String, colourName: String, colourHex: String, size: String, image: String, imageKey: String,
  regularPrice: money(), unitPrice: money({ required: true }), costPrice: money(), quantity: { type: Number, required: true, min: 1 }, lineTotal: money(),
});

const order = new Schema({
  orderNumber: { type: String, required: true, unique: true },
  user: ref('User', { required: true }),
  idempotencyKey: String,
  customer: { firstName: String, lastName: String, email: String, phone: String, altPhone: String },
  address: { ...Object.fromEntries(Object.keys(addressFields).map((k) => [k, String])) },
  deliveryMethod: { type: String, enum: ['standard', 'express', 'pickup'] },
  deliveryEstimate: String,
  items: [orderItem],
  subtotal: money(), savings: money(), couponCode: String, couponDiscount: money({ default: 0 }), deliveryFee: money(), grandTotal: money(),
  paymentMethod: { type: String, enum: ['cod', 'bank_transfer', 'payhere'] },
  paymentStatus: status(PAYMENT_STATUSES),
  status: status(ORDER_STATUSES),
  checkoutState: status(['pending', 'placed', 'aborting', 'failed']),
  stockState: { type: String, enum: ['none', 'held', 'committed', 'restoring', 'restored'], default: 'none' },
  tracking: { courier: String, number: String, url: String },
  history: [{ _id: false, status: String, at: { type: Date, default: Date.now }, by: ObjectId, byName: String, note: String }],
  placedAt: Date, deliveredAt: Date,
}, { timestamps: true, minimize: false });
order.index({ user: 1, createdAt: -1 });
order.index({ checkoutState: 1, createdAt: 1 });
order.index({ checkoutState: 1, placedAt: -1 });
export const Order = model('Order', order);

export const Payment = model('Payment', new Schema({
  order: ref('Order', { required: true, unique: true }),
  method: String, amount: money(), status: status(PAYMENT_STATUSES),
  receipt: { file: String, mime: String, uploadedAt: Date },
  reference: String, gatewayPaymentId: String, note: String,
  verifiedBy: ref('User'), verifiedAt: Date,
  refund: { amount: money(), reference: String, at: Date, by: ref('User') },
}, { timestamps: true }));

export const Coupon = model('Coupon', new Schema({
  code: str({ required: true, unique: true, uppercase: true, match: /^[A-Z0-9_-]{3,30}$/ }),
  type: { type: String, enum: ['percentage', 'fixed'], required: true },
  value: { type: Number, required: true, min: 1 }, // percent, or cents for fixed
  minOrder: money({ default: 0 }), maxDiscount: money({ default: 0 }),
  startsAt: Date, expiresAt: Date,
  usageLimit: { type: Number, default: 0 }, perCustomerLimit: { type: Number, default: 1 },
  categories: [ref('Category')], products: [ref('Product')],
  status: status(['active', 'inactive', 'archived']),
  usedCount: { type: Number, default: 0 },
  redemptions: [{ _id: false, user: ObjectId, order: ObjectId, at: Date }],
}, { timestamps: true }));

export const DeliveryRule = model('DeliveryRule', new Schema({
  method: { type: String, enum: ['standard', 'express', 'pickup'], required: true },
  scope: { type: String, enum: ['default', 'province', 'district'], default: 'default' },
  area: str({ default: '' }), // province or district name
  fee: money({ required: true }), freeAbove: money({ default: 0 }), estimate: str(),
  status: status(['active', 'inactive']),
}, { timestamps: true }).index({ method: 1, scope: 1, area: 1 }, { unique: true }));

export const InventoryMovement = model('InventoryMovement', new Schema({
  product: ref('Product', { index: true }), productName: String, variantId: ObjectId, sku: String, colourName: String, size: String,
  previous: Number, change: Number, next: Number,
  type: { type: String, enum: ['initial', 'stock-in', 'stock-out', 'adjustment', 'sale', 'restock'] },
  reason: String, admin: ref('User'), order: ref('Order'),
}, { timestamps: true }).index({ createdAt: -1 }));

export const InventoryReservation = model('InventoryReservation', new Schema({
  order: ref('Order', { required: true, index: true }), product: ref('Product', { required: true }), variantId: ObjectId, quantity: Number,
  status: status(['pending', 'held', 'committed', 'released', 'restored']),
}, { timestamps: true }));

export const CheckoutAttempt = model('CheckoutAttempt', new Schema({
  user: ref('User', { required: true }), key: { type: String, required: true },
  requestHash: String, status: status(['processing', 'completed', 'failed']), order: ref('Order'), error: String,
}, { timestamps: true }).index({ user: 1, key: 1 }, { unique: true }));

export const Counter = model('Counter', new Schema({ _id: String, seq: { type: Number, default: 0 } }));

const review = new Schema({
  product: ref('Product', { required: true }), user: ref('User', { required: true }), order: ref('Order'),
  rating: { type: Number, required: true, min: 1, max: 5 }, title: str({ maxlength: 120 }), body: str({ required: true, maxlength: 2000 }),
  images: [image], status: status(['pending', 'approved', 'hidden']), featured: { type: Boolean, default: false },
}, { timestamps: true });
review.index({ product: 1, user: 1 }, { unique: true });
export const Review = model('Review', review);

export const ReturnRequest = model('ReturnRequest', new Schema({
  order: ref('Order', { required: true, unique: true }), user: ref('User', { required: true, index: true }),
  reason: str({ required: true, maxlength: 200 }), details: str({ maxlength: 2000 }),
  status: status(['requested', 'approved', 'rejected', 'completed']),
  adminNote: str(), restocked: Boolean,
}, { timestamps: true }));
