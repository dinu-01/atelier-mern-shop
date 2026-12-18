import { start, stop, api, admin, customer, auth, baseData, png, m, env } from './helpers.js';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

let cats; let token; let id;
before(async () => { await start(); cats = await baseData(); token = await admin(); });
after(stop);
const file = (url) => path.join(env.uploadDir, url.replace('/uploads/', ''));
const get = async () => (await api().get(`/api/admin/products/${id}`).set(auth(token))).body.data;
const images = (colourId, buffers) => {
  const req = api().post(`/api/admin/products/${id}/colours/${colourId}/images`).set(auth(token));
  buffers.forEach((b, i) => req.attach('images', b, `p${i}.png`));
  return req;
};
const input = () => ({
  name: 'Premium Cotton T-Shirt', code: 'PCT1', category: String(cats.category._id), subcategory: String(cats.subcategory._id),
  regularPrice: 400000, sellingPrice: 400000, discountPrice: 300000, status: 'draft',
  colours: [{ name: 'Black', hex: '#171717', variants: [{ sizeLabel: 'S', sku: 'PCT-BLK-S', stock: 10 }, { sizeLabel: 'M', sku: 'PCT-BLK-M', stock: 15 }] }],
});

describe('product management', () => {
  it('creates a draft, computes the discount and records opening stock', async () => {
    const res = await api().post('/api/admin/products').set(auth(token)).send(input());
    assert.equal(res.status, 201, res.body.message);
    id = res.body.data._id;
    assert.equal(res.body.data.discountPercent, 25);
    assert.equal(res.body.data.totalStock, 25);
    assert.equal(await m.InventoryMovement.countDocuments({ product: id }), 2);
    assert.equal((await api().get('/api/products/premium-cotton-t-shirt')).status, 404, 'drafts stay private');
  });
  it('rejects duplicate SKUs, duplicate slugs and bad prices', async () => {
    const same = await api().post('/api/admin/products').set(auth(token)).send({ ...input(), code: 'PCT2', name: 'Other' });
    assert.equal(same.status, 409);
    const inside = input(); inside.code = 'PCT3'; inside.name = 'Third'; inside.colours[0].variants = [{ sizeLabel: 'S', sku: 'X1' }, { sizeLabel: 'M', sku: 'X1' }];
    assert.equal((await api().post('/api/admin/products').set(auth(token)).send(inside)).status, 422);
    assert.equal((await api().post('/api/admin/products').set(auth(token)).send({ ...input(), code: 'PCT4', name: 'Fourth', discountPrice: 500000, colours: [] })).status, 422);
  });
  it('allows several products without variants', async () => {
    for (const code of ['E1', 'E2']) assert.equal((await api().post('/api/admin/products').set(auth(token)).send({ ...input(), code, name: code, colours: [] })).status, 201);
  });
  it('refuses to publish without two images per colour', async () => {
    const p = await get();
    const res = await api().put(`/api/admin/products/${id}`).set(auth(token)).send({ status: 'active' });
    assert.equal(res.status, 422);
    assert.match(res.body.message, /2 images/);
    assert.equal((await images(p.colours[0]._id, [await png(), await png('#000000')])).status, 201);
    assert.equal((await api().put(`/api/admin/products/${id}`).set(auth(token)).send({ status: 'active' })).status, 200);
  });
  it('stores real re-encoded files and rejects fakes and oversize uploads', async () => {
    const p = await get();
    const [front, back] = p.colours[0].images;
    assert.deepEqual([front.type, back.type, front.isPrimary], ['front', 'back', true]);
    assert.ok(fs.existsSync(file(front.url)));
    assert.match(front.url, /^\/uploads\/products\/[\w-]+\.webp$/);
    assert.equal((await api().get(front.url)).status, 200);
    const fake = await images(p.colours[0]._id, [Buffer.from('<?php echo 1; ?>')]);
    assert.equal(fake.status, 422);
    const big = await images(p.colours[0]._id, [Buffer.alloc(1.5 * 1024 * 1024)]);
    assert.equal(big.status, 400);
  });
  it('adds a colour with its own images and keeps them separate', async () => {
    const res = await api().post(`/api/admin/products/${id}/colours`).set(auth(token)).send({ name: 'White', hex: '#FFFFFF', variants: [{ sizeLabel: 'S', sku: 'PCT-WHT-S', stock: 8 }, { sizeLabel: 'L', sku: 'PCT-WHT-L', stock: 0 }] });
    assert.equal(res.status, 201);
    const white = res.body.data.colours[1];
    assert.equal(white.isActive, false, 'hidden until it has images');
    await images(white._id, [await png('#ffffff'), await png('#eeeeee')]);
    assert.equal((await api().patch(`/api/admin/products/${id}/colours/${white._id}`).set(auth(token)).send({ isActive: true, name: 'Off White' })).status, 200);
    const shop = (await api().get('/api/products/premium-cotton-t-shirt')).body.data;
    assert.equal(shop.colours.length, 2);
    const [black, offWhite] = shop.colours;
    assert.equal(offWhite.name, 'Off White');
    assert.ok(!black.images.some((i) => offWhite.images.some((w) => w.url === i.url)));
    assert.equal(shop.costPrice, undefined, 'cost price is never public');
    assert.equal(black.variants[0].holds, undefined);
  });
  it('home showrooms separate published men, women and kids, using the first front image', async () => {
    const p = await get();
    const women = await m.Category.create({ name: 'Women', slug: 'women' });
    const kids = await m.Category.create({ name: 'Kids', slug: 'kids' });
    const child = await m.Product.create({ name: 'Kids showroom product', slug: 'kids-showroom-product', code: 'K-SHOWROOM', category: kids._id, regularPrice: 200000, sellingPrice: 200000, status: 'active', colours: [{ name: 'Blue', hex: '#9ecbdc', images: [{ type: 'back', url: '/uploads/kids-back.png', order: 0 }, { type: 'front', url: '/uploads/kids-front.png', order: 1 }] }] });
    const other = await m.Product.create({ name: 'Women showroom product', slug: 'women-showroom-exclusion', code: 'W-SHOWROOM', category: women._id, regularPrice: 300000, sellingPrice: 300000, status: 'active', colours: [{ name: 'Black', hex: '#171717', images: [{ type: 'front', url: '/uploads/women.png' }] }] });
    const draft = await m.Product.create({ name: 'Draft showroom exclusion', slug: 'draft-showroom-exclusion', code: 'D-SHOWROOM', category: cats.category._id, regularPrice: 300000, sellingPrice: 300000, status: 'draft', colours: [{ name: 'Black', hex: '#171717', images: [{ type: 'front', url: '/uploads/draft.png' }] }] });
    try {
      const res = await api().get('/api/home');
      assert.equal(res.status, 200, res.body.message);
      const items = res.body.data.showroom;
      assert.deepEqual(items.map((i) => i._id), [String(id)]);
      assert.equal(items[0].image, p.colours[0].images.find((i) => i.type === 'front').url);
      const ladies = res.body.data.womenShowroom;
      assert.deepEqual(ladies.map(i => i._id), [String(other._id)]);
      assert.equal(ladies[0].image, '/uploads/women.png');
      assert.equal(ladies[0].costPrice, undefined);
      const children = res.body.data.kidsShowroom;
      assert.deepEqual(children.map(i => i._id), [String(child._id)]);
      assert.equal(children[0].image, '/uploads/kids-front.png');
      assert.equal(children[0].costPrice, undefined);
      assert.equal(items[0].costPrice, undefined);
      assert.equal(items[0].price, (await m.Product.findById(id)).effectivePrice);
    } finally {
      await m.Product.deleteMany({ _id: { $in: [other._id, draft._id, child._id] } });
      await m.Category.deleteMany({ _id: { $in: [women._id, kids._id] } });
    }
  });
  it('adds a size and applies stock edits without overwriting sales', async () => {
    const p = await get();
    p.colours[0].variants.push({ sizeLabel: 'L', sku: 'PCT-BLK-L', stock: 8 });
    p.colours[0].variants[0].stock = 12;
    const body = { __v: p.__v, colours: p.colours };
    const res = await api().put(`/api/admin/products/${id}`).set(auth(token)).send(body);
    assert.equal(res.status, 200, res.body.message);
    assert.deepEqual(res.body.data.colours[0].variants.map((v) => v.stock), [12, 15, 8]);
    assert.equal(res.body.data.colours[0].images.length, 2, 'images survive an edit');
    assert.equal((await api().put(`/api/admin/products/${id}`).set(auth(token)).send(body)).status, 409, 'stale form is refused');
  });
  it('replaces, reorders, updates and deletes images safely', async () => {
    let p = await get();
    const group = p.colours[0];
    const old = group.images[1];
    const bad = await api().put(`/api/admin/products/${id}/images/${old._id}/file`).set(auth(token)).attach('image', Buffer.from('nope'), 'x.png');
    assert.equal(bad.status, 422);
    assert.ok(fs.existsSync(file(old.url)), 'old image kept when replacement fails');
    const res = await api().put(`/api/admin/products/${id}/images/${old._id}/file`).set(auth(token)).attach('image', await png('#123456'), 'n.png');
    assert.equal(res.status, 200);
    assert.ok(!fs.existsSync(file(old.url)));
    await images(group._id, [await png('#abcdef')]);
    p = await get();
    const ids = p.colours[0].images.map((i) => i._id).reverse();
    assert.equal((await api().patch(`/api/admin/products/${id}/colours/${group._id}/images/order`).set(auth(token)).send({ ids })).status, 200);
    assert.equal((await api().patch(`/api/admin/products/${id}/images/${ids[0]}`).set(auth(token)).send({ alt: 'Detail', isHover: true })).status, 200);
    const target = (await get()).colours[0].images.find((i) => i._id === ids[0]);
    assert.deepEqual([target.alt, target.isHover], ['Detail', true]);
    assert.equal((await api().delete(`/api/admin/products/${id}/images/${ids[0]}`).set(auth(token))).status, 200);
    assert.ok(!fs.existsSync(file(target.url)));
    const last = (await get()).colours[0].images[0];
    assert.equal((await api().delete(`/api/admin/products/${id}/images/${last._id}`).set(auth(token))).status, 422, 'published colours keep two images');
  });
  it('keeps a shared file when a duplicate product still uses it', async () => {
    const copy = (await api().post(`/api/admin/products/${id}/duplicate`).set(auth(token))).body.data;
    assert.equal(copy.status, 'draft');
    assert.equal(copy.totalStock, 0);
    const url = copy.colours[0].images[0].url;
    assert.equal((await api().delete(`/api/admin/products/${copy._id}`).set(auth(token))).status, 200);
    assert.ok(fs.existsSync(file(url)));
  });
  it('removes a colour and archives or deletes products', async () => {
    const p = await get();
    assert.equal((await api().delete(`/api/admin/products/${id}/colours/${p.colours[1]._id}`).set(auth(token))).status, 200);
    assert.equal((await get()).colours.length, 1);
    assert.equal((await api().post('/api/admin/products/bulk').set(auth(token)).send({ action: 'archive', ids: [id] })).status, 200);
    assert.equal((await api().get('/api/products/premium-cotton-t-shirt')).status, 404);
  });
  it('searches, filters, sorts and paginates on the server', async () => {
    await api().post('/api/admin/products/bulk').set(auth(token)).send({ action: 'activate', ids: [id] });
    const q = async (s) => (await api().get(`/api/products?${s}`)).body.data;
    assert.equal((await q('q=PCT-BLK-M')).total, 1);
    assert.equal((await q('q=cotton&colour=Black&size=M&inStock=true')).total, 1);
    assert.equal((await q('colour=Black&size=XXL')).total, 0);
    assert.equal((await q('minPrice=3500')).total, 0);
    assert.equal((await q('maxPrice=3000&discount=true&sort=price-asc&category=men&subcategory=t-shirts')).total, 1);
    assert.equal((await q('q=(.*')).total, 0);
    assert.equal((await api().get('/api/products/featured')).status, 200);
    assert.equal((await api().get('/api/products/new-arrivals')).status, 200);
    assert.equal((await api().get(`/api/products/${id}/related`)).status, 200);
  });
  it('protects categories, colours and coupons that are in use', async () => {
    assert.equal((await api().delete(`/api/admin/categories/${cats.category._id}`).set(auth(token))).status, 409);
    const colour = (await api().post('/api/admin/colours').set(auth(token)).send({ name: 'Black', hex: '#171717' })).body.data;
    assert.equal((await api().delete(`/api/admin/colours/${colour._id}`).set(auth(token))).status, 409);
    const other = (await api().post('/api/admin/categories').set(auth(token)).send({ name: 'Archive me' })).body.data;
    assert.equal(other.slug, 'archive-me');
    assert.equal((await api().post(`/api/admin/categories/${cats.category._id}/reassign`).set(auth(token)).send({ toCategory: other._id })).status, 200);
    assert.equal((await api().post('/api/admin/banners').set(auth(token)).send({ title: 'x', link: 'javascript:alert(1)' })).status, 422);
    assert.equal((await api().post('/api/admin/coupons').set(auth((await customer()).token)).send({})).status, 403);
  });
  it('writes an audit trail', async () => {
    assert.ok(await m.AuditLog.countDocuments({ entity: 'products' }) > 0);
  });
});
