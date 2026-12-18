import { Schema, model, ref, str, image, status, money, ObjectId } from './helpers.js';

const STATES = ['active', 'inactive', 'archived'];
export const Category = model('Category', new Schema({
  name: str({ required: true, unique: true }), slug: str({ required: true, unique: true }),
  description: str(), image, displayOrder: { type: Number, default: 0 }, status: status(STATES),
}, { timestamps: true }));

const sub = new Schema({
  category: ref('Category', { required: true }), name: str({ required: true }), slug: str({ required: true }),
  description: str(), image, displayOrder: { type: Number, default: 0 }, status: status(STATES),
}, { timestamps: true });
sub.index({ category: 1, slug: 1 }, { unique: true });
export const Subcategory = model('Subcategory', sub);

export const Brand = model('Brand', new Schema({
  name: str({ required: true, unique: true }), slug: str({ required: true, unique: true }),
  description: str(), image, status: status(STATES),
}, { timestamps: true }));

export const Colour = model('Colour', new Schema({
  name: str({ required: true, unique: true }),
  hex: str({ required: true, match: [/^#[0-9a-fA-F]{6}$/, 'HEX must look like #1A2B3C'], uppercase: true }),
  status: status(STATES),
}, { timestamps: true }));

export const Size = model('Size', new Schema({
  label: str({ required: true, unique: true }),
  group: { type: String, enum: ['alpha', 'numeric', 'kids', 'waist', 'custom'], default: 'alpha' },
  description: str(),
  chest: str(), waist: str(), hip: str(), length: str(),
  displayOrder: { type: Number, default: 0 }, status: status(STATES),
}, { timestamps: true }));

const imageSchema = new Schema({
  url: { type: String, required: true }, storageKey: String, alt: str({ default: '' }),
  type: { type: String, enum: ['front', 'back', 'detail'], default: 'detail' },
  order: { type: Number, default: 0 }, isPrimary: { type: Boolean, default: false }, isHover: { type: Boolean, default: false },
});

const variant = new Schema({
  sku: str({ required: true, uppercase: true }),
  size: ref('Size'), sizeLabel: str({ required: true }),
  stock: { type: Number, required: true, min: 0, default: 0 }, // available to sell
  reservedQuantity: { type: Number, default: 0, min: 0 }, // held by in-flight checkouts
  lowStockThreshold: { type: Number, default: 3, min: 0 },
  priceOverride: money(),
  isActive: { type: Boolean, default: true },
  holds: { type: [ObjectId], default: [] }, // idempotency markers for reservations
  restores: { type: [ObjectId], default: [] }, // idempotency markers for restocking
});

const colourGroup = new Schema({
  colour: ref('Colour'), name: str({ required: true }),
  hex: str({ required: true, match: /^#[0-9a-fA-F]{6}$/, uppercase: true }),
  isActive: { type: Boolean, default: true },
  images: [imageSchema],
  variants: [variant],
});

const product = new Schema({
  name: str({ required: true, maxlength: 150 }), slug: str({ required: true, unique: true }),
  code: str({ required: true, unique: true, uppercase: true }),
  brand: ref('Brand'), category: ref('Category', { required: true }), subcategory: ref('Subcategory'),
  shortDescription: str({ maxlength: 300 }), description: str({ maxlength: 8000 }),
  material: str(), fabricType: str(), careInstructions: str(),
  gender: { type: String, enum: ['men', 'women', 'kids', 'unisex'], default: 'unisex' }, ageGroup: str(),
  specifications: [{ _id: false, label: str(), value: str() }],
  tags: [str({ lowercase: true })],
  costPrice: money({ default: 0 }), regularPrice: money({ required: true }), sellingPrice: money({ required: true }), discountPrice: money(),
  effectivePrice: money(), discountPercent: { type: Number, default: 0 },
  colours: [colourGroup],
  status: status(['draft', 'active', 'inactive', 'archived']),
  isFeatured: { type: Boolean, default: false }, isNewArrival: { type: Boolean, default: false },
  isSale: { type: Boolean, default: false }, isFlashSale: { type: Boolean, default: false },
  ratingAverage: { type: Number, default: 0 }, ratingCount: { type: Number, default: 0 },
  soldCount: { type: Number, default: 0 }, viewCount: { type: Number, default: 0 },
  totalStock: { type: Number, default: 0 },
}, { timestamps: true, optimisticConcurrency: true });

product.index({ 'colours.variants.sku': 1 }, { unique: true, partialFilterExpression: { 'colours.variants.sku': { $type: 'string' } } });
product.index({ status: 1, category: 1, subcategory: 1, createdAt: -1 });
product.index({ status: 1, effectivePrice: 1 });
product.index({ status: 1, soldCount: -1 });
product.index({ 'colours.name': 1, 'colours.variants.sizeLabel': 1 });

product.methods.recalculate = function recalculate() {
  const effective = this.discountPrice != null && this.discountPrice > 0 ? this.discountPrice : this.sellingPrice;
  this.effectivePrice = effective;
  this.discountPercent = this.regularPrice > effective ? Math.round(((this.regularPrice - effective) / this.regularPrice) * 100) : 0;
  this.isSale = this.discountPercent > 0;
  this.totalStock = this.colours.filter((c) => c.isActive).flatMap((c) => c.variants).filter((v) => v.isActive).reduce((n, v) => n + v.stock, 0);
};
product.pre('validate', function preValidate() {
  // A blank selling price means the product sells at its regular price.
  if (!this.sellingPrice) this.sellingPrice = this.regularPrice;
  if (this.sellingPrice > this.regularPrice) this.invalidate('sellingPrice', 'Selling price cannot exceed the regular price');
  if (this.discountPrice != null && this.discountPrice >= this.sellingPrice) this.invalidate('discountPrice', 'Discount price must be lower than the selling price');
  const skus = this.colours.flatMap((c) => c.variants.map((v) => v.sku));
  const dup = skus.find((s, i) => skus.indexOf(s) !== i);
  if (dup) this.invalidate('colours', `SKU ${dup} is used more than once`);
  this.recalculate();
});
export const Product = model('Product', product);
