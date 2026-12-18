/** Test environment. Import this before anything from src/. Uses its own database and temp folders. */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-test-'));
const suite = path.basename(process.argv[1] || 'suite').replace(/\W+/g, '_');
const base = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/atelier_test';
const url = new URL(base);
url.pathname = `/atelier_test_${suite}`;
Object.assign(process.env, {
  NODE_ENV: 'test', MONGODB_URI: url.toString(), MONGODB_TRANSACTIONS: process.env.TEST_TRANSACTIONS || 'false',
  JWT_SECRET: 'test-access-secret-test-access-secret-123', JWT_REFRESH_SECRET: 'test-refresh-secret-test-refresh-secret-123',
  UPLOAD_DIR: path.join(tmp, 'uploads'), PRIVATE_UPLOAD_DIR: path.join(tmp, 'private'), DEV_MAIL_DIR: path.join(tmp, 'mail'),
  UPLOAD_PROVIDER: 'local', MAX_FILE_SIZE_MB: '1', CLIENT_URL: 'http://localhost:5173', SMTP_HOST: '',
  PAYHERE_MERCHANT_ID: '1210000', PAYHERE_MERCHANT_SECRET: 'sandbox-secret', PUBLIC_API_URL: 'https://api.example.test',
});

const { default: mongoose } = await import('mongoose');
const { default: supertest } = await import('supertest');
const { default: sharp } = await import('sharp');
const { connectDb } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
export const m = await import('../src/models/index.js');
export const { env } = await import('../src/config/env.js');
const { hashPassword } = await import('../src/services/auth.service.js');

export let app;
export const api = () => supertest(app);
export const PASSWORD = 'Str0ng!Passw0rd';

export async function start() {
  await connectDb();
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((model) => model.init().then(() => model.createIndexes())));
  app = createApp();
}
export async function stop() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(tmp, { recursive: true, force: true });
}

export const png = (colour = '#336699') => sharp({ create: { width: 60, height: 80, channels: 3, background: colour } }).png().toBuffer();
export const auth = (token) => ({ Authorization: `Bearer ${token}` });
export const key = () => crypto.randomUUID();

let n = 0;
export async function customer(extra = {}) {
  n += 1;
  const body = { firstName: 'Nimal', lastName: 'Perera', email: `user${n}@example.com`, phone: '0771234567', password: PASSWORD, confirmPassword: PASSWORD, acceptTerms: true, ...extra };
  const res = await api().post('/api/auth/register').send(body);
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  return { token: res.body.data.accessToken, user: res.body.data.user, email: body.email, cookie: res.headers['set-cookie'] };
}
export async function admin() {
  await m.User.updateOne({ email: 'admin@test.lk' }, { $setOnInsert: { firstName: 'Ada', lastName: 'Admin', role: 'admin', passwordHash: await hashPassword(PASSWORD) } }, { upsert: true });
  const res = await api().post('/api/auth/login').send({ email: 'admin@test.lk', password: PASSWORD });
  return res.body.data.accessToken;
}

/** Category, brand, settings and delivery rules needed by checkout. */
export async function baseData() {
  const category = await m.Category.create({ name: 'Men', slug: 'men' });
  const subcategory = await m.Subcategory.create({ category: category._id, name: 'T-Shirts', slug: 't-shirts' });
  await m.ShopSettings.create({ key: 'main', bank: { bankName: 'Test Bank', accountNumber: '123', accountName: 'Atelier' }, enablePayhere: true, freeDeliveryThreshold: 2000000 });
  await m.DeliveryRule.create([
    { method: 'standard', scope: 'default', fee: 45000, estimate: '3-5 days' },
    { method: 'standard', scope: 'district', area: 'Colombo', fee: 30000 },
    { method: 'standard', scope: 'province', area: 'Western', fee: 35000 },
    { method: 'express', scope: 'default', fee: 95000 },
  ]);
  return { category, subcategory };
}

let p = 0;
export async function product(cats, { stock = 10, price = 300000, sizes = ['M'], status = 'active', ...extra } = {}) {
  p += 1;
  return m.Product.create({
    name: `Tee ${p}`, slug: `tee-${p}`, code: `T${p}`, category: cats.category._id, subcategory: cats.subcategory._id,
    regularPrice: price, sellingPrice: price, costPrice: Math.round(price / 2), status,
    colours: [{ name: 'Black', hex: '#171717', images: [], variants: sizes.map((s) => ({ sku: `T${p}-BLK-${s}`, sizeLabel: s, stock })) }],
    ...extra,
  });
}
export const variantOf = async (id, i = 0) => (await m.Product.findById(id)).colours[0].variants[i];

export const delivery = {
  customer: { firstName: 'Nimal', lastName: 'Perera', email: 'nimal@example.com', phone: '077 123 4567' },
  address: { firstName: 'Nimal', lastName: 'Perera', phone: '0771234567', houseNo: '12', street: 'Galle Road', city: 'Colombo', district: 'Colombo', province: 'Western' },
  deliveryMethod: 'standard', paymentMethod: 'cod',
};
export const addToCart = (token, prod, quantity = 1, variant = 0) =>
  api().post('/api/cart/items').set(auth(token)).send({ productId: String(prod._id), variantId: String(prod.colours[0].variants[variant]._id), quantity });
export const checkout = (token, over = {}, idem = key()) =>
  api().post('/api/orders').set(auth(token)).set('Idempotency-Key', idem).send({ ...delivery, ...over });
