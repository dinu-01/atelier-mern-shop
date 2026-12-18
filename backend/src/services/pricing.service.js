/**
 * The only place prices are calculated. Nothing the browser says about price, discount,
 * stock or delivery cost is ever used.
 */
import { Product, Coupon, DeliveryRule, ShopSettings } from '../models/index.js';
import { ApiError, formatLkr } from '../utils/core.js';
import { provinceOf } from '../utils/locations.js';

export async function getSettings() {
  return ShopSettings.findOneAndUpdate({ key: 'main' }, { $setOnInsert: { key: 'main' } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
}

export async function priceLines(items) {
  const products = await Product.find({ _id: { $in: items.map((i) => i.product) } }).populate('brand', 'name').populate('category', 'name status');
  return items.map((item) => {
    const p = products.find((x) => String(x._id) === String(item.product));
    const group = p?.colours.find((c) => c.variants.some((v) => String(v._id) === String(item.variantId)));
    const v = group?.variants.find((x) => String(x._id) === String(item.variantId));
    const base = { itemId: item._id || item.variantId, productId: item.product, variantId: item.variantId, quantity: item.quantity };
    if (!p || !v) return { ...base, name: p?.name || 'Unavailable item', problem: 'This item is no longer available', unitPrice: 0, lineTotal: 0, stock: 0 };
    const images = [...group.images].sort((a, b) => a.order - b.order);
    const image = images.find((i) => i.isPrimary) || images.find((i) => i.type === 'front') || images[0];
    const unitPrice = v.priceOverride || p.effectivePrice;
    let problem;
    if (p.status !== 'active' || p.category?.status !== 'active' || !group.isActive || !v.isActive) problem = 'This item is no longer available';
    else if (v.stock < 1) problem = 'Out of stock';
    else if (v.stock < item.quantity) problem = `Only ${v.stock} left in stock`;
    return {
      ...base, name: p.name, slug: p.slug, brand: p.brand?.name, sku: v.sku, colourName: group.name, colourHex: group.hex, size: v.sizeLabel,
      image: image?.url, imageKey: image?.storageKey, category: p.category?._id, categoryName: p.category?.name,
      regularPrice: Math.max(p.regularPrice, unitPrice), unitPrice, costPrice: p.costPrice, stock: v.stock,
      lineTotal: unitPrice * item.quantity, problem,
    };
  });
}

/** Returns the discount in cents, or throws an ApiError explaining why the coupon cannot be used. */
export async function evaluateCoupon(code, lines, userId) {
  const coupon = await Coupon.findOne({ code: String(code || '').trim().toUpperCase() });
  const bad = (msg) => { throw new ApiError(422, msg); };
  const now = new Date();
  if (!coupon || coupon.status !== 'active') bad('That coupon code is not valid');
  if (coupon.startsAt && coupon.startsAt > now) bad('That coupon is not active yet');
  if (coupon.expiresAt && coupon.expiresAt < now) bad('That coupon has expired');
  if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) bad('That coupon has reached its usage limit');
  if (userId && coupon.perCustomerLimit && coupon.redemptions.filter((r) => String(r.user) === String(userId)).length >= coupon.perCustomerLimit)
    bad('You have already used that coupon');
  const subtotal = lines.reduce((n, l) => n + l.lineTotal, 0);
  if (subtotal < coupon.minOrder) bad(`Spend at least ${formatLkr(coupon.minOrder)} to use this coupon`);
  const cats = coupon.categories.map(String); const prods = coupon.products.map(String);
  const eligible = lines.filter((l) => (!cats.length && !prods.length) || cats.includes(String(l.category)) || prods.includes(String(l.productId)))
    .reduce((n, l) => n + l.lineTotal, 0);
  if (!eligible) bad('That coupon does not apply to the items in your cart');
  let discount = coupon.type === 'percentage' ? Math.round((eligible * Math.min(coupon.value, 100)) / 100) : coupon.value;
  if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
  return { coupon, discount: Math.min(discount, eligible) };
}

export async function deliveryOptions(district, merchandiseTotal) {
  const [rules, settings] = await Promise.all([DeliveryRule.find({ status: 'active' }).lean(), getSettings()]);
  const province = provinceOf(district);
  return ['standard', 'express', 'pickup'].map((method) => {
    const mine = rules.filter((r) => r.method === method);
    // A method is offered only while its default rule is active.
    const fallback = mine.find((r) => r.scope === 'default');
    if (!fallback) return null;
    const rule = mine.find((r) => r.scope === 'district' && r.area === district) || mine.find((r) => r.scope === 'province' && r.area === province) || fallback;
    const threshold = rule.freeAbove || (method === 'standard' ? settings.freeDeliveryThreshold : 0);
    const free = threshold > 0 && merchandiseTotal >= threshold;
    return { method, fee: free ? 0 : rule.fee, free, estimate: rule.estimate, freeAbove: threshold };
  }).filter(Boolean);
}

export async function quote({ items, couponCode, district, deliveryMethod, userId }) {
  const lines = items.length ? await priceLines(items) : [];
  const valid = lines.filter((l) => l.unitPrice > 0);
  const subtotal = valid.reduce((n, l) => n + l.lineTotal, 0);
  const savings = valid.reduce((n, l) => n + (l.regularPrice - l.unitPrice) * l.quantity, 0);
  let couponDiscount = 0; let coupon = null; let couponError;
  if (couponCode && valid.length) {
    try { ({ coupon, discount: couponDiscount } = await evaluateCoupon(couponCode, valid, userId)); }
    catch (err) { if (!(err instanceof ApiError)) throw err; couponError = err.message; }
  }
  const options = valid.length ? await deliveryOptions(district, subtotal - couponDiscount) : [];
  const delivery = options.find((o) => o.method === (deliveryMethod || 'standard'));
  const deliveryFee = delivery?.fee ?? 0;
  return {
    lines, subtotal, savings, couponCode: coupon?.code, couponDiscount, couponError, coupon,
    deliveryOptions: options, delivery, deliveryFee, grandTotal: subtotal - couponDiscount + deliveryFee,
    hasProblems: lines.some((l) => l.problem),
  };
}
export const stripQuote = ({ coupon, ...q }) => ({ ...q, lines: q.lines.map(({ costPrice, imageKey, ...l }) => l) });
