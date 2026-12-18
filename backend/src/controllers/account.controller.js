import { User, Address, Order, Review, Product, Notification } from '../models/index.js';
import { ok, fail, pick } from '../utils/core.js';
import { publicUser } from './auth.controller.js';
import { saveImage, removeIfUnused } from '../services/storage.service.js';
import { publicProduct, POPULATE } from '../services/catalog.service.js';

export async function updateProfile(req, res) {
  Object.assign(req.user, pick(req.body, ['firstName', 'lastName', 'phone']));
  await req.user.save({ validateModifiedOnly: true });
  ok(res, publicUser(req.user), 'Profile updated');
}
export async function uploadAvatar(req, res) {
  const saved = await saveImage(req.file, 'avatars');
  const old = req.user.avatar?.storageKey;
  await User.updateOne({ _id: req.user._id }, { avatar: saved });
  await removeIfUnused(old);
  ok(res, { avatar: saved.url }, 'Profile photo updated');
}

export async function overview(req, res) {
  const [orders, recent, addresses, reviews] = await Promise.all([
    Order.countDocuments({ user: req.user._id, checkoutState: 'placed' }),
    Order.find({ user: req.user._id, checkoutState: 'placed' }).sort({ createdAt: -1 }).limit(3).select('orderNumber status grandTotal createdAt'),
    Address.countDocuments({ user: req.user._id }),
    Review.countDocuments({ user: req.user._id }),
  ]);
  ok(res, { orders, recent, addresses, reviews });
}

export const listAddresses = async (req, res) => ok(res, await Address.find({ user: req.user._id }).sort({ isDefault: -1, createdAt: 1 }));
const fields = ['label', 'firstName', 'lastName', 'phone', 'altPhone', 'houseNo', 'street', 'building', 'city', 'district', 'province', 'postalCode', 'instructions'];
async function makeDefault(userId, id) {
  await Address.updateMany({ user: userId, _id: { $ne: id } }, { isDefault: false });
  await Address.updateOne({ _id: id, user: userId }, { isDefault: true });
}
export async function addAddress(req, res) {
  const count = await Address.countDocuments({ user: req.user._id });
  if (count >= 10) fail(422, 'You can save up to 10 addresses');
  const address = await Address.create({ user: req.user._id, ...pick(req.body, fields) });
  if (req.body.isDefault || count === 0) await makeDefault(req.user._id, address._id);
  ok(res, address, 'Address saved', 201);
}
export async function updateAddress(req, res) {
  const address = await Address.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, pick(req.body, fields), { returnDocument: 'after', runValidators: true });
  if (!address) fail(404, 'Address not found');
  if (req.body.isDefault) await makeDefault(req.user._id, address._id);
  ok(res, address, 'Address updated');
}
export async function deleteAddress(req, res) {
  const address = await Address.findOneAndDelete({ _id: req.params.id, user: req.user._id });
  if (!address) fail(404, 'Address not found');
  if (address.isDefault) {
    const next = await Address.findOne({ user: req.user._id });
    if (next) await makeDefault(req.user._id, next._id);
  }
  ok(res, null, 'Address deleted');
}
export async function setDefaultAddress(req, res) {
  if (!(await Address.exists({ _id: req.params.id, user: req.user._id }))) fail(404, 'Address not found');
  await makeDefault(req.user._id, req.params.id);
  ok(res, null, 'Default address updated');
}

export async function recentlyViewed(req, res) {
  const user = await User.findById(req.user._id).populate({ path: 'recentlyViewed', match: { status: 'active' }, populate: POPULATE });
  ok(res, user.recentlyViewed.map((p) => publicProduct(p)));
}

export async function notifications(req, res) {
  const filter = { user: req.user._id };
  const [items, unread] = await Promise.all([Notification.find(filter).sort({ createdAt: -1 }).limit(50), Notification.countDocuments({ ...filter, readAt: null })]);
  ok(res, { items, unread });
}
export async function readNotifications(req, res) {
  await Notification.updateMany({ user: req.user._id, readAt: null }, { readAt: new Date() });
  ok(res, null);
}

// ---------- reviews ----------
export async function refreshRating(productId) {
  const [r] = await Review.aggregate([{ $match: { product: productId, status: 'approved' } }, { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  await Product.updateOne({ _id: productId }, { ratingAverage: r ? Math.round(r.avg * 10) / 10 : 0, ratingCount: r?.count || 0 }, { timestamps: false });
}
const eligibleOrder = (userId, productId) => Order.findOne({ user: userId, checkoutState: 'placed', 'items.product': productId, status: { $in: ['Delivered', 'Return Requested', 'Returned', 'Refunded'] } });

export async function reviewEligibility(req, res) {
  const [order, existing] = await Promise.all([eligibleOrder(req.user._id, req.params.productId), Review.findOne({ user: req.user._id, product: req.params.productId })]);
  ok(res, { eligible: Boolean(order), existing });
}
export const myReviews = async (req, res) => ok(res, await Review.find({ user: req.user._id }).sort({ createdAt: -1 }).populate('product', 'name slug'));

function reviewInput(body) {
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail(422, 'Choose a rating from 1 to 5');
  const text = String(body.body || '').trim();
  if (text.length < 5) fail(422, 'Write a few words about the product');
  return { rating, title: String(body.title || '').slice(0, 120), body: text.slice(0, 2000) };
}
const saveReviewImages = async (files) => Promise.all((files || []).map((f) => saveImage(f, 'reviews')));

export async function createReview(req, res) {
  const data = reviewInput(req.body);
  const order = await eligibleOrder(req.user._id, req.body.productId);
  if (!order) fail(403, 'You can review a product after it has been delivered to you');
  if (await Review.exists({ user: req.user._id, product: req.body.productId })) fail(409, 'You have already reviewed this product');
  const review = await Review.create({ ...data, product: req.body.productId, user: req.user._id, order: order._id, images: await saveReviewImages(req.files) });
  ok(res, review, 'Thank you. Your review will appear once approved.', 201);
}
export async function updateReview(req, res) {
  const review = await Review.findOne({ _id: req.params.id, user: req.user._id });
  if (!review) fail(404, 'Review not found');
  Object.assign(review, reviewInput(req.body), { status: 'pending', featured: false });
  const old = review.images.map((i) => i.storageKey);
  if (req.files?.length) review.images = await saveReviewImages(req.files);
  await review.save();
  if (req.files?.length) await removeIfUnused(old);
  await refreshRating(review.product);
  ok(res, review, 'Review updated and awaiting approval');
}
export async function deleteReview(req, res) {
  const review = await Review.findOneAndDelete({ _id: req.params.id, user: req.user._id });
  if (!review) fail(404, 'Review not found');
  await removeIfUnused(review.images.map((i) => i.storageKey));
  await refreshRating(review.product);
  ok(res, null, 'Review deleted');
}
