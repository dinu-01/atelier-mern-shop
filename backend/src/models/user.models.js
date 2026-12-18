import { Schema, model, ref, str, image, status } from './helpers.js';

const user = new Schema({
  firstName: str({ required: true, maxlength: 60 }),
  lastName: str({ required: true, maxlength: 60 }),
  email: str({ required: true, unique: true, lowercase: true }),
  phone: str(),
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['customer', 'admin'], default: 'customer', index: true },
  status: status(['active', 'inactive', 'blocked']),
  avatar: image,
  recentlyViewed: [ref('Product')],
  passwordChangedAt: Date,
  termsAcceptedAt: Date,
}, { timestamps: true });
export const User = model('User', user);

export const addressFields = {
  firstName: str({ required: true }), lastName: str({ required: true }), phone: str({ required: true }), altPhone: str(),
  houseNo: str({ required: true }), street: str({ required: true }), building: str(), city: str({ required: true }),
  district: str({ required: true }), province: str({ required: true }), postalCode: str(), instructions: str({ maxlength: 500 }),
};
export const Address = model('Address', new Schema({ user: ref('User', { required: true, index: true }), label: str({ default: 'Home' }), ...addressFields, isDefault: { type: Boolean, default: false } }, { timestamps: true }));

const session = new Schema({
  user: ref('User', { required: true, index: true }),
  tokenHash: { type: String, required: true },
  prevHash: String,
  rotatedAt: Date,
  remember: Boolean,
  userAgent: String,
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });
export const RefreshSession = model('RefreshSession', session);

export const PasswordResetToken = model('PasswordResetToken', new Schema({
  user: ref('User', { required: true, index: true }),
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, expires: 0 },
  usedAt: Date,
}, { timestamps: true }));
