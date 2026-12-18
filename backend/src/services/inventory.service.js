/**
 * Stock changes are single-document conditional updates, so they are atomic on a standalone server.
 * `holds` / `restores` arrays make apply, release and restock idempotent: running one twice has no effect.
 * Every change bumps __v so an admin saving a stale product form is rejected instead of overwriting sales.
 */
import { Product, InventoryMovement, InventoryReservation } from '../models/index.js';
import { notifyAdmins } from './notify.service.js';
import { fail } from '../utils/core.js';

const at = (variantId) => ({ arrayFilters: [{ 'v._id': variantId }] });
const V = 'colours.$[].variants.$[v]';

export async function hold(r, session) {
  const res = await Product.updateOne(
    { _id: r.product, status: 'active', colours: { $elemMatch: { isActive: true, variants: { $elemMatch: { _id: r.variantId, isActive: true, stock: { $gte: r.quantity }, holds: { $ne: r._id } } } } } },
    { $inc: { [`${V}.stock`]: -r.quantity, [`${V}.reservedQuantity`]: r.quantity, totalStock: -r.quantity, __v: 1 }, $push: { [`${V}.holds`]: r._id } },
    { ...at(r.variantId), session, timestamps: false },
  );
  return res.modifiedCount === 1;
}

export async function release(r, session) {
  await Product.updateOne(
    { _id: r.product, 'colours.variants.holds': r._id },
    { $inc: { [`${V}.stock`]: r.quantity, [`${V}.reservedQuantity`]: -r.quantity, totalStock: r.quantity, __v: 1 }, $pull: { [`${V}.holds`]: r._id } },
    { ...at(r.variantId), session, timestamps: false },
  );
  await InventoryReservation.updateOne({ _id: r._id }, { status: 'released' }, { session });
}

export async function commit(r, order, session) {
  const res = await Product.updateOne(
    { _id: r.product, 'colours.variants.holds': r._id },
    { $inc: { [`${V}.reservedQuantity`]: -r.quantity, soldCount: r.quantity, __v: 1 }, $pull: { [`${V}.holds`]: r._id } },
    { ...at(r.variantId), session, timestamps: false },
  );
  await InventoryReservation.updateOne({ _id: r._id }, { status: 'committed' }, { session });
  if (res.modifiedCount) await recordMovement(r.product, r.variantId, -r.quantity, { type: 'sale', reason: `Order ${order.orderNumber}`, order: order._id }, session);
}

export async function restock(r, order, reason, session) {
  const res = await Product.updateOne(
    { _id: r.product, colours: { $elemMatch: { variants: { $elemMatch: { _id: r.variantId, restores: { $ne: r._id } } } } } },
    { $inc: { [`${V}.stock`]: r.quantity, totalStock: r.quantity, soldCount: -r.quantity, __v: 1 }, $push: { [`${V}.restores`]: { $each: [r._id], $slice: -500 } } },
    { ...at(r.variantId), session, timestamps: false },
  );
  await InventoryReservation.updateOne({ _id: r._id }, { status: 'restored' }, { session });
  if (res.modifiedCount) await recordMovement(r.product, r.variantId, r.quantity, { type: 'restock', reason, order: order._id }, session);
}

export async function recordMovement(productId, variantId, change, meta, session) {
  const product = await Product.findById(productId).session(session || null);
  const colour = product?.colours.find((c) => c.variants.id(variantId));
  const v = colour?.variants.id(variantId);
  if (!v) return;
  await InventoryMovement.create([{
    product: productId, productName: product.name, variantId, sku: v.sku, colourName: colour.name, size: v.sizeLabel,
    previous: v.stock - change, change, next: v.stock, ...meta,
  }], { session });
  if (change < 0 && v.stock <= v.lowStockThreshold && v.stock - change > v.lowStockThreshold) {
    await notifyAdmins({ type: 'low-stock', title: v.stock ? 'Low stock' : 'Out of stock', message: `${product.name} (${colour.name} / ${v.sizeLabel}) has ${v.stock} left`, link: '/admin/inventory?filter=low' });
  }
}

/** Admin stock in / out / set, never below zero. */
export async function adjustStock({ productId, variantId, type, quantity, reason, adminId }) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const product = await Product.findById(productId);
    const v = product?.colours.flatMap((c) => c.variants).find((x) => String(x._id) === String(variantId));
    if (!v) fail(404, 'Variant not found');
    const next = type === 'in' ? v.stock + quantity : type === 'out' ? v.stock - quantity : quantity;
    if (next < 0) fail(422, `Only ${v.stock} in stock`);
    const change = next - v.stock;
    const res = await Product.updateOne(
      { _id: productId, colours: { $elemMatch: { variants: { $elemMatch: { _id: variantId, stock: v.stock } } } } },
      { $inc: { [`${V}.stock`]: change, totalStock: change, __v: 1 } }, at(variantId),
    );
    if (res.modifiedCount || change === 0) {
      if (change) await recordMovement(productId, variantId, change, { type: { in: 'stock-in', out: 'stock-out', set: 'adjustment' }[type], reason, admin: adminId });
      return next;
    }
  }
  return fail(409, 'Stock is changing quickly. Please try again.');
}
