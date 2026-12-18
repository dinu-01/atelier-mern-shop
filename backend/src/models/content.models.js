import { Schema, model, ref, str, image, status, money, ObjectId } from './helpers.js';

export const Banner = model('Banner', new Schema({
  placement: { type: String, enum: ['hero', 'collection', 'seasonal', 'promo', 'gallery'], default: 'hero', index: true },
  title: str({ required: true }), subtitle: str(), description: str(),
  buttonText: str(), link: str(), secondaryText: str(), secondaryLink: str(),
  image, tag: str({ lowercase: true }), displayOrder: { type: Number, default: 0 },
  status: status(['active', 'inactive']),
}, { timestamps: true }));

export const Notification = model('Notification', new Schema({
  user: ref('User', { index: true }), audience: { type: String, enum: ['customer', 'admin'], default: 'customer', index: true },
  type: String, title: String, message: String, link: String, readAt: Date,
}, { timestamps: true }));

const settings = new Schema({
  key: { type: String, default: 'main', unique: true },
  shopName: str({ default: 'ATELIER' }), tagline: str({ default: 'Fashion & Lifestyle' }), description: str(),
  logo: image, favicon: image,
  phone: str(), whatsapp: str(), email: str(), address: str(),
  facebookUrl: str(), instagramUrl: str(), tiktokUrl: str(),
  currencyCode: str({ default: 'LKR' }), currencySymbol: str({ default: 'Rs.' }),
  announcements: [String],
  benefits: [{ _id: false, title: String, text: String }],
  couriers: [{ _id: false, name: String, trackingUrl: String }],
  bank: { bankName: String, accountName: String, accountNumber: String, branch: String, instructions: String },
  enableCod: { type: Boolean, default: true }, enableBankTransfer: { type: Boolean, default: true }, enablePayhere: { type: Boolean, default: false },
  freeDeliveryThreshold: money({ default: 0 }),
  returnWindowDays: { type: Number, default: 14, min: 0 },
  flashSale: { enabled: Boolean, title: String, endsAt: Date },
  aboutUs: String, returnPolicy: String, privacyPolicy: String, terms: String, shippingPolicy: String, footerText: String,
}, { timestamps: true });
export const ShopSettings = model('ShopSettings', settings);

export const NewsletterSubscriber = model('NewsletterSubscriber', new Schema({
  email: str({ required: true, unique: true, lowercase: true }), status: status(['subscribed', 'unsubscribed']),
}, { timestamps: true }));

export const AuditLog = model('AuditLog', new Schema({
  admin: ref('User'), adminName: String, action: String, entity: String, entityId: String, ip: String,
}, { timestamps: true }).index({ createdAt: -1 }));
