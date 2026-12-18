/** Cart and wishlist. */
import { Cart, Wishlist, Product } from '../models/index.js';
import { ok, fail } from '../utils/core.js';
import { quote, stripQuote, evaluateCoupon, priceLines } from '../services/pricing.service.js';
import { publicProduct, POPULATE } from '../services/catalog.service.js';

const cartFor = async (userId) => Cart.findOneAndUpdate({ user: userId }, { $setOnInsert: { items: [] } }, { upsert: true, returnDocument: 'after' });

async function cartView(cart, query = {}) {
  return stripQuote(await quote({ items: cart.items, couponCode: cart.couponCode, userId: cart.user, district: query.district, deliveryMethod: query.deliveryMethod }));
}

async function findVariant(productId, variantId) {
  const product = await Product.findOne({ _id: productId, status: 'active' });
  const group = product?.colours.find((c) => c.isActive && c.variants.id(variantId));
  const v = group?.variants.id(variantId);
  if (!v || !v.isActive) fail(404, 'That colour and size is no longer available');
  return v;
}

export const getCart = async (req, res) => ok(res, await cartView(await cartFor(req.user._id), req.query));

export async function addItem(req, res) {
  const { productId, variantId, quantity } = req.body;
  const v = await findVariant(productId, variantId);
  const cart = await cartFor(req.user._id);
  const existing = cart.items.find((i) => String(i.variantId) === variantId);
  const total = (existing?.quantity || 0) + quantity;
  if (total > v.stock) fail(409, v.stock ? `Only ${v.stock} available${existing ? ` (you have ${existing.quantity} in your cart)` : ''}` : 'Out of stock');
  if (total > 20) fail(422, 'Maximum 20 of one item');
  if (existing) existing.quantity = total;
  else {
    if (cart.items.length >= 50) fail(422, 'Your cart is full');
    cart.items.push({ product: productId, variantId, quantity });
  }
  await cart.save();
  ok(res, await cartView(cart), 'Added to your bag', 201);
}

export async function updateItem(req, res) {
  const cart = await cartFor(req.user._id);
  const item = cart.items.find((i) => String(i.variantId) === req.params.itemId || String(i._id) === req.params.itemId);
  if (!item) fail(404, 'Item not in cart');
  const v = await findVariant(item.product, item.variantId);
  if (req.body.quantity > v.stock) fail(409, `Only ${v.stock} available`);
  item.quantity = req.body.quantity;
  await cart.save();
  ok(res, await cartView(cart));
}

export async function removeItem(req, res) {
  const cart = await cartFor(req.user._id);
  cart.items = cart.items.filter((i) => String(i.variantId) !== req.params.itemId && String(i._id) !== req.params.itemId);
  await cart.save();
  ok(res, await cartView(cart), 'Removed');
}

export async function clearCart(req, res) {
  const cart = await cartFor(req.user._id);
  cart.items = []; cart.couponCode = undefined;
  await cart.save();
  ok(res, await cartView(cart), 'Cart cleared');
}

export async function applyCoupon(req, res) {
  const cart = await cartFor(req.user._id);
  if (!cart.items.length) fail(422, 'Your cart is empty');
  const lines = (await priceLines(cart.items)).filter((l) => l.unitPrice > 0);
  const { coupon } = await evaluateCoupon(req.body.code, lines, req.user._id);
  cart.couponCode = coupon.code;
  await cart.save();
  ok(res, await cartView(cart), `${coupon.code} applied`);
}

export async function removeCoupon(req, res) {
  const cart = await cartFor(req.user._id);
  cart.couponCode = undefined;
  await cart.save();
  ok(res, await cartView(cart), 'Coupon removed');
}

const guestItems = (items) => (Array.isArray(items) ? items : [])
  .filter((i) => /^[a-f0-9]{24}$/i.test(i?.productId) && /^[a-f0-9]{24}$/i.test(i?.variantId))
  .slice(0, 50)
  .map((i) => ({ product: i.productId, variantId: i.variantId, quantity: Math.min(20, Math.max(1, parseInt(i.quantity, 10) || 1)) }));

/** Prices a guest cart held in the browser. */
export async function guestQuote(req, res) {
  ok(res, stripQuote(await quote({ items: guestItems(req.body.items), couponCode: req.body.couponCode })));
}

/** Folds the guest cart into the account cart at sign-in, capped to available stock. */
export async function mergeCart(req, res) {
  const cart = await cartFor(req.user._id);
  const incoming = guestItems(req.body.items);
  for (const line of await priceLines(incoming)) {
    if (!line.stock || line.unitPrice <= 0) continue;
    const existing = cart.items.find((i) => String(i.variantId) === String(line.variantId));
    // Take the larger quantity rather than adding, so a repeated merge cannot double the cart.
    const qty = Math.min(line.stock, 20, Math.max(line.quantity, existing?.quantity || 0));
    if (existing) existing.quantity = qty;
    else if (cart.items.length < 50) cart.items.push({ product: line.productId, variantId: line.variantId, quantity: qty });
  }
  if (req.body.couponCode && !cart.couponCode) cart.couponCode = String(req.body.couponCode).toUpperCase().slice(0, 30);
  await cart.save();
  ok(res, await cartView(cart));
}

async function wishlistView(userId) {
  const list = await Wishlist.findOne({ user: userId }).populate({ path: 'products', match: { status: 'active' }, populate: POPULATE });
  return (list?.products || []).map((p) => publicProduct(p));
}
export const getWishlist = async (req, res) => ok(res, await wishlistView(req.user._id));
export async function addWish(req, res) {
  if (!(await Product.exists({ _id: req.body.productId, status: 'active' }))) fail(404, 'Product not found');
  await Wishlist.updateOne({ user: req.user._id }, { $addToSet: { products: req.body.productId } }, { upsert: true });
  ok(res, await wishlistView(req.user._id), 'Saved to your wishlist', 201);
}
export async function removeWish(req, res) {
  await Wishlist.updateOne({ user: req.user._id }, { $pull: { products: req.params.productId } });
  ok(res, await wishlistView(req.user._id), 'Removed from wishlist');
}
