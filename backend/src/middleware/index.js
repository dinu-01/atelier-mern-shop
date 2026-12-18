import jwt from 'jsonwebtoken';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { validationResult, matchedData } from 'express-validator';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { User, AuditLog } from '../models/index.js';
import { ApiError, wrap } from '../utils/core.js';

async function userFromRequest(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  let payload;
  try { payload = jwt.verify(header.slice(7), env.jwtSecret, { algorithms: ['HS256'] }); }
  catch { throw new ApiError(401, 'Your session has expired. Please sign in again.'); }
  const user = await User.findById(payload.sub);
  if (!user) throw new ApiError(401, 'Account not found');
  if (user.status !== 'active') throw new ApiError(403, user.status === 'blocked' ? 'This account has been blocked' : 'This account is deactivated');
  if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime() - 1000) throw new ApiError(401, 'Please sign in again');
  return user;
}
export const requireAuth = wrap(async (req, _res, next) => {
  req.user = await userFromRequest(req);
  if (!req.user) throw new ApiError(401, 'Please sign in to continue');
  next();
});
export const optionalAuth = wrap(async (req, _res, next) => {
  req.user = await userFromRequest(req).catch(() => null);
  next();
});
export const requireRole = (role) => (req, _res, next) =>
  next(req.user?.role === role ? undefined : new ApiError(403, 'You do not have permission to do that'));

export const validate = (rules) => [...rules, (req, _res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) { req.valid = matchedData(req, { includeOptionals: false }); return next(); }
  const details = result.array().map((e) => ({ field: e.path, message: e.msg }));
  return next(new ApiError(422, details[0].message, details));
}];

/** Strips MongoDB operators ($, dotted keys) and prototype keys from all client input. */
function scrub(value, depth = 0) {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = scrub(v, depth + 1);
  }
  return out;
}
export function sanitize(req, _res, next) {
  if (req.body) req.body = scrub(req.body);
  for (const key of Object.keys(req.query)) {
    if (key.startsWith('$') || typeof req.query[key] === 'object') {
      if (Array.isArray(req.query[key])) req.query[key] = req.query[key].filter((v) => typeof v === 'string').join(',');
      else delete req.query[key];
    }
  }
  next();
}

/** CSRF defence for cookie-authenticated endpoints: custom header plus a trusted Origin. */
export function csrfGuard(req, _res, next) {
  const origin = req.headers.origin;
  const own = `${req.protocol}://${req.get('host')}`;
  if (req.get('x-requested-with') !== 'XMLHttpRequest' || (origin && origin !== own && !env.clientUrls.includes(origin)))
    return next(new ApiError(403, 'Request blocked'));
  return next();
}

export const limiter = (max, windowMin, message) => rateLimit({
  windowMs: windowMin * 60000, limit: max, standardHeaders: true, legacyHeaders: false, skip: () => env.isTest,
  message: { success: false, message },
});

export const upload = (maxFiles = 10) => multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxFileMb * 1024 * 1024, files: maxFiles, fields: 30 },
});

export const validId = (req, _res, next, value) => next(mongoose.isValidObjectId(value) && String(value).length === 24 ? undefined : new ApiError(404, 'Not found'));

/** Records every successful admin change. */
export function audit(req, res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    res.on('finish', () => {
      if (res.statusCode >= 400) return;
      const [, entity = '', entityId = ''] = req.originalUrl.split('?')[0].match(/\/api\/admin\/([^/]+)\/?([a-f0-9]{24})?/) || [];
      AuditLog.create({
        admin: req.user._id, adminName: `${req.user.firstName} ${req.user.lastName}`, ip: req.ip,
        action: `${req.method} ${req.originalUrl.split('?')[0]}`, entity, entityId,
      }).catch(() => {});
    });
  }
  next();
}

export const notFound = (req, _res, next) => next(new ApiError(404, `No route for ${req.method} ${req.originalUrl}`));

export function errorHandler(err, _req, res, _next) {
  let status = err.status || 500;
  let message = err.message || 'Something went wrong';
  let details = err.details;
  if (err instanceof multer.MulterError) {
    status = 400;
    message = err.code === 'LIMIT_FILE_SIZE' ? `Each file must be ${env.maxFileMb} MB or smaller` : 'Too many files or invalid upload';
  } else if (err.name === 'ValidationError') {
    status = 422;
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    message = details[0]?.message || message;
  } else if (err.name === 'VersionError') {
    status = 409; message = 'This record changed while you were editing it (for example, a sale). Reload and try again.';
  } else if (err.name === 'CastError') {
    status = 400; message = `Invalid value for ${err.path}`;
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyPattern || {})[0] || 'value';
    message = `That ${field.split('.').pop()} is already in use`;
  } else if (err.type === 'entity.parse.failed') { status = 400; message = 'Malformed JSON'; }
  if (status >= 500) {
    if (!env.isTest) console.error(err);
    if (env.isProd) message = 'Something went wrong. Please try again.';
  }
  res.status(status).json({ success: false, message, details });
}
