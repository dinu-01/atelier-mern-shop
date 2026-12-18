import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { Product, Category, Subcategory, Brand, Banner, ShopSettings, Order, Review, User } from '../models/index.js';
import { ApiError, randomToken } from '../utils/core.js';

sharp.cache(false);
const ALLOWED = new Set(['jpeg', 'png', 'webp']);
export const FOLDERS = ['products', 'categories', 'banners', 'brand', 'reviews', 'avatars'];

if (env.uploadProvider === 'cloudinary') {
  cloudinary.config({ cloud_name: env.cloudinary.cloudName, api_key: env.cloudinary.apiKey, api_secret: env.cloudinary.apiSecret, secure: true });
}

/** Decodes the file to prove it really is an image, then re-encodes it (dropping metadata and any payload). */
export async function processImage(buffer, maxWidth = 1600) {
  try {
    const img = sharp(buffer, { limitInputPixels: 40_000_000, failOn: 'error' });
    const meta = await img.metadata();
    if (!ALLOWED.has(meta.format)) throw new Error('format');
    return await img.rotate().resize({ width: maxWidth, height: maxWidth * 1.5, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new ApiError(422, 'Only valid JPG, PNG or WebP images are accepted');
  }
}

export async function saveImage(file, folder) {
  if (!FOLDERS.includes(folder)) throw new ApiError(400, 'Unknown upload folder');
  if (!file?.buffer?.length) throw new ApiError(422, 'No image received');
  const data = await processImage(file.buffer);
  const name = `${Date.now().toString(36)}-${crypto.randomUUID()}`;
  if (env.uploadProvider === 'cloudinary') {
    const res = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream({ folder: `atelier/${folder}`, public_id: name }, (err, r) => (err ? reject(err) : resolve(r))).end(data);
    });
    return { url: res.secure_url, storageKey: `cloudinary:${res.public_id}` };
  }
  const key = `${folder}/${name}.webp`;
  await fs.mkdir(path.join(env.uploadDir, folder), { recursive: true });
  await fs.writeFile(path.join(env.uploadDir, key), data, { flag: 'wx' });
  return { url: `/uploads/${key}`, storageKey: key };
}

async function isReferenced(key) {
  const checks = [
    Product.exists({ 'colours.images.storageKey': key }),
    Category.exists({ 'image.storageKey': key }),
    Subcategory.exists({ 'image.storageKey': key }),
    Brand.exists({ 'image.storageKey': key }),
    Banner.exists({ 'image.storageKey': key }),
    ShopSettings.exists({ $or: [{ 'logo.storageKey': key }, { 'favicon.storageKey': key }] }),
    Order.exists({ 'items.imageKey': key }), // order history keeps its pictures
    Review.exists({ 'images.storageKey': key }),
    User.exists({ 'avatar.storageKey': key }),
  ];
  return (await Promise.all(checks)).some(Boolean);
}

/** Deletes a stored file only when nothing references it. Call AFTER the database has been updated. */
export async function removeIfUnused(...keys) {
  for (const key of new Set(keys.flat().filter(Boolean))) {
    try {
      if (await isReferenced(key)) continue;
      if (key.startsWith('cloudinary:')) { await cloudinary.uploader.destroy(key.slice(11)); continue; }
      const full = path.resolve(env.uploadDir, key);
      if (!full.startsWith(env.uploadDir + path.sep)) continue;
      await fs.unlink(full);
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn('Could not remove file', key, err.message);
    }
  }
}

/** Payment receipts are private: stored outside the public folder, served only through authorised routes. */
export async function saveReceipt(file) {
  if (!file?.buffer?.length) throw new ApiError(422, 'Attach a receipt file');
  let data; let ext; let mime;
  if (file.buffer.subarray(0, 5).toString() === '%PDF-') { data = file.buffer; ext = 'pdf'; mime = 'application/pdf'; }
  else { data = await processImage(file.buffer, 2000); ext = 'webp'; mime = 'image/webp'; }
  const name = `${randomToken(16)}.${ext}`;
  await fs.mkdir(env.privateDir, { recursive: true });
  await fs.writeFile(path.join(env.privateDir, name), data, { flag: 'wx' });
  return { file: name, mime, uploadedAt: new Date() };
}
export const receiptPath = (file) => path.join(env.privateDir, path.basename(file));
