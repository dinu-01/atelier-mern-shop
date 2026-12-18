/**
 * Definitions used by the dashboard and reports (Asia/Colombo days):
 *  - Sales:   value of placed orders that are not Cancelled, Returned or Refunded.
 *  - Revenue: the part of Sales whose payment status is Paid. Includes delivery fees.
 *  - Profit:  (line totals - cost) - coupon discount, over Revenue orders where every line has a cost price.
 */
import { Order, User, Product, Payment, ReturnRequest, AuditLog } from '../models/index.js';
import { fail } from '../utils/core.js';
import { SPEND_MATCH, dateRange, inventoryRows } from '../controllers/adminOrder.controller.js';

const TZ = 'Asia/Colombo';
export const SALES_MATCH = { checkoutState: 'placed', status: { $nin: ['Cancelled', 'Returned', 'Refunded'] } };
const bucket = (field, unit) => ({ $dateToString: { format: { daily: '%Y-%m-%d', weekly: '%G-W%V', monthly: '%Y-%m', yearly: '%Y' }[unit] || '%Y-%m-%d', date: field, timezone: TZ } });
const col = (key, label, money) => ({ key, label, money });
const withRange = (match, q) => (dateRange(q) ? { ...match, placedAt: dateRange(q) } : match);
const paidSum = { $sum: { $cond: [{ $eq: ['$paymentStatus', 'Paid'] }, '$grandTotal', 0] } };

export const timeSeries = (match, unit) => Order.aggregate([
  { $match: match },
  { $group: { _id: bucket('$placedAt', unit), orders: { $sum: 1 }, sales: { $sum: '$grandTotal' }, revenue: paidSum, discounts: { $sum: '$couponDiscount' }, delivery: { $sum: '$deliveryFee' } } },
  { $sort: { _id: 1 } }, { $project: { _id: 0, period: '$_id', orders: 1, sales: 1, revenue: 1, discounts: 1, delivery: 1 } },
]);

export const byProduct = (match, limit = 500) => Order.aggregate([
  { $match: match }, { $unwind: '$items' },
  { $group: { _id: '$items.product', name: { $last: '$items.name' }, units: { $sum: '$items.quantity' }, sales: { $sum: '$items.lineTotal' } } },
  { $sort: { units: -1, sales: -1 } }, { $limit: limit },
]);
export const byCategory = (match, category) => Order.aggregate([
  { $match: match }, { $unwind: '$items' }, ...(category ? [{ $match: { 'items.categoryName': category } }] : []),
  { $group: { _id: '$items.categoryName', units: { $sum: '$items.quantity' }, sales: { $sum: '$items.lineTotal' } } },
  { $sort: { sales: -1 } }, { $project: { _id: 0, name: '$_id', units: 1, sales: 1 } },
]);

export async function buildReport(type, q) {
  const sales = withRange(SALES_MATCH, q);
  const category = q.category ? String(q.category) : '';
  switch (type) {
    case 'sales': {
      const rows = await timeSeries(sales, q.group || 'daily');
      return { chart: { x: 'period', y: 'sales' }, columns: [col('period', 'Period'), col('orders', 'Orders'), col('sales', 'Sales', true), col('revenue', 'Revenue (paid)', true), col('discounts', 'Coupon discounts', true), col('delivery', 'Delivery fees', true)], rows };
    }
    case 'products': {
      const rows = await Order.aggregate([{ $match: sales }, { $unwind: '$items' }, ...(category ? [{ $match: { 'items.categoryName': category } }] : []),
        { $group: { _id: '$items.sku', name: { $last: '$items.name' }, colour: { $last: '$items.colourName' }, size: { $last: '$items.size' }, units: { $sum: '$items.quantity' }, sales: { $sum: '$items.lineTotal' } } },
        { $sort: { units: -1 } }, { $project: { _id: 0, sku: '$_id', name: 1, colour: 1, size: 1, units: 1, sales: 1 } }]);
      return { chart: { x: 'sku', y: 'units' }, columns: [col('name', 'Product'), col('sku', 'SKU'), col('colour', 'Colour'), col('size', 'Size'), col('units', 'Units'), col('sales', 'Sales', true)], rows };
    }
    case 'categories':
      return { chart: { x: 'name', y: 'sales' }, columns: [col('name', 'Category'), col('units', 'Units'), col('sales', 'Sales', true)], rows: await byCategory(sales, category) };
    case 'customers': {
      const rows = await Order.aggregate([{ $match: withRange({ checkoutState: 'placed' }, q) },
        { $group: { _id: '$user', orders: { $sum: 1 }, spent: { $sum: { $cond: [{ $and: [{ $eq: ['$paymentStatus', 'Paid'] }, { $not: [{ $in: ['$status', ['Cancelled', 'Returned', 'Refunded']] }] }] }, '$grandTotal', 0] } } } },
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u' } }, { $unwind: '$u' }, { $sort: { spent: -1 } },
        { $project: { _id: 0, name: { $concat: ['$u.firstName', ' ', '$u.lastName'] }, email: '$u.email', orders: 1, spent: 1 } }]);
      return { columns: [col('name', 'Customer'), col('email', 'Email'), col('orders', 'Orders'), col('spent', 'Paid spend', true)], rows };
    }
    case 'inventory':
    case 'low-stock': {
      const rows = await Product.aggregate([...(await inventoryRows({})), ...(type === 'low-stock' ? [{ $match: { $expr: { $lte: ['$available', '$threshold'] } } }] : []), { $sort: { available: 1, name: 1 } }]);
      return { columns: [col('name', 'Product'), col('sku', 'SKU'), col('colour', 'Colour'), col('size', 'Size'), col('available', 'Available'), col('reserved', 'Reserved'), col('threshold', 'Low-stock level'), col('price', 'Price', true)], rows };
    }
    case 'orders': {
      const rows = (await Order.find(withRange({ checkoutState: 'placed' }, q)).sort({ placedAt: -1 }).limit(5000).lean())
        .map((o) => ({ orderNumber: o.orderNumber, date: o.placedAt.toISOString().slice(0, 10), customer: `${o.customer.firstName} ${o.customer.lastName}`, status: o.status, payment: o.paymentStatus, total: o.grandTotal }));
      return { columns: [col('orderNumber', 'Order'), col('date', 'Date'), col('customer', 'Customer'), col('status', 'Status'), col('payment', 'Payment'), col('total', 'Total', true)], rows };
    }
    case 'payments': {
      const range = dateRange(q);
      const rows = await Payment.aggregate([...(range ? [{ $match: { createdAt: range } }] : []), { $group: { _id: { method: '$method', status: '$status' }, count: { $sum: 1 }, amount: { $sum: '$amount' } } },
        { $project: { _id: 0, method: '$_id.method', status: '$_id.status', count: 1, amount: 1 } }, { $sort: { method: 1, status: 1 } }]);
      return { columns: [col('method', 'Method'), col('status', 'Status'), col('count', 'Payments'), col('amount', 'Amount', true)], rows };
    }
    case 'returns': {
      const range = dateRange(q);
      const rows = (await ReturnRequest.find(range ? { createdAt: range } : {}).populate('order', 'orderNumber grandTotal').sort({ createdAt: -1 }).lean())
        .map((r) => ({ orderNumber: r.order?.orderNumber, date: r.createdAt.toISOString().slice(0, 10), reason: r.reason, status: r.status, total: r.order?.grandTotal }));
      return { columns: [col('orderNumber', 'Order'), col('date', 'Requested'), col('reason', 'Reason'), col('status', 'Status'), col('total', 'Order value', true)], rows };
    }
    case 'profit': {
      const orders = await Order.find(withRange(SPEND_MATCH, q)).lean();
      const complete = orders.filter((o) => o.items.every((i) => i.costPrice > 0));
      const map = new Map();
      for (const o of complete) {
        const key = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }).format(o.placedAt).slice(0, 7);
        const row = map.get(key) || { period: key, orders: 0, sales: 0, cost: 0, discounts: 0, profit: 0 };
        const goods = o.items.reduce((n, i) => n + i.lineTotal, 0); const cost = o.items.reduce((n, i) => n + i.costPrice * i.quantity, 0);
        row.orders += 1; row.sales += goods; row.cost += cost; row.discounts += o.couponDiscount; row.profit += goods - cost - o.couponDiscount;
        map.set(key, row);
      }
      return {
        chart: { x: 'period', y: 'profit' }, rows: [...map.values()].sort((a, b) => a.period.localeCompare(b.period)),
        note: orders.length > complete.length ? `${orders.length - complete.length} paid order(s) are excluded because a cost price is missing.` : 'Delivery fees and courier costs are excluded.',
        columns: [col('period', 'Month'), col('orders', 'Orders'), col('sales', 'Goods sold', true), col('cost', 'Cost', true), col('discounts', 'Coupons', true), col('profit', 'Gross profit', true)],
      };
    }
    default: return fail(404, 'Unknown report');
  }
}

export async function dashboard() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const today = new Date(`${parts}T00:00:00+05:30`);
  const month = new Date(`${parts.slice(0, 7)}-01T00:00:00+05:30`);
  const back = (days) => new Date(today.getTime() - days * 86400000);
  const sum = async (match) => (await Order.aggregate([{ $match: match }, { $group: { _id: null, v: { $sum: '$grandTotal' } } }]))[0]?.v || 0;
  const placed = { checkoutState: 'placed' };
  const lowExpr = { $expr: { $and: [{ $gt: ['$available', 0] }, { $lte: ['$available', '$threshold'] }] } };
  const [totalProducts, activeProducts, totalCustomers, totalOrders, pending, delivered, cancelled, revenue, todaySales, monthSales, stock, daily, monthly, categories, statuses, top, growth, recentOrders, recentCustomers, lowStock, activity] = await Promise.all([
    Product.countDocuments({ status: { $ne: 'archived' } }), Product.countDocuments({ status: 'active' }), User.countDocuments({ role: 'customer' }),
    Order.countDocuments(placed), Order.countDocuments({ ...placed, status: 'Pending' }), Order.countDocuments({ ...placed, status: 'Delivered' }), Order.countDocuments({ ...placed, status: 'Cancelled' }),
    sum(SPEND_MATCH), sum({ ...SALES_MATCH, placedAt: { $gte: today } }), sum({ ...SALES_MATCH, placedAt: { $gte: month } }),
    Product.aggregate([...(await inventoryRows({})), { $group: { _id: null, out: { $sum: { $cond: [{ $eq: ['$available', 0] }, 1, 0] } }, low: { $sum: { $cond: [{ $and: [{ $gt: ['$available', 0] }, { $lte: ['$available', '$threshold'] }] }, 1, 0] } } } }]),
    timeSeries({ ...SALES_MATCH, placedAt: { $gte: back(29) } }, 'daily'),
    timeSeries({ ...SALES_MATCH, placedAt: { $gte: back(365) } }, 'monthly'),
    byCategory(SALES_MATCH),
    Order.aggregate([{ $match: placed }, { $group: { _id: '$status', value: { $sum: 1 } } }, { $project: { _id: 0, name: '$_id', value: 1 } }]),
    byProduct(SALES_MATCH, 5),
    User.aggregate([{ $match: { role: 'customer', createdAt: { $gte: back(365) } } }, { $group: { _id: bucket('$createdAt', 'monthly'), count: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $project: { _id: 0, period: '$_id', count: 1 } }]),
    Order.find(placed).sort({ placedAt: -1 }).limit(6).select('orderNumber customer grandTotal status placedAt'),
    User.find({ role: 'customer' }).sort({ createdAt: -1 }).limit(5).select('firstName lastName email createdAt'),
    Product.aggregate([...(await inventoryRows({})), { $match: lowExpr }, { $sort: { available: 1 } }, { $limit: 8 }]),
    AuditLog.find().sort({ createdAt: -1 }).limit(8),
  ]);
  return {
    cards: { totalProducts, activeProducts, totalCustomers, totalOrders, pending, delivered, cancelled, revenue, todaySales, monthSales, lowStock: stock[0]?.low || 0, outOfStock: stock[0]?.out || 0 },
    daily, monthly, categories, statuses, top, growth, recentOrders, recentCustomers, lowStock, activity,
  };
}
