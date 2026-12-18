/**
 * Safe to run repeatedly: it only creates what is missing. It never deletes or overwrites
 * customers, orders, products, settings or the administrator's password.
 */
import mongoose from 'mongoose';
import { env, assertEnv } from '../config/env.js';
import { connectDb } from '../config/db.js';
import { User, Category, Subcategory, Brand, Colour, Size, Product, Banner, Coupon, DeliveryRule, ShopSettings, InventoryMovement } from '../models/index.js';
import { hashPassword } from '../services/auth.service.js';
import { saveImage } from '../services/storage.service.js';
import { slugify } from '../utils/core.js';
import { productImage, composition, logoMark } from './art.js';
import { CATEGORIES, BRANDS, COLOURS, SIZES, PRODUCTS } from './data.js';

const upsert = (Model, filter, data) => Model.findOneAndUpdate(filter, { $setOnInsert: data }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
const store = async (buffer, folder) => saveImage({ buffer: await buffer }, folder);
const lkr = (n) => n * 100;

export async function seed({ log = console.log } = {}) {
  const strong = env.adminPassword.length >= 10 && /[a-z]/.test(env.adminPassword) && /[A-Z]/.test(env.adminPassword) && /\d/.test(env.adminPassword) && /[^A-Za-z0-9]/.test(env.adminPassword);
  if (!(await User.exists({ email: env.adminEmail }))) {
    if (!strong) throw new Error('Set ADMIN_PASSWORD in backend/.env (10+ characters with upper, lower, number and symbol) before seeding.');
    await User.create({ firstName: 'Store', lastName: 'Admin', email: env.adminEmail, passwordHash: await hashPassword(env.adminPassword), role: 'admin' });
    log(`Administrator created: ${env.adminEmail}`);
  } else log('Administrator already exists; password left unchanged.');

  const colours = {};
  for (const [name, hex] of Object.entries(COLOURS)) colours[name] = await upsert(Colour, { name }, { name, hex });
  const sizes = {};
  for (const s of SIZES) sizes[s.label] = await upsert(Size, { label: s.label }, s);
  const brands = {};
  for (const name of BRANDS) brands[name] = await upsert(Brand, { slug: slugify(name) }, { name, slug: slugify(name) });

  const categoryArt = {
    men: { from: '#e9e2d6', to: '#cfc3b0', items: [['jacket', '#6B7045', 40, 190, 1.05, -5], ['trousers', '#D8C3A5', 370, 360, 0.95, 6]] },
    women: { from: '#f3e8e2', to: '#d9c3b8', items: [['dress', '#B5654A', 150, 180, 1.18, 0], ['blouse', '#EFE9DD', -60, 520, 0.6, -9]] },
    kids: { from: '#e6ece4', to: '#c4d0c0', items: [['romper', '#D4A5A5', 20, 140, 0.85, -7], ['set', '#C99A2E', 370, 430, 0.85, 7]] },
  };
  const cats = {}; const subs = {};
  for (const c of CATEGORIES) {
    let cat = await Category.findOne({ slug: c.slug });
    if (!cat) cat = await Category.create({ name: c.name, slug: c.slug, description: c.description, displayOrder: c.order, image: await store(composition(900, 1100, { ...categoryArt[c.slug], arch: [170, 150, 560, '#f8f6f2'] }), 'categories') });
    cats[c.slug] = cat;
    for (const [i, name] of c.subs.entries()) subs[`${c.slug}/${name}`] = await upsert(Subcategory, { category: cat._id, slug: slugify(name) }, { category: cat._id, name, slug: slugify(name), displayOrder: i });
  }

  let created = 0;
  for (const [index, [cat, sub, name, art, price, discount, colourNames, sizeList, material, flags]] of PRODUCTS.entries()) {
    const code = `ATL-${cat[0].toUpperCase()}${String(index + 1).padStart(3, '0')}`;
    if (await Product.exists({ $or: [{ code }, { slug: slugify(name) }] })) continue;
    const groups = [];
    for (const [ci, colourName] of colourNames.entries()) {
      const hex = COLOURS[colourName];
      const images = [];
      for (const [order, view] of (ci === 0 ? ['front', 'back', 'detail'] : ['front', 'back']).entries()) {
        images.push({ ...(await store(productImage(art, hex, view), 'products')), type: view, order, alt: `${name} in ${colourName}, ${view} view`, isPrimary: ci === 0 && view === 'front' });
      }
      groups.push({
        colour: colours[colourName]._id, name: colourName, hex, images,
        variants: sizeList.map((label, si) => {
          // Deliberately mixed stock so low and sold-out states can be seen.
          const seedling = (index * 7 + ci * 5 + si * 3) % 17;
          const stock = colourName === 'White' && si === 2 ? 0 : seedling === 0 ? 0 : seedling < 3 ? 2 : 4 + seedling;
          return { sku: `${code}-${slugify(colourName)}-${label}`.toUpperCase(), size: sizes[label]._id, sizeLabel: label, stock, lowStockThreshold: 3 };
        }),
      });
    }
    const gender = cat;
    const product = await Product.create({
      name, slug: slugify(name), code, brand: brands[cat === 'kids' ? 'Little Atelier' : BRANDS[index % 3]]._id, category: cats[cat]._id, subcategory: subs[`${cat}/${sub}`]._id,
      shortDescription: `${material}. Cut for an easy, modern fit.`,
      description: `The ${name} is designed to be worn often. Made from ${material.toLowerCase()}, with clean finishing and a relaxed, modern line that pairs easily with the rest of your wardrobe.`,
      material, fabricType: material.split(',')[0], careInstructions: 'Machine wash cold with similar colours. Do not bleach. Dry in shade. Warm iron if needed.',
      gender, ageGroup: cat === 'kids' ? 'Kids' : 'Adult', specifications: [{ label: 'Fit', value: 'Regular' }, { label: 'Country of design', value: 'Sri Lanka' }],
      tags: [...(index % 3 === 0 ? ['resort'] : []), ...(index % 4 === 0 ? ['workday'] : [])],
      costPrice: lkr(Math.round(price * 0.45)), regularPrice: lkr(price), sellingPrice: lkr(price), discountPrice: discount ? lkr(discount) : null,
      colours: groups, status: 'active', isNewArrival: flags.includes('n'), isFeatured: flags.includes('f'), isFlashSale: flags.includes('x'),
    });
    await InventoryMovement.insertMany(product.colours.flatMap((c) => c.variants.filter((v) => v.stock).map((v) => ({ product: product._id, productName: name, variantId: v._id, sku: v.sku, colourName: c.name, size: v.sizeLabel, previous: 0, change: v.stock, next: v.stock, type: 'initial', reason: 'Sample data' }))));
    created += 1;
  }
  log(`Products created: ${created} (${await Product.countDocuments()} total)`);

  const banners = [
    { placement: 'hero', title: 'The Linen Edit', subtitle: 'New season', description: 'Breathable layers in warm neutrals, made for tropical days.', buttonText: 'Shop now', link: '/shop?newArrival=true', secondaryText: 'Explore collection', secondaryLink: '/collections', art: [1800, 1000, { from: '#efe8dc', to: '#d8c9b0', arch: [930, 90, 700, '#f8f6f2'], items: [['dress', '#B5654A', 880, 170, 1.05, -3], ['shirt', '#EFE9DD', 1270, 250, 0.95, 5]] }] },
    { placement: 'hero', title: 'Quiet Tailoring', subtitle: 'Workwear, softened', description: 'Sharp lines and relaxed comfort for the week ahead.', buttonText: 'Shop men', link: '/shop/men', secondaryText: 'Shop women', secondaryLink: '/shop/women', art: [1800, 1000, { from: '#e4e2de', to: '#bfbab1', arch: [960, 70, 660, '#eeebe5'], items: [['jacket', '#44464B', 900, 140, 1.1, 0], ['trousers', '#D8C3A5', 1300, 300, 0.9, 4]] }] },
    { placement: 'hero', title: 'Little Explorers', subtitle: "Kids' collection", description: 'Soft, durable pieces that keep up with every adventure.', buttonText: 'Shop kids', link: '/shop/kids', art: [1800, 1000, { from: '#e8eee6', to: '#c2d0bd', arch: [950, 110, 680, '#f4f6f1'], items: [['set', '#C99A2E', 900, 210, 1, -5], ['dress', '#D4A5A5', 1280, 260, 0.9, 6]] }] },
    { placement: 'collection', title: 'Resort Collection', description: 'Light fabrics for long weekends by the coast.', buttonText: 'View collection', link: '/shop?tag=resort', tag: 'resort', art: [1200, 900, { from: '#e3ecee', to: '#b9d0d6', items: [['shirt', '#9CC3E6', 130, 90, 0.95, -6], ['shorts', '#D8C3A5', 560, 240, 0.9, 6]] }] },
    { placement: 'collection', title: 'The Workday Edit', description: 'Pieces that move from desk to dinner.', buttonText: 'View collection', link: '/shop?tag=workday', tag: 'workday', art: [1200, 900, { from: '#ece7e0', to: '#cbbfae', items: [['blouse', '#EFE9DD', 130, 80, 0.95, -4], ['skirt', '#6B7045', 560, 120, 0.95, 5]] }] },
    { placement: 'seasonal', title: 'Monsoon Layers', description: 'Hoodies and jackets for cooler hill-country evenings.', buttonText: 'Shop layers', link: '/shop?q=jacket', art: [1600, 700, { from: '#d9dde3', to: '#a9b2bf', items: [['hoodie', '#1F2A44', 620, 30, 0.82, -5], ['jacket', '#6B7045', 1020, 40, 0.82, 5]] }] },
    { placement: 'promo', title: 'Up to 30% off selected styles', description: 'Limited sizes. While stocks last.', buttonText: 'Shop the sale', link: '/shop?sale=true', art: [1600, 700, { from: '#f0ded2', to: '#d6ab94', items: [['dress', '#6E1F32', 720, 20, 0.85, -6], ['hoodie', '#EFE9DD', 1080, 40, 0.8, 6]] }] },
    ...[['dress', '#9CAF98'], ['shirt', '#B5654A'], ['jeans', '#1F2A44'], ['blouse', '#D4A5A5'], ['hoodie', '#D8C3A5'], ['romper', '#9CC3E6']]
      .map(([type, hex], i) => ({ placement: 'gallery', title: `Studio look ${i + 1}`, link: '/shop', art: [600, 600, { from: '#f4f1ec', to: ['#ddd3c4', '#d4dcd2', '#e5d3cc'][i % 3], items: [[type, hex, 75, 20, 0.75, i % 2 ? 5 : -5]] }] })),
  ];
  if (!(await Banner.exists({}))) {
    for (const [i, { art, ...b }] of banners.entries()) await Banner.create({ ...b, displayOrder: i, image: await store(composition(...art), 'banners') });
    log(`Banners created: ${banners.length}`);
  }

  const inDays = (d) => new Date(Date.now() + d * 86400000);
  await upsert(Coupon, { code: 'WELCOME10' }, { code: 'WELCOME10', type: 'percentage', value: 10, minOrder: lkr(3000), maxDiscount: lkr(2000), perCustomerLimit: 1, expiresAt: inDays(365) });
  await upsert(Coupon, { code: 'SAVE1000' }, { code: 'SAVE1000', type: 'fixed', value: lkr(1000), minOrder: lkr(10000), usageLimit: 500, perCustomerLimit: 3, expiresAt: inDays(180) });

  const rules = [
    { method: 'standard', scope: 'default', area: '', fee: lkr(450), estimate: '3-5 working days' },
    { method: 'standard', scope: 'district', area: 'Colombo', fee: lkr(300), estimate: '1-2 working days' },
    { method: 'standard', scope: 'province', area: 'Western', fee: lkr(350), estimate: '2-3 working days' },
    { method: 'standard', scope: 'province', area: 'Northern', fee: lkr(550), estimate: '4-6 working days' },
    { method: 'express', scope: 'default', area: '', fee: lkr(950), estimate: '1-2 working days' },
    { method: 'express', scope: 'district', area: 'Colombo', fee: lkr(650), estimate: 'Next working day' },
    { method: 'pickup', scope: 'default', area: '', fee: 0, estimate: 'Ready in 1 working day' },
  ];
  for (const r of rules) await upsert(DeliveryRule, { method: r.method, scope: r.scope, area: r.area }, r);

  const settings = await ShopSettings.findOne({ key: 'main' });
  if (!settings?.description) {
    await ShopSettings.updateOne({ key: 'main' }, {
      $set: {
        shopName: 'ATELIER', tagline: 'Fashion & Lifestyle', description: 'Modern clothing for men, women and children, designed for life in Sri Lanka.',
        phone: '011 000 0000', whatsapp: '077 000 0000', email: 'hello@atelier.example', address: 'Sample address, Colombo (change this in Admin > Settings)',
        announcements: ['Free standard delivery on orders over Rs. 15,000', 'New season collection is here', 'Islandwide delivery'],
        benefits: [{ title: 'Islandwide delivery', text: 'To all 25 districts' }, { title: 'Cash on delivery', text: 'Pay when it arrives' }, { title: '14-day returns', text: 'On eligible delivered orders' }, { title: 'Real support', text: 'Call or message us' }],
        couriers: [{ name: 'Sample Courier', trackingUrl: '' }], freeDeliveryThreshold: lkr(15000),
        flashSale: { enabled: true, title: 'Flash sale', endsAt: inDays(14) },
        aboutUs: 'ATELIER makes considered clothing for everyday life. Replace this text with your own story in Admin > Settings.',
        shippingPolicy: 'We deliver to all districts of Sri Lanka. Delivery charges and estimates are shown at checkout before you place your order.\n\nThis is sample text: review it before trading.',
        returnPolicy: 'You may request a return within 14 days of delivery from your account. Items must be unworn with tags attached. Refunds are issued after the returned items are checked.\n\nThis is sample text: review it before trading.',
        privacyPolicy: 'We collect the details needed to process your orders: name, contact details, delivery address and order history. We do not sell personal data.\n\nThis is sample text, not legal advice: have it reviewed before trading.',
        terms: 'By ordering you agree to pay the total shown at checkout and to provide accurate delivery details. We may cancel orders we cannot fulfil and will refund any payment received.\n\nThis is sample text, not legal advice: have it reviewed before trading.',
        footerText: 'Thoughtfully designed clothing, delivered islandwide.',
      },
    }, { upsert: true });
    await ShopSettings.updateOne({ key: 'main', 'favicon.url': { $exists: false } }, { favicon: await saveImage({ buffer: await logoMark() }, 'brand') });
  }
}

if (process.argv[1]?.endsWith('seed.js')) {
  try {
    assertEnv();
    await connectDb();
    await seed();
    console.log('Seeding complete.');
  } catch (err) {
    console.error(`Seeding failed: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
