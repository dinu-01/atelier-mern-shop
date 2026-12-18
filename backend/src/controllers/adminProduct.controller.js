import { Product, Category, Subcategory, Colour, Size, Order, Cart, Wishlist, Review } from '../models/index.js';
import { ok, paged, fail, pageParams, rx, slugify, pick, randomToken } from '../utils/core.js';
import { saveImage, removeIfUnused } from '../services/storage.service.js';
import { recordMovement } from '../services/inventory.service.js';
import { POPULATE } from '../services/catalog.service.js';

const SCALARS = ['name', 'slug', 'code', 'brand', 'category', 'subcategory', 'shortDescription', 'description', 'material', 'fabricType', 'careInstructions',
  'gender', 'ageGroup', 'specifications', 'tags', 'costPrice', 'regularPrice', 'sellingPrice', 'discountPrice', 'status', 'isFeatured', 'isNewArrival', 'isFlashSale'];
const PRICES = ['costPrice', 'regularPrice', 'sellingPrice', 'discountPrice'];

export function adminProduct(p) {
  const o = p.toObject();
  for (const c of o.colours) for (const v of c.variants) { delete v.holds; delete v.restores; }
  return o;
}
const load = async (id) => (await Product.findById(id)) || fail(404, 'Product not found');
const variantsOf = (p) => p.colours.flatMap((c) => c.variants);
const imageKeys = (colours) => colours.flatMap((c) => c.images.map((i) => i.storageKey));

export function publishProblems(p) {
  const problems = [];
  const live = p.colours.filter((c) => c.isActive);
  if (!live.length) problems.push('add at least one colour');
  for (const c of live) {
    if (c.images.length < 2) problems.push(`${c.name} needs at least 2 images (front and back)`);
    if (!c.variants.some((v) => v.isActive)) problems.push(`${c.name} needs at least one size`);
  }
  return problems;
}
function assertPublishable(p) {
  if (p.status !== 'active') return;
  const problems = publishProblems(p);
  if (problems.length) fail(422, `This product cannot be published yet: ${problems.join('; ')}.`);
}

function scalarInput(body) {
  const data = pick(body, SCALARS);
  for (const key of ['brand', 'subcategory']) if (data[key] === '') data[key] = null;
  if (data.gender === '') data.gender = 'unisex';
  for (const key of PRICES) {
    if (data[key] === '' || data[key] === null) data[key] = key === 'discountPrice' ? null : 0;
    else if (data[key] !== undefined) data[key] = Number(data[key]);
  }
  if (typeof data.tags === 'string') data.tags = data.tags.split(',').map((t) => t.trim()).filter(Boolean);
  return data;
}
async function assertCategory(categoryId, subcategoryId) {
  if (!(await Category.exists({ _id: categoryId }))) fail(422, 'Choose a valid category');
  if (subcategoryId && !(await Subcategory.exists({ _id: subcategoryId, category: categoryId }))) fail(422, 'That subcategory does not belong to the chosen category');
}

async function variantInput(input, code, colourName) {
  let { sizeLabel } = input;
  if (input.size) sizeLabel = (await Size.findById(input.size))?.label || sizeLabel;
  if (!sizeLabel) fail(422, `Choose a size for every ${colourName} variant`);
  const stock = Number(input.stock ?? 0);
  if (!Number.isInteger(stock) || stock < 0) fail(422, 'Stock must be a whole number, 0 or more');
  return {
    sku: String(input.sku || `${code}-${slugify(colourName).slice(0, 8)}-${sizeLabel}`).toUpperCase().replace(/\s+/g, ''),
    size: input.size || undefined, sizeLabel, stock,
    lowStockThreshold: Math.max(0, parseInt(input.lowStockThreshold ?? 3, 10) || 0),
    priceOverride: input.priceOverride ? Number(input.priceOverride) : null,
    isActive: input.isActive !== false,
  };
}
async function colourInput(input) {
  const library = input.colour ? await Colour.findById(input.colour) : null;
  const name = String(input.name || library?.name || '').trim();
  const hex = input.hex || library?.hex;
  if (!name || !hex) fail(422, 'Every colour needs a name and HEX code');
  return { colour: library?._id, name, hex, isActive: input.isActive !== false };
}

async function uniqueSlug(base) {
  let slug = slugify(base);
  while (await Product.exists({ slug })) slug = `${slugify(base)}-${randomToken(2)}`;
  return slug;
}

export async function list(req, res) {
  const { page, limit, skip } = pageParams(req.query, 15);
  const filter = {};
  const q = req.query;
  if (q.q) { const r = rx(q.q); filter.$or = [{ name: r }, { code: r }, { 'colours.variants.sku': r }]; }
  if (q.status) filter.status = q.status; else filter.status = { $ne: 'archived' };
  if (q.category) filter.category = q.category;
  if (q.brand) filter.brand = q.brand;
  if (q.stock === 'out') filter.totalStock = 0;
  if (q.flag && ['isFeatured', 'isNewArrival', 'isSale', 'isFlashSale'].includes(q.flag)) filter[q.flag] = true;
  const sort = { name: { name: 1 }, price: { effectivePrice: 1 }, stock: { totalStock: 1 } }[q.sort] || { createdAt: -1 };
  const [docs, total] = await Promise.all([Product.find(filter).sort(sort).skip(skip).limit(limit).populate(POPULATE), Product.countDocuments(filter)]);
  paged(res, docs.map(adminProduct), total, page, limit);
}

export async function get(req, res) { ok(res, adminProduct(await load(req.params.id))); }

export async function create(req, res) {
  const data = scalarInput(req.body);
  if (!data.name || !data.code) fail(422, 'Product name and code are required');
  await assertCategory(data.category, data.subcategory);
  data.slug = data.slug ? slugify(data.slug) : await uniqueSlug(data.name);
  data.colours = [];
  for (const c of req.body.colours || []) {
    const group = await colourInput(c);
    group.variants = await Promise.all((c.variants || []).map((v) => variantInput(v, data.code, group.name)));
    data.colours.push(group);
  }
  const product = new Product(data);
  assertPublishable(product);
  await product.save();
  for (const v of variantsOf(product)) if (v.stock) await recordMovement(product._id, v._id, v.stock, { type: 'initial', reason: 'Product created', admin: req.user._id });
  ok(res, adminProduct(product), 'Product created', 201);
}

async function isOrdered(variantIds) { return Order.exists({ 'items.variantId': { $in: variantIds } }); }

async function retireVariants(group, keepIds) {
  for (const v of [...group.variants]) {
    if (keepIds.has(String(v._id))) continue;
    if (v.reservedQuantity > 0) fail(409, `${v.sku} is reserved by a checkout in progress. Try again in a few minutes.`);
    // Keep variants that appear on orders so cancellations and returns can restock them.
    if (await isOrdered([v._id])) v.isActive = false;
    else group.variants.pull(v._id);
  }
}
async function removeColourGroup(product, group) {
  if (group.variants.some((v) => v.reservedQuantity > 0)) fail(409, `${group.name} is part of a checkout in progress. Try again shortly.`);
  if (await isOrdered(group.variants.map((v) => v._id))) group.isActive = false;
  else product.colours.pull(group._id);
}

export async function update(req, res) {
  const product = await load(req.params.id);
  if (req.body.__v !== undefined && Number(req.body.__v) !== product.__v) fail(409, 'This product changed since you opened it (for example, a sale). Reload and try again.');
  const data = scalarInput(req.body);
  if (data.slug !== undefined) data.slug = data.slug ? slugify(data.slug) : product.slug;
  product.set(data);
  await assertCategory(product.category, product.subcategory);
  const before = new Map(variantsOf(product).map((v) => [String(v._id), v.stock]));
  const oldKeys = imageKeys(product.colours);

  if (Array.isArray(req.body.colours)) {
    const keep = new Set(req.body.colours.map((c) => String(c._id || '')));
    for (const group of [...product.colours]) if (!keep.has(String(group._id))) await removeColourGroup(product, group);
    for (const input of req.body.colours) {
      let group = input._id && product.colours.id(input._id);
      const attrs = await colourInput(input);
      if (!group) { product.colours.push(attrs); group = product.colours.at(-1); } else group.set(attrs);
      const keepVariants = new Set((input.variants || []).map((v) => String(v._id || '')));
      const newOnes = [];
      for (const vin of input.variants || []) {
        const existing = vin._id && group.variants.id(vin._id);
        const next = await variantInput(vin, product.code, group.name);
        if (existing) { const { stock, ...rest } = next; existing.set(rest); if (vin.stock !== undefined) existing.stock = stock; }
        else newOnes.push(next);
      }
      await retireVariants(group, keepVariants);
      group.variants.push(...newOnes);
    }
  }
  assertPublishable(product);
  product.increment();
  await product.save();
  for (const v of variantsOf(product)) {
    const change = v.stock - (before.get(String(v._id)) || 0);
    if (change) await recordMovement(product._id, v._id, change, { type: 'adjustment', reason: 'Edited in product form', admin: req.user._id });
  }
  await removeIfUnused(oldKeys);
  ok(res, adminProduct(product), 'Product updated');
}

async function removeOrArchive(id) {
  const product = await load(id);
  if (variantsOf(product).some((v) => v.reservedQuantity > 0) || await Order.exists({ 'items.product': product._id })) {
    product.status = 'archived';
    await product.save();
    return 'archived';
  }
  const keys = imageKeys(product.colours);
  await product.deleteOne();
  await Promise.all([Cart.updateMany({}, { $pull: { items: { product: product._id } } }), Wishlist.updateMany({}, { $pull: { products: product._id } }), Review.deleteMany({ product: product._id })]);
  await removeIfUnused(keys);
  return 'deleted';
}
export async function remove(req, res) {
  const result = await removeOrArchive(req.params.id);
  ok(res, { result }, result === 'archived' ? 'Product has order history, so it was archived' : 'Product deleted');
}

export async function bulk(req, res) {
  const { action, ids } = req.body;
  if (!['activate', 'deactivate', 'archive'].includes(action) || !Array.isArray(ids) || !ids.length) fail(422, 'Choose products and an action');
  let updated = 0; const skipped = [];
  for (const id of ids.slice(0, 100)) {
    const product = await Product.findById(id);
    if (!product) continue;
    product.status = { activate: 'active', deactivate: 'inactive', archive: 'archived' }[action];
    const problems = action === 'activate' ? publishProblems(product) : [];
    if (problems.length) { skipped.push(`${product.name}: ${problems[0]}`); continue; }
    await product.save(); updated += 1;
  }
  ok(res, { updated, skipped }, `${updated} product(s) updated${skipped.length ? `, ${skipped.length} skipped` : ''}`);
}

export async function duplicate(req, res) {
  const source = (await load(req.params.id)).toObject();
  const suffix = randomToken(2).toUpperCase();
  delete source._id; delete source.__v; delete source.createdAt; delete source.updatedAt;
  Object.assign(source, { name: `${source.name} (Copy)`.slice(0, 150), code: `${source.code}-${suffix}`, slug: await uniqueSlug(`${source.name} copy`), status: 'draft', soldCount: 0, viewCount: 0, ratingAverage: 0, ratingCount: 0, isFlashSale: false });
  for (const c of source.colours) {
    delete c._id;
    for (const i of c.images) delete i._id;
    for (const v of c.variants) { delete v._id; v.sku = `${v.sku}-${suffix}`; v.stock = 0; v.reservedQuantity = 0; v.holds = []; v.restores = []; }
  }
  const copy = await Product.create(source);
  ok(res, adminProduct(copy), 'Duplicated as a draft with zero stock', 201);
}

// ---------- colours ----------
export async function addColour(req, res) {
  const product = await load(req.params.id);
  const group = await colourInput(req.body);
  group.variants = await Promise.all((req.body.variants || []).map((v) => variantInput(v, product.code, group.name)));
  // A colour has no images yet, so it starts hidden on a published product.
  if (product.status === 'active') group.isActive = false;
  product.colours.push(group);
  await product.save();
  ok(res, adminProduct(product), product.status === 'active' ? 'Colour added as hidden. Upload images, then make it visible.' : 'Colour added', 201);
}
const groupOf = (product, id) => product.colours.id(id) || fail(404, 'Colour not found on this product');

export async function updateColour(req, res) {
  const product = await load(req.params.id);
  const group = groupOf(product, req.params.colourId);
  group.set(await colourInput({ ...group.toObject(), ...pick(req.body, ['colour', 'name', 'hex', 'isActive']) }));
  assertPublishable(product);
  await product.save();
  ok(res, adminProduct(product), 'Colour updated');
}
export async function removeColour(req, res) {
  const product = await load(req.params.id);
  const group = groupOf(product, req.params.colourId);
  const keys = group.images.map((i) => i.storageKey);
  await removeColourGroup(product, group);
  assertPublishable(product);
  await product.save();
  await removeIfUnused(keys);
  ok(res, adminProduct(product), 'Colour removed');
}

// ---------- images ----------
function normalise(group) {
  [...group.images].sort((a, b) => a.order - b.order).forEach((img, i) => { img.order = i; });
}
const single = (product, field, imageId) => product.colours.forEach((c) => c.images.forEach((i) => { i[field] = String(i._id) === String(imageId); }));

export async function uploadImages(req, res) {
  const product = await load(req.params.id);
  const group = groupOf(product, req.params.colourId);
  if (!req.files?.length) fail(422, 'Choose at least one image');
  if (group.images.length + req.files.length > 12) fail(422, 'A colour can have up to 12 images');
  const types = String(req.body.types || '').split(',');
  const saved = [];
  try {
    for (const file of req.files) saved.push(await saveImage(file, 'products'));
    saved.forEach((s, i) => {
      const type = ['front', 'back', 'detail'].includes(types[i]) ? types[i] : !group.images.some((x) => x.type === 'front') ? 'front' : !group.images.some((x) => x.type === 'back') ? 'back' : 'detail';
      group.images.push({ ...s, type, order: group.images.length, alt: `${product.name} in ${group.name}, ${type} view` });
    });
    if (!product.colours.some((c) => c.images.some((i) => i.isPrimary))) group.images[0].isPrimary = true;
    await product.save();
  } catch (err) {
    await removeIfUnused(saved.map((s) => s.storageKey));
    throw err;
  }
  ok(res, adminProduct(product), `${saved.length} image(s) uploaded`, 201);
}

function findImage(product, imageId) {
  for (const group of product.colours) { const img = group.images.id(imageId); if (img) return { group, img }; }
  return fail(404, 'Image not found');
}

export async function updateImage(req, res) {
  const product = await load(req.params.id);
  const { img } = findImage(product, req.params.imageId);
  if (req.body.alt !== undefined) img.alt = String(req.body.alt).slice(0, 200);
  if (req.body.type !== undefined) img.type = req.body.type;
  if (req.body.isPrimary === true) single(product, 'isPrimary', img._id);
  if (req.body.isHover === true) single(product, 'isHover', img._id);
  await product.save();
  ok(res, adminProduct(product), 'Image updated');
}

/** The new file is stored and saved before the old one is removed. */
export async function replaceImage(req, res) {
  const product = await load(req.params.id);
  const { img } = findImage(product, req.params.imageId);
  const oldKey = img.storageKey;
  const saved = await saveImage(req.file, 'products');
  img.url = saved.url; img.storageKey = saved.storageKey;
  try { await product.save(); } catch (err) { await removeIfUnused(saved.storageKey); throw err; }
  await removeIfUnused(oldKey);
  ok(res, adminProduct(product), 'Image replaced');
}

async function deleteImageSet(product, ids) {
  const keys = [];
  for (const id of ids) {
    const { group, img } = findImage(product, id);
    keys.push(img.storageKey);
    group.images.pull(img._id);
    normalise(group);
  }
  assertPublishable(product);
  await product.save();
  await removeIfUnused(keys);
}
export async function deleteImage(req, res) {
  const product = await load(req.params.id);
  await deleteImageSet(product, [req.params.imageId]);
  ok(res, adminProduct(product), 'Image deleted');
}
export async function deleteImages(req, res) {
  const product = await load(req.params.id);
  const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
  if (!ids.length) fail(422, 'Select images first');
  await deleteImageSet(product, ids);
  ok(res, adminProduct(product), `${ids.length} image(s) deleted`);
}
export async function reorderImages(req, res) {
  const product = await load(req.params.id);
  const group = groupOf(product, req.params.colourId);
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(String) : [];
  if (ids.length !== group.images.length || !group.images.every((i) => ids.includes(String(i._id)))) fail(422, 'Image list does not match');
  group.images.forEach((i) => { i.order = ids.indexOf(String(i._id)); });
  await product.save();
  ok(res, adminProduct(product), 'Order saved');
}
