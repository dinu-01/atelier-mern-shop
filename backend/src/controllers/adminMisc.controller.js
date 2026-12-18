import { ShopSettings } from '../models/index.js';
import { ok, fail, pick, sendCsv } from '../utils/core.js';
import { saveImage, removeIfUnused } from '../services/storage.service.js';
import { getSettings } from '../services/pricing.service.js';
import { dashboard, buildReport } from '../services/report.service.js';
import { publicSettings } from './catalog.controller.js';
import { payhereConfigured, smtpConfigured, env } from '../config/env.js';

export const getDashboard = async (_req, res) => ok(res, await dashboard());

export async function report(req, res) {
  const data = await buildReport(req.params.type, req.query);
  if (req.query.format === 'csv') return sendCsv(res, `${req.params.type}-report`, data.columns, data.rows);
  return ok(res, data);
}

const FIELDS = ['shopName', 'tagline', 'description', 'phone', 'whatsapp', 'email', 'address', 'facebookUrl', 'instagramUrl', 'tiktokUrl', 'currencyCode', 'currencySymbol',
  'announcements', 'benefits', 'couriers', 'bank', 'enableCod', 'enableBankTransfer', 'enablePayhere', 'freeDeliveryThreshold', 'returnWindowDays', 'flashSale',
  'aboutUs', 'returnPolicy', 'privacyPolicy', 'terms', 'shippingPolicy', 'footerText'];
const status = () => ({ integrations: { email: smtpConfigured(), payhere: payhereConfigured(), storage: env.uploadProvider, transactions: env.transactions } });
const adminSettings = (s) => ({ ...publicSettings(s), bank: s.bank, ...status() });

export const readSettings = async (_req, res) => ok(res, adminSettings(await getSettings()));
export async function writeSettings(req, res) {
  const settings = await getSettings();
  const data = pick(req.body, FIELDS);
  for (const k of ['facebookUrl', 'instagramUrl', 'tiktokUrl']) if (data[k] && !/^https?:\/\//i.test(data[k])) fail(422, 'Social links must start with https://');
  for (const c of data.couriers || []) if (c.trackingUrl && !/^https?:\/\//i.test(c.trackingUrl)) fail(422, 'Courier tracking links must start with https://');
  if (data.flashSale?.endsAt === '') data.flashSale.endsAt = null;
  settings.set(data);
  await settings.save();
  ok(res, adminSettings(settings), 'Settings saved');
}
export async function settingsImage(req, res) {
  const field = req.params.field;
  if (!['logo', 'favicon'].includes(field)) fail(404, 'Unknown image');
  const settings = await getSettings();
  const old = settings[field]?.storageKey;
  const saved = req.method === 'DELETE' ? { url: null, storageKey: null } : await saveImage(req.file, 'brand');
  await ShopSettings.updateOne({ _id: settings._id }, { [field]: saved });
  await removeIfUnused(old);
  ok(res, adminSettings(await getSettings()), req.method === 'DELETE' ? 'Removed' : 'Uploaded');
}
export async function uploadAsset(req, res) {
  ok(res, await saveImage(req.file, String(req.body.folder || req.query.folder || '')), 'Uploaded', 201);
}
