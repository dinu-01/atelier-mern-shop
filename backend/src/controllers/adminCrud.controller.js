/** One well-tested CRUD implementation shared by the simple admin resources. */
import { Category, Subcategory, Brand, Colour, Size, Coupon, Banner, DeliveryRule, NewsletterSubscriber, Product } from '../models/index.js';
import { ok, paged, fail, pageParams, rx, slugify, pick } from '../utils/core.js';
import { removeIfUnused } from '../services/storage.service.js';
import { DISTRICTS, PROVINCES } from '../utils/locations.js';

const safeLink = (v) => !v || /^\/(?!\/)/.test(v) || /^https?:\/\//i.test(v);

function cleanImage(data) {
  if (data.image === undefined) return;
  const img = data.image;
  if (!img?.url) { data.image = { url: null, storageKey: null }; return; }
  const local = img.url === `/uploads/${img.storageKey}` && /^[a-z]+\/[\w-]+\.webp$/.test(img.storageKey || '');
  const cloud = /^https:\/\/res\.cloudinary\.com\//.test(img.url) && String(img.storageKey).startsWith('cloudinary:');
  if (!local && !cloud) fail(422, 'Upload the image using the upload button');
  data.image = { url: img.url, storageKey: img.storageKey };
}

export const RESOURCES = {
  categories: {
    Model: Category, fields: ['name', 'slug', 'description', 'image', 'displayOrder', 'status'], search: ['name'], sort: { displayOrder: 1, name: 1 }, slug: true,
    beforeDelete: async (doc) => {
      if (await Product.exists({ category: doc._id })) fail(409, 'This category still has products. Reassign them or archive the category instead.');
      if (await Subcategory.exists({ category: doc._id })) fail(409, 'Delete or move its subcategories first.');
    },
  },
  subcategories: {
    Model: Subcategory, fields: ['category', 'name', 'slug', 'description', 'image', 'displayOrder', 'status'], search: ['name'], filters: ['category'], sort: { category: 1, displayOrder: 1 }, slug: true, populate: { path: 'category', select: 'name' },
    beforeSave: async (data) => { if (data.category && !(await Category.exists({ _id: data.category }))) fail(422, 'Choose a parent category'); },
    beforeDelete: async (doc) => { if (await Product.exists({ subcategory: doc._id })) fail(409, 'This subcategory still has products. Reassign them or archive it instead.'); },
  },
  brands: {
    Model: Brand, fields: ['name', 'slug', 'description', 'image', 'status'], search: ['name'], sort: { name: 1 }, slug: true,
    beforeDelete: async (doc) => { if (await Product.exists({ brand: doc._id })) fail(409, 'Products use this brand. Archive it instead.'); },
  },
  colours: {
    Model: Colour, fields: ['name', 'hex', 'status'], search: ['name', 'hex'], sort: { name: 1 },
    beforeDelete: async (doc) => { if (await Product.exists({ $or: [{ 'colours.colour': doc._id }, { 'colours.name': doc.name }] })) fail(409, 'Product variants use this colour. Archive it instead.'); },
  },
  sizes: {
    Model: Size, fields: ['label', 'group', 'description', 'chest', 'waist', 'hip', 'length', 'displayOrder', 'status'], search: ['label'], filters: ['group'], sort: { group: 1, displayOrder: 1 },
    beforeDelete: async (doc) => { if (await Product.exists({ 'colours.variants.sizeLabel': doc.label })) fail(409, 'Product variants use this size. Archive it instead.'); },
  },
  coupons: {
    Model: Coupon, fields: ['code', 'type', 'value', 'minOrder', 'maxDiscount', 'startsAt', 'expiresAt', 'usageLimit', 'perCustomerLimit', 'categories', 'products', 'status'], search: ['code'], filters: ['type'], sort: { createdAt: -1 }, hide: ['redemptions'],
    beforeSave: async (data, existing) => {
      const type = data.type || existing?.type; const value = data.value ?? existing?.value;
      if (type === 'percentage' && value > 100) fail(422, 'A percentage cannot exceed 100');
      const start = data.startsAt ?? existing?.startsAt; const end = data.expiresAt ?? existing?.expiresAt;
      if (start && end && new Date(end) <= new Date(start)) fail(422, 'Expiry must be after the start date');
    },
    beforeDelete: async (doc) => { if (doc.usedCount > 0) fail(409, 'This coupon has been used. Archive it instead.'); },
  },
  banners: {
    Model: Banner, fields: ['placement', 'title', 'subtitle', 'description', 'buttonText', 'link', 'secondaryText', 'secondaryLink', 'image', 'tag', 'displayOrder', 'status'], search: ['title'], filters: ['placement'], sort: { placement: 1, displayOrder: 1 },
    beforeSave: async (data) => { if (!safeLink(data.link) || !safeLink(data.secondaryLink)) fail(422, 'Links must start with "/" or "https://"'); },
  },
  'delivery-rules': {
    Model: DeliveryRule, fields: ['method', 'scope', 'area', 'fee', 'freeAbove', 'estimate', 'status'], search: ['area', 'method'], filters: ['method', 'scope'], sort: { method: 1, scope: 1, area: 1 },
    beforeSave: async (data, existing) => {
      const scope = data.scope || existing?.scope || 'default'; const area = data.area ?? existing?.area;
      if (scope === 'default') data.area = '';
      else if (scope === 'district' && !DISTRICTS.includes(area)) fail(422, 'Choose a valid district');
      else if (scope === 'province' && !PROVINCES[area]) fail(422, 'Choose a valid province');
    },
  },
  newsletter: { Model: NewsletterSubscriber, fields: ['email', 'status'], search: ['email'], sort: { createdAt: -1 } },
};

const NULLABLE_DATES = ['startsAt', 'expiresAt'];
async function input(cfg, body, existing) {
  const data = pick(body, cfg.fields);
  for (const k of NULLABLE_DATES) if (data[k] === '') data[k] = null;
  cleanImage(data);
  if (cfg.slug && (data.slug !== undefined || data.name !== undefined)) data.slug = slugify(data.slug || existing?.slug || data.name);
  await cfg.beforeSave?.(data, existing);
  return data;
}
const view = (cfg, doc) => { const o = doc.toObject(); for (const k of cfg.hide || []) delete o[k]; return o; };

export function crud(name) {
  const cfg = RESOURCES[name];
  const load = async (id) => (await cfg.Model.findById(id)) || fail(404, 'Record not found');
  return {
    async list(req, res) {
      const { page, limit, skip } = pageParams(req.query, 20, 500);
      const filter = {};
      if (req.query.q) filter.$or = cfg.search.map((f) => ({ [f]: rx(req.query.q) }));
      if (req.query.status) filter.status = req.query.status;
      for (const f of cfg.filters || []) if (req.query[f]) filter[f] = req.query[f];
      const query = cfg.Model.find(filter).sort(cfg.sort).skip(skip).limit(limit);
      if (cfg.populate) query.populate(cfg.populate);
      const [docs, total] = await Promise.all([query, cfg.Model.countDocuments(filter)]);
      paged(res, docs.map((d) => view(cfg, d)), total, page, limit);
    },
    async get(req, res) { ok(res, view(cfg, await load(req.params.id))); },
    async create(req, res) {
      const doc = await cfg.Model.create(await input(cfg, req.body));
      ok(res, view(cfg, doc), 'Created', 201);
    },
    async update(req, res) {
      const doc = await load(req.params.id);
      const oldKey = doc.image?.storageKey;
      doc.set(await input(cfg, req.body, doc));
      await doc.save();
      if (oldKey && oldKey !== doc.image?.storageKey) await removeIfUnused(oldKey);
      ok(res, view(cfg, doc), 'Saved');
    },
    async remove(req, res) {
      const doc = await load(req.params.id);
      await cfg.beforeDelete?.(doc);
      await doc.deleteOne();
      await removeIfUnused(doc.image?.storageKey);
      ok(res, null, 'Deleted');
    },
  };
}

export async function reassignCategory(req, res) {
  const { toCategory, toSubcategory } = req.body;
  if (String(toCategory) === req.params.id) fail(422, 'Choose a different category');
  if (!(await Category.exists({ _id: toCategory, status: { $ne: 'archived' } }))) fail(422, 'Choose a destination category');
  if (toSubcategory && !(await Subcategory.exists({ _id: toSubcategory, category: toCategory }))) fail(422, 'Subcategory does not belong to that category');
  const r = await Product.updateMany({ category: req.params.id }, { category: toCategory, subcategory: toSubcategory || null, $inc: { __v: 1 } });
  ok(res, { moved: r.modifiedCount }, `${r.modifiedCount} product(s) moved`);
}
