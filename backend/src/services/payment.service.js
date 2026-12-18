/** PayHere checkout. https://support.payhere.lk/api-&-mobile-sdk/checkout-api */
import crypto from 'node:crypto';
import { env, frontendUrl } from '../config/env.js';

const md5 = (s) => crypto.createHash('md5').update(s).digest('hex').toUpperCase();
const amount = (cents) => (cents / 100).toFixed(2);

export function checkoutForm(order) {
  const { merchantId, secret, sandbox } = env.payhere;
  const value = amount(order.grandTotal);
  return {
    action: sandbox ? 'https://sandbox.payhere.lk/pay/checkout' : 'https://www.payhere.lk/pay/checkout',
    fields: {
      merchant_id: merchantId, order_id: order.orderNumber, items: `Order ${order.orderNumber}`, currency: 'LKR', amount: value,
      hash: md5(merchantId + order.orderNumber + value + 'LKR' + md5(secret)),
      return_url: `${frontendUrl}/account/orders/${order._id}`, cancel_url: `${frontendUrl}/account/orders/${order._id}`,
      notify_url: `${env.publicApiUrl}/api/payments/payhere/notify`,
      first_name: order.customer.firstName, last_name: order.customer.lastName, email: order.customer.email, phone: order.customer.phone,
      address: `${order.address.houseNo} ${order.address.street}`, city: order.address.city, country: 'Sri Lanka',
    },
  };
}

export function verifyNotification(b) {
  const { merchantId, secret } = env.payhere;
  if (!merchantId || !secret || b.merchant_id !== merchantId || typeof b.md5sig !== 'string') return false;
  const expected = md5(`${b.merchant_id}${b.order_id}${b.payhere_amount}${b.payhere_currency}${b.status_code}${md5(secret)}`);
  return expected.length === b.md5sig.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(b.md5sig.toUpperCase()));
}
