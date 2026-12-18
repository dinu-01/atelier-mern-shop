import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { env, BACKEND_ROOT } from './config/env.js';
import api from './routes/index.js';
import { sanitize, limiter, errorHandler, notFound } from './middleware/index.js';
import { sitemap } from './controllers/catalog.controller.js';
import { wrap } from './utils/core.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.trustProxy) app.set('trust proxy', env.trustProxy);
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com'], 'form-action': ["'self'", 'https://sandbox.payhere.lk', 'https://www.payhere.lk'], 'upgrade-insecure-requests': env.isProd ? [] : null } },
  }));
  app.use(cors({ origin: (origin, cb) => cb(null, !origin || env.clientUrls.includes(origin)), credentials: true, exposedHeaders: ['Content-Disposition'] }));
  app.use(cookieParser());
  app.use(express.json({ limit: '300kb' }));
  app.use(sanitize);
  app.use('/uploads', express.static(env.uploadDir, { maxAge: env.isProd ? '30d' : 0, index: false, dotfiles: 'deny' }));

  app.get('/api/health', (_req, res) => res.json({ success: true, data: { database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected', transactions: env.transactions } }));
  app.get('/sitemap.xml', wrap(sitemap));
  app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /account\nDisallow: /checkout\nSitemap: ${env.publicApiUrl || `${req.protocol}://${req.get('host')}`}/sitemap.xml\n`));
  app.use('/api', limiter(3000, 15, 'Too many requests. Please slow down.'), api);
  app.use('/api', notFound);

  const dist = path.resolve(BACKEND_ROOT, '../frontend/dist');
  if (env.serveClient && fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false }));
    app.get('*', (req, res, next) => (req.path.startsWith('/uploads') ? next() : res.sendFile(path.join(dist, 'index.html'))));
  }
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
