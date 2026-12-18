import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env'), quiet: true });

const e = process.env;
const bool = (v, d = false) => (v === undefined || v === '' ? d : ['true', '1', 'yes'].includes(String(v).toLowerCase()));
const dir = (v, d) => path.resolve(BACKEND_ROOT, v || d);

export const env = {
  port: Number(e.PORT) || 5000,
  nodeEnv: e.NODE_ENV || 'development',
  isProd: e.NODE_ENV === 'production',
  isTest: e.NODE_ENV === 'test',
  mongoUri: e.MONGODB_URI || 'mongodb://127.0.0.1:27017/atelier_shop',
  transactions: bool(e.MONGODB_TRANSACTIONS),
  jwtSecret: e.JWT_SECRET || '',
  jwtRefreshSecret: e.JWT_REFRESH_SECRET || '',
  accessTtl: e.JWT_EXPIRES_IN || '15m',
  refreshTtl: e.JWT_REFRESH_EXPIRES_IN || '7d',
  clientUrls: (e.CLIENT_URL || 'http://localhost:5173').split(',').map((s) => s.trim().replace(/\/$/, '')),
  publicApiUrl: (e.PUBLIC_API_URL || '').replace(/\/$/, ''),
  uploadProvider: e.UPLOAD_PROVIDER || 'local',
  uploadDir: dir(e.UPLOAD_DIR, 'uploads'),
  privateDir: dir(e.PRIVATE_UPLOAD_DIR, 'uploads-private'),
  devMailDir: dir(e.DEV_MAIL_DIR, '.dev-mail'),
  maxFileMb: Number(e.MAX_FILE_SIZE_MB) || 5,
  adminEmail: (e.ADMIN_EMAIL || 'admin@atelier.lk').toLowerCase(),
  adminPassword: e.ADMIN_PASSWORD || '',
  smtp: { host: e.SMTP_HOST, port: Number(e.SMTP_PORT) || 587, user: e.SMTP_USER, pass: e.SMTP_PASS, from: e.SMTP_FROM || e.SMTP_USER },
  cloudinary: { cloudName: e.CLOUDINARY_CLOUD_NAME, apiKey: e.CLOUDINARY_API_KEY, apiSecret: e.CLOUDINARY_API_SECRET },
  payhere: { merchantId: e.PAYHERE_MERCHANT_ID, secret: e.PAYHERE_MERCHANT_SECRET, sandbox: bool(e.PAYHERE_SANDBOX, true) },
  serveClient: bool(e.SERVE_CLIENT),
  trustProxy: Number(e.TRUST_PROXY) || 0,
};
export const frontendUrl = env.clientUrls[0];
export const smtpConfigured = () => Boolean(env.smtp.host && env.smtp.from);
export const payhereConfigured = () => Boolean(env.payhere.merchantId && env.payhere.secret && env.publicApiUrl);

export function assertEnv() {
  const problems = [];
  if (env.jwtSecret.length < 32) problems.push('JWT_SECRET must be set (at least 32 characters).');
  if (env.jwtRefreshSecret.length < 32) problems.push('JWT_REFRESH_SECRET must be set (at least 32 characters).');
  if (env.jwtSecret && env.jwtSecret === env.jwtRefreshSecret) problems.push('JWT_SECRET and JWT_REFRESH_SECRET must be different.');
  if (env.uploadProvider === 'cloudinary' && !(env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret))
    problems.push('UPLOAD_PROVIDER=cloudinary requires all CLOUDINARY_* variables.');
  if (problems.length) {
    throw new Error(`Invalid configuration (backend/.env):\n - ${problems.join('\n - ')}\nGenerate a secret with: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`);
  }
}
