import { Product, Category, Subcategory, Review, Banner, ShopSettings, DeliveryRule, NewsletterSubscriber, User, Size } from '../models/index.js';
import { env, payhereConfigured, smtpConfigured } from '../config/env.js';
import { ok, paged, fail } from '../utils/core.js';
import { PROVINCES } from '../utils/locations.js';
import { searchProducts, publicProduct, POPULATE, facets, visibleCategoryFilter, SORTS } from '../services/catalog.service.js';
import { showroomItem } from '../services/showroom.service.js';
import { getSettings } from '../services/pricing.service.js';

export async function products(req, res) {
  const r = await searchProducts(req.query);
  paged(res, r.items, r.total, r.page, r.limit);
}
export const preset = (extra) => async (req, res) => {
  const r = await searchProducts({ ...req.query, ...extra });
  paged(res, r.items, r.total, r.page, r.limit);
};
export const productFacets = async (_req, res) => ok(res, await facets());

export async function productBySlug(req, res) {
  const filter = { slug: req.params.slug, status: 'active', ...(await visibleCategoryFilter()) };
  const product = await Product.findOne(filter).populate(POPULATE);
  if (!product) fail(404, 'Product not found');
  // Counters bypass the document version so browsing never blocks an admin edit.
  await Product.updateOne({ _id: product._id }, { $inc: { viewCount: 1 } }, { timestamps: false });
  if (req.user) {
    await User.updateOne({ _id: req.user._id }, { $pull: { recentlyViewed: product._id } });
    await User.updateOne({ _id: req.user._id }, { $push: { recentlyViewed: { $each: [product._id], $position: 0, $slice: 12 } } });
  }
  ok(res, publicProduct(product, { full: true }));
}

export async function related(req, res) {
  const product = await Product.findById(req.params.id);
  if (!product) fail(404, 'Product not found');
  const visible = { status: 'active', ...(await visibleCategoryFilter()) };
  const [same, similar] = await Promise.all([
    Product.find({ $and: [visible, { _id: { $ne: product._id }, subcategory: product.subcategory }] }).limit(4).sort(SORTS['best-selling']).populate(POPULATE),
    Product.find({ $and: [visible, { _id: { $ne: product._id }, category: product.category, subcategory: { $ne: product.subcategory }, effectivePrice: { $gte: product.effectivePrice * 0.6, $lte: product.effectivePrice * 1.5 } }] }).limit(4).populate(POPULATE),
  ]);
  ok(res, { related: same.map((d) => publicProduct(d)), similar: similar.map((d) => publicProduct(d)) });
}

export async function byIds(req, res) {
  const ids = String(req.query.ids || '').split(',').filter((i) => /^[a-f0-9]{24}$/i.test(i)).slice(0, 24);
  const docs = await Product.find({ _id: { $in: ids }, status: 'active' }).populate(POPULATE);
  ok(res, ids.map((id) => docs.find((d) => String(d._id) === id)).filter(Boolean).map((d) => publicProduct(d)));
}

export async function categories(_req, res) {
  const [cats, subs] = await Promise.all([
    Category.find({ status: 'active' }).sort({ displayOrder: 1, name: 1 }).lean(),
    Subcategory.find({ status: 'active' }).sort({ displayOrder: 1, name: 1 }).lean(),
  ]);
  ok(res, cats.map((c) => ({ ...c, image: c.image?.url, subcategories: subs.filter((s) => String(s.category) === String(c._id)).map((s) => ({ ...s, image: s.image?.url })) })));
}
export async function subcategories(req, res) {
  ok(res, await Subcategory.find({ category: req.params.id, status: 'active' }).sort({ displayOrder: 1, name: 1 }));
}

export function publicSettings(s) {
  const o = s.toObject();
  delete o._id; delete o.__v; delete o.key;
  return { ...o, logo: o.logo?.url, favicon: o.favicon?.url };
}
export async function settings(_req, res) {
  const s = await getSettings();
  ok(res, {
    ...publicSettings(s),
    bank: undefined, // only shown to signed-in customers at checkout
    features: { emailConfigured: smtpConfigured(), maxFileMb: env.maxFileMb, bankTransfer: Boolean(s.enableBankTransfer && s.bank?.accountNumber && s.bank?.bankName) },
  });
}
export async function paymentOptions(_req, res) {
  const s = await getSettings();
  const bankReady = Boolean(s.bank?.accountNumber && s.bank?.bankName);
  ok(res, {
    cod: { available: s.enableCod },
    bank_transfer: { available: s.enableBankTransfer && bankReady, details: s.bank, reason: bankReady ? '' : 'Bank details have not been set up yet' },
    payhere: { available: s.enablePayhere && payhereConfigured(), reason: payhereConfigured() ? 'Disabled by the shop' : 'Online payment is not configured yet' },
  });
}

export async function home(_req, res) {
  const visible = { status: 'active', ...(await visibleCategoryFilter()) };
  const find = async (extra, sort, limit = 8) => (await Product.find({ $and: [visible, extra] }).sort(sort).limit(limit).populate(POPULATE)).map((d) => publicProduct(d));
  const [s, banners, cats, newArrivals, trending, bestSellers, offers, recent, featured, testimonials] = await Promise.all([
    getSettings(),
    Banner.find({ status: 'active' }).sort({ displayOrder: 1, createdAt: 1 }).lean(),
    Category.find({ status: 'active' }).sort({ displayOrder: 1 }).lean(),
    find({ isNewArrival: true }, SORTS.newest),
    find({}, SORTS.popular),
    find({ soldCount: { $gt: 0 } }, SORTS['best-selling']),
    find({ discountPercent: { $gt: 0 } }, { discountPercent: -1 }),
    find({}, SORTS.newest, 4),
    find({ isFeatured: true }, SORTS.newest),
    Review.find({ status: 'approved', featured: true }).limit(6).populate('user', 'firstName').populate('product', 'name slug').lean(),
  ]);
  const sections = await Promise.all(cats.map(async (c) => ({
    _id: c._id, name: c.name, slug: c.slug, description: c.description, image: c.image?.url,
    products: await find({ category: c._id }, { isFeatured: -1, soldCount: -1, createdAt: -1 }, 4),
  })));
  // The showroom uses the same visibility rules as the public catalogue.
  const findShowroom = async (slug) => {
    const category = cats.find((c) => c.slug === slug);
    if (!category) return [];
    return (await Product.find({ $and: [visible, { category: category._id, colours: { $elemMatch: { isActive: true, images: { $elemMatch: { type: 'front', url: { $ne: '' } } } } } }] })
      .sort({ createdAt: -1, _id: -1 }).select('name slug effectivePrice colours.isActive colours.hex colours.images').lean())
      .map(showroomItem).filter(Boolean);
  };
  const [showroom, womenShowroom, kidsShowroom] = await Promise.all([findShowroom('men'), findShowroom('women'), findShowroom('kids')]);
  const flashOn = s.flashSale?.enabled && s.flashSale.endsAt > new Date();
  const group = (p) => banners.filter((b) => b.placement === p).map((b) => ({ ...b, image: b.image?.url }));
  ok(res, {
    hero: group('hero'), collections: group('collection'), seasonal: group('seasonal'), promos: group('promo'), gallery: group('gallery'),
    sections, newArrivals, trending, bestSellers, offers, recent, featured, showroom, womenShowroom, kidsShowroom,
    flashSale: flashOn ? { title: s.flashSale.title, endsAt: s.flashSale.endsAt, products: await find({ isFlashSale: true }, SORTS.newest) } : null,
    testimonials: testimonials.map((t) => ({ _id: t._id, rating: t.rating, body: t.body, name: t.user?.firstName, product: t.product })),
  });
}

export async function collections(_req, res) {
  const banners = await Banner.find({ status: 'active', placement: { $in: ['collection', 'seasonal'] } }).sort({ displayOrder: 1 }).lean();
  ok(res, banners.map((b) => ({ ...b, image: b.image?.url })));
}

export async function meta(_req, res) {
  const [sizes, rules] = await Promise.all([
    Size.find({ status: 'active' }).sort({ group: 1, displayOrder: 1 }).lean(),
    DeliveryRule.find({ status: 'active' }).lean(),
  ]);
  ok(res, { provinces: PROVINCES, sizes, deliveryRules: rules });
}

export async function subscribe(req, res) {
  await NewsletterSubscriber.updateOne({ email: req.body.email }, { $set: { status: 'subscribed' } }, { upsert: true });
  ok(res, null, 'You are on the list. Thank you for subscribing.');
}

export async function productReviews(req, res) {
  const items = await Review.find({ product: req.params.id, status: 'approved' }).sort({ createdAt: -1 }).limit(50).populate('user', 'firstName lastName').lean();
  ok(res, items.map((r) => ({
    _id: r._id, rating: r.rating, title: r.title, body: r.body, images: r.images.map((i) => i.url), createdAt: r.createdAt,
    author: r.user ? `${r.user.firstName} ${r.user.lastName?.[0] || ''}.` : 'Customer', verified: Boolean(r.order),
  })));
}

export async function sitemap(_req, res) {
  const base = env.clientUrls[0];
  const [items, cats] = await Promise.all([
    Product.find({ status: 'active', ...(await visibleCategoryFilter()) }).select('slug updatedAt').lean(),
    Category.find({ status: 'active' }).select('slug').lean(),
  ]);
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const urls = ['/', '/shop', '/collections', '/about', '/contact', ...cats.map((c) => `/shop/${c.slug}`)].map((p) => `<url><loc>${esc(base + p)}</loc></url>`)
    .concat(items.map((p) => `<url><loc>${esc(`${base}/product/${p.slug}`)}</loc><lastmod>${p.updatedAt.toISOString().slice(0, 10)}</lastmod></url>`));
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
}
