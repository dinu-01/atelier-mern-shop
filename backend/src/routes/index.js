import express, { Router } from 'express';
import { validationResult } from 'express-validator';
import { wrap, ApiError } from '../utils/core.js';
import { requireAuth, optionalAuth, requireRole, validate, csrfGuard, limiter, upload, validId, audit } from '../middleware/index.js';
import * as v from '../validators/index.js';
import * as auth from '../controllers/auth.controller.js';
import * as cat from '../controllers/catalog.controller.js';
import * as shop from '../controllers/shop.controller.js';
import * as order from '../controllers/order.controller.js';
import * as account from '../controllers/account.controller.js';
import * as ap from '../controllers/adminProduct.controller.js';
import * as ao from '../controllers/adminOrder.controller.js';
import * as am from '../controllers/adminMisc.controller.js';
import { crud, reassignCategory, RESOURCES } from '../controllers/adminCrud.controller.js';

const router = () => {
  const r = Router();
  for (const name of ['id', 'productId', 'colourId', 'imageId', 'itemId']) r.param(name, validId);
  return r;
};
const api = router();

/** Validates the two nested objects of a checkout with the same rules used elsewhere. */
async function validateOrder(req, _res, next) {
  const b = req.body || {};
  const problems = [];
  if (!['standard', 'express', 'pickup'].includes(b.deliveryMethod)) problems.push('Choose a delivery method');
  if (!['cod', 'bank_transfer', 'payhere'].includes(b.paymentMethod)) problems.push('Choose a payment method');
  for (const [key, rules] of [['address', v.address], ['customer', v.profile.concat(v.forgot)]]) {
    const scoped = { body: b[key] && typeof b[key] === 'object' ? b[key] : {} };
    for (const rule of rules) await rule.run(scoped);
    validationResult(scoped).array().forEach((e) => problems.push(e.msg));
    b[key] = scoped.body;
  }
  if (problems.length) throw new ApiError(422, problems[0], problems);
  next();
}

// ---------- authentication ----------
const authLimit = limiter(20, 15, 'Too many attempts. Please wait a few minutes.');
const a = router();
a.post('/register', authLimit, validate(v.register), wrap(auth.register));
a.post('/login', authLimit, validate(v.login), wrap(auth.login));
a.post('/refresh', csrfGuard, wrap(auth.refresh));
a.post('/logout', csrfGuard, wrap(auth.logout));
a.post('/forgot-password', limiter(5, 15, 'Too many reset requests. Please wait.'), validate(v.forgot), wrap(auth.forgotPassword));
a.post('/reset-password', authLimit, validate(v.reset), wrap(auth.resetPassword));
a.get('/me', requireAuth, auth.me);
a.patch('/change-password', requireAuth, authLimit, validate(v.changePassword), wrap(auth.changePassword));
api.use('/auth', a);

// ---------- public catalogue (static paths are registered before dynamic ones) ----------
api.get('/products', wrap(cat.products));
api.get('/products/featured', wrap(cat.preset({ featured: 'true' })));
api.get('/products/new-arrivals', wrap(cat.preset({ newArrival: 'true' })));
api.get('/products/facets', wrap(cat.productFacets));
api.get('/products/by-ids', wrap(cat.byIds));
api.get('/products/:id/related', wrap(cat.related));
api.get('/products/:id/reviews', wrap(cat.productReviews));
api.get('/products/:slug', optionalAuth, wrap(cat.productBySlug));
api.get('/categories', wrap(cat.categories));
api.get('/categories/:id/subcategories', wrap(cat.subcategories));
api.get('/home', wrap(cat.home));
api.get('/collections', wrap(cat.collections));
api.get('/settings', wrap(cat.settings));
api.get('/meta', wrap(cat.meta));
api.post('/newsletter', limiter(10, 15, 'Please try again later.'), validate(v.subscribe), wrap(cat.subscribe));
api.post('/cart/quote', wrap(shop.guestQuote));
api.post('/payments/payhere/notify', express.urlencoded({ extended: false }), wrap(order.payhereNotify));

// ---------- customer ----------
const c = router();
// Scoped to these prefixes so that unknown API paths still answer 404, not 401.
c.use(['/cart', '/wishlist', '/checkout', '/orders', '/returns', '/account', '/reviews'], requireAuth);
c.get('/cart', wrap(shop.getCart));
c.post('/cart/items', validate(v.cartItem), wrap(shop.addItem));
c.patch('/cart/items/:itemId', validate([v.cartItem[2]]), wrap(shop.updateItem));
c.delete('/cart/items/:itemId', wrap(shop.removeItem));
c.delete('/cart', wrap(shop.clearCart));
c.post('/cart/apply-coupon', limiter(30, 15, 'Too many coupon attempts.'), wrap(shop.applyCoupon));
c.delete('/cart/coupon', wrap(shop.removeCoupon));
c.post('/cart/merge', wrap(shop.mergeCart));
c.get('/wishlist', wrap(shop.getWishlist));
c.post('/wishlist/items', wrap(shop.addWish));
c.delete('/wishlist/items/:productId', wrap(shop.removeWish));
c.get('/checkout/quote', wrap(order.checkoutQuote));
c.get('/checkout/payment-options', wrap(cat.paymentOptions));
c.post('/orders', limiter(30, 15, 'Too many order attempts.'), wrap(validateOrder), wrap(order.create));
c.get('/orders/my-orders', wrap(order.myOrders));
c.get('/orders/:id', wrap(order.getOne));
c.post('/orders/:id/cancel', wrap(order.cancel));
c.post('/orders/:id/return', wrap(order.requestReturn));
c.post('/orders/:id/reorder', wrap(order.reorder));
c.post('/orders/:id/receipt', upload(1).single('receipt'), wrap(order.uploadReceipt));
c.get('/orders/:id/receipt', wrap(order.downloadReceipt));
c.post('/orders/:id/payhere', wrap(order.payhereStart));
c.get('/returns', wrap(order.myReturns));
c.get('/account/overview', wrap(account.overview));
c.patch('/account/profile', validate(v.profile), wrap(account.updateProfile));
c.post('/account/avatar', upload(1).single('image'), wrap(account.uploadAvatar));
c.get('/account/addresses', wrap(account.listAddresses));
c.post('/account/addresses', validate(v.address), wrap(account.addAddress));
c.put('/account/addresses/:id', validate(v.address), wrap(account.updateAddress));
c.delete('/account/addresses/:id', wrap(account.deleteAddress));
c.patch('/account/addresses/:id/default', wrap(account.setDefaultAddress));
c.get('/account/recently-viewed', wrap(account.recentlyViewed));
c.get('/account/notifications', wrap(account.notifications));
c.patch('/account/notifications/read', wrap(account.readNotifications));
c.get('/reviews/mine', wrap(account.myReviews));
c.get('/reviews/eligibility/:productId', wrap(account.reviewEligibility));
c.post('/reviews', upload(3).array('images', 3), wrap(account.createReview));
c.put('/reviews/:id', upload(3).array('images', 3), wrap(account.updateReview));
c.delete('/reviews/:id', wrap(account.deleteReview));

// ---------- administration ----------
const ad = router();
ad.use(requireAuth, requireRole('admin'), audit);
ad.get('/dashboard', wrap(am.getDashboard));
ad.get('/reports/:type', wrap(am.report));

ad.get('/products', wrap(ap.list));
ad.post('/products', wrap(ap.create));
ad.post('/products/bulk', wrap(ap.bulk));
ad.get('/products/:id', wrap(ap.get));
ad.put('/products/:id', wrap(ap.update));
ad.delete('/products/:id', wrap(ap.remove));
ad.post('/products/:id/duplicate', wrap(ap.duplicate));
ad.post('/products/:id/colours', wrap(ap.addColour));
ad.patch('/products/:id/colours/:colourId', wrap(ap.updateColour));
ad.delete('/products/:id/colours/:colourId', wrap(ap.removeColour));
ad.post('/products/:id/colours/:colourId/images', upload(10).array('images', 10), wrap(ap.uploadImages));
ad.patch('/products/:id/colours/:colourId/images/order', wrap(ap.reorderImages));
ad.post('/products/:id/images/bulk-delete', wrap(ap.deleteImages));
ad.patch('/products/:id/images/:imageId', wrap(ap.updateImage));
ad.put('/products/:id/images/:imageId/file', upload(1).single('image'), wrap(ap.replaceImage));
ad.delete('/products/:id/images/:imageId', wrap(ap.deleteImage));

ad.get('/orders', wrap(ao.listOrders));
ad.get('/orders/export', wrap(ao.exportOrders));
ad.get('/orders/:id', wrap(ao.getOrder));
ad.patch('/orders/:id/status', wrap(ao.updateStatus));
ad.patch('/orders/:id/payment', wrap(ao.updatePayment));
ad.patch('/orders/:id/tracking', wrap(ao.updateTracking));
ad.get('/orders/:id/receipt', wrap(order.downloadReceipt));
ad.get('/returns', wrap(ao.listReturns));
ad.patch('/returns/:id', wrap(ao.updateReturn));
ad.get('/customers', wrap(ao.listCustomers));
ad.get('/customers/:id', wrap(ao.getCustomer));
ad.patch('/customers/:id', wrap(ao.setCustomerStatus));
ad.get('/inventory', wrap(ao.listInventory));
ad.get('/inventory/movements', wrap(ao.movements));
ad.post('/inventory/adjust', wrap(ao.adjust));
ad.get('/reviews', wrap(ao.listReviews));
ad.patch('/reviews/:id', wrap(ao.moderateReview));
ad.delete('/reviews/:id', wrap(ao.deleteReview));
ad.get('/notifications', wrap(ao.adminNotifications));
ad.patch('/notifications/read', wrap(ao.readAdminNotifications));
ad.get('/audit-logs', wrap(ao.auditLogs));
ad.get('/settings', wrap(am.readSettings));
ad.put('/settings', wrap(am.writeSettings));
ad.post('/settings/:field', upload(1).single('image'), wrap(am.settingsImage));
ad.delete('/settings/:field', wrap(am.settingsImage));
ad.post('/uploads', upload(1).single('image'), wrap(am.uploadAsset));
ad.post('/categories/:id/reassign', wrap(reassignCategory));
for (const name of Object.keys(RESOURCES)) {
  const h = crud(name);
  ad.get(`/${name}`, wrap(h.list));
  ad.post(`/${name}`, wrap(h.create));
  ad.get(`/${name}/:id`, wrap(h.get));
  ad.put(`/${name}/:id`, wrap(h.update));
  ad.delete(`/${name}/:id`, wrap(h.remove));
}
api.use('/admin', ad);
api.use(c);

export default api;
