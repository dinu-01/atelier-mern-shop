import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { env, smtpConfigured, frontendUrl } from '../config/env.js';
import { Notification, User } from '../models/index.js';

let transport;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Returns how the message was handled: 'sent' (SMTP), 'dev-file' (development only, written to .dev-mail/)
 * or 'not-configured'. It never claims to have sent mail that was not sent.
 */
export async function sendMail({ to, subject, message, link }) {
  const url = link ? (link.startsWith('http') ? link : `${frontendUrl}${link}`) : '';
  const html = `<div style="font-family:Arial,sans-serif;color:#171717"><h2>${esc(subject)}</h2><p>${esc(message)}</p>${url ? `<p><a href="${esc(url)}">${esc(url)}</a></p>` : ''}</div>`;
  if (smtpConfigured()) {
    transport ||= nodemailer.createTransport({ host: env.smtp.host, port: env.smtp.port, secure: env.smtp.port === 465, auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined });
    await transport.sendMail({ from: env.smtp.from, to, subject, html, text: `${message}\n${url}` });
    return 'sent';
  }
  if (!env.isProd) {
    await fs.mkdir(env.devMailDir, { recursive: true });
    const file = path.join(env.devMailDir, `${Date.now()}-${String(to).replace(/[^a-z0-9]+/gi, '_')}.html`);
    await fs.writeFile(file, `<!doctype html><meta charset="utf-8"><p><b>To:</b> ${esc(to)}</p>${html}`);
    if (!env.isTest) console.log(`[dev mail] not sent (no SMTP). Saved to ${file}`);
    return 'dev-file';
  }
  return 'not-configured';
}

/** In-app notification, plus an email when SMTP is configured. Failures never break the calling action. */
export async function notifyUser(userId, { type, title, message, link }, { email = true } = {}) {
  try {
    await Notification.create({ user: userId, audience: 'customer', type, title, message, link });
    if (email) {
      const user = await User.findById(userId).select('email');
      if (user) await sendMail({ to: user.email, subject: title, message, link });
    }
  } catch (err) { console.warn('Notification failed:', err.message); }
}
export async function notifyAdmins({ type, title, message, link }) {
  try { await Notification.create({ audience: 'admin', type, title, message, link }); }
  catch (err) { console.warn('Admin notification failed:', err.message); }
}
