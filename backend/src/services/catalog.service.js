import mongoose from 'mongoose';
import { Product, Category, Subcategory, Brand } from '../models/index.js';
import { pageParams, rx } from '../utils/core.js';

const oid = (v) => (mongoose.isValidObjectId(v) && String(v).length === 24 ? new mongoose.Types.ObjectId(String(v)) : null);
const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 30);

/** Removes cost price and internal stock markers before anything reaches a customer. */
export function publicProduct(p, { full = false } = {}) {
  const o = p.toObject ? p.toObject() : p;
  const colours = (o.colours || []).filter((c) => c.isActive !== false).map((c) => ({
    _id: c._id, name: c.name, hex: c.hex,
    images: [...c.images].sort((a, b) => a.order - b.order).map(({ _id, url, alt, type, isPrimary, isHover }) => ({ _id, url, alt, type, isPrimary, isHover })),
    variants: c.variants.filter((v) => v.isActive !== false).map((v) => ({
      _id: v._id, sku: v.sku, size: v.size, sizeLabel: v.sizeLabel, stock: v.stock, price: v.priceOverride || o.effectivePrice,
    })),
  }));
  const images = colours.flatMap((c) => c.images);
  const main = images.find((i) => i.isPrimary) || images.find((i) => i.type === 'front') || images[0];
  const mainColour = colours.find((c) => c.images.includes(main)) || colours[0];
  const hover = images.find((i) => i.isHover) || mainColour?.images.find((i) => i !== main);
  const base = {
    _id: o._id, name: o.name, slug: o.slug, code: o.code, brand: o.brand?.name, brandId: o.brand?._id || o.brand,
    category: o.category, subcategory: o.subcategory, regularPrice: o.regularPrice, price: o.effectivePrice, discountPercent: o.discountPercent,
    image: main?.url, imageAlt: main?.alt || o.name, hoverImage: hover?.url,
    swatches: colours.map((c) => ({ _id: c._id, name: c.name, hex: c.hex, image: c.images[0]?.url })),
    sizes: [...new Set(colours.flatMap((c) => c.variants.map((v) => v.sizeLabel)))],
    inStock: o.totalStock > 0, ratingAverage: o.ratingAverage, ratingCount: o.ratingCount,
    isNewArrival: o.isNewArrival, isSale: o.isSale, isFeatured: o.isFeatured,
  };
  if (!full) return { ...base, colours };
  return {
    ...base, colours, shortDescription: o.shortDescription, description: o.description, material: o.material, fabricType: o.fabricType,
    careInstructions: o.careInstructions, gender: o.gender, ageGroup: o.ageGroup, specifications: o.specifications, tags: o.tags,
  };
}

export const POPULATE = [{ path: 'brand', select: 'name slug' }, { path: 'category', select: 'name slug' }, { path: 'subcategory', select: 'name slug' }];
export const SORTS = {
  newest: { createdAt: -1 }, 'price-asc': { effectivePrice: 1 }, 'price-desc': { effectivePrice: -1 },
  'best-selling': { soldCount: -1 }, rating: { ratingAverage: -1, ratingCount: -1 }, popular: { viewCount: -1 },
};

async function refId(Model, value, extra = {}) {
  if (oid(value)) return oid(value);
  const doc = await Model.findOne({ slug: String(value), ...extra }).select('_id');
  return doc?._id || new mongoose.Types.ObjectId();
}

export async function visibleCategoryFilter() {
  const [cats, subs] = await Promise.all([Category.find({ status: 'active' }).distinct('_id'), Subcategory.find({ status: { $ne: 'active' } }).distinct('_id')]);
  return { category: { $in: cats }, subcategory: { $nin: subs } };
}

export async function buildProductFilter(q) {
  const and = [{ status: 'active' }, await visibleCategoryFilter()];
  if (q.q) {
    const r = rx(q.q);
    and.push({ $or: [{ name: r }, { code: r }, { 'colours.variants.sku': r }, { tags: r }] });
  }
  if (q.category) and.push({ category: await refId(Category, q.category) });
  if (q.subcategory) {
    const extra = q.category ? { category: await refId(Category, q.category) } : {};
    if (oid(q.subcategory)) and.push({ subcategory: oid(q.subcategory) });
    else and.push({ subcategory: { $in: await Subcategory.find({ slug: String(q.subcategory), ...extra }).distinct('_id') } });
  }
  if (q.brand) and.push({ brand: { $in: await Brand.find({ slug: { $in: list(q.brand) } }).distinct('_id') } });
  const price = {};
  if (Number(q.minPrice) > 0) price.$gte = Math.round(Number(q.minPrice) * 100);
  if (Number(q.maxPrice) > 0) price.$lte = Math.round(Number(q.maxPrice) * 100);
  if (Object.keys(price).length) and.push({ effectivePrice: price });

  // Colour, size and availability must match on the same colour group / variant.
  const colours = list(q.colour); const sizes = list(q.size); const inStock = q.inStock === 'true';
  if (colours.length || sizes.length || inStock) {
    const variant = { isActive: true };
    if (sizes.length) variant.sizeLabel = { $in: sizes };
    if (inStock) variant.stock = { $gt: 0 };
    const group = { isActive: true, variants: { $elemMatch: variant } };
    if (colours.length) group.name = { $in: colours };
    and.push({ colours: { $elemMatch: group } });
  }
  if (Number(q.rating) > 0) and.push({ ratingAverage: { $gte: Number(q.rating) } });
  if (q.discount === 'true' || q.sale === 'true') and.push({ discountPercent: { $gt: 0 } });
  if (q.newArrival === 'true') and.push({ isNewArrival: true });
  if (q.featured === 'true') and.push({ isFeatured: true });
  if (q.flashSale === 'true') and.push({ isFlashSale: true });
  if (q.tag) and.push({ tags: String(q.tag).toLowerCase() });
  return { $and: and };
}

export async function searchProducts(q) {
  const { page, limit, skip } = pageParams(q, 12, 48);
  const filter = await buildProductFilter(q);
  const sort = { ...(SORTS[q.sort] || SORTS.newest), _id: -1 };
  const [docs, total] = await Promise.all([Product.find(filter).sort(sort).skip(skip).limit(limit).populate(POPULATE), Product.countDocuments(filter)]);
  return { items: docs.map((d) => publicProduct(d)), total, page, limit };
}

export async function facets() {
  const match = { status: 'active', ...(await visibleCategoryFilter()) };
  const [colours, sizes, brandIds, range] = await Promise.all([
    Product.aggregate([{ $match: match }, { $unwind: '$colours' }, { $match: { 'colours.isActive': true } }, { $group: { _id: '$colours.name', hex: { $first: '$colours.hex' } } }, { $sort: { _id: 1 } }]),
    Product.aggregate([{ $match: match }, { $unwind: '$colours' }, { $unwind: '$colours.variants' }, { $group: { _id: '$colours.variants.sizeLabel' } }]),
    Product.find(match).distinct('brand'),
    Product.aggregate([{ $match: match }, { $group: { _id: null, min: { $min: '$effectivePrice' }, max: { $max: '$effectivePrice' } } }]),
  ]);
  const brands = await Brand.find({ _id: { $in: brandIds }, status: 'active' }).select('name slug').sort('name');
  const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
  const rank = (s) => (order.includes(s) ? order.indexOf(s) : 100 + (parseInt(s, 10) || 0));
  return {
    colours: colours.map((c) => ({ name: c._id, hex: c.hex })),
    sizes: sizes.map((s) => s._id).sort((a, b) => rank(a) - rank(b)),
    brands, price: { min: range[0]?.min || 0, max: range[0]?.max || 0 },
  };
}
