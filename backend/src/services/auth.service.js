import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { RefreshSession } from '../models/index.js';
import { ApiError, sha256, randomToken, parseDuration } from '../utils/core.js';

export const COOKIE = 'atelier_rt';
export const hashPassword = (p) => bcrypt.hash(p, env.isTest ? 4 : 12);
export const checkPassword = (p, hash) => bcrypt.compare(p, hash);
export const signAccess = (user) => jwt.sign({ sub: String(user._id), role: user.role }, env.jwtSecret, { expiresIn: env.accessTtl });

const cookieOptions = () => ({ httpOnly: true, secure: env.isProd, sameSite: 'lax', path: '/api/auth' });
const signRefresh = (sessionId, ttlMs) => jwt.sign({ sid: String(sessionId), jti: randomToken(16) }, env.jwtRefreshSecret, { expiresIn: Math.floor(ttlMs / 1000) });

function setCookie(res, token, remember, ttlMs) {
  res.cookie(COOKIE, token, { ...cookieOptions(), ...(remember ? { maxAge: ttlMs } : {}) });
}
export const clearCookie = (res) => res.clearCookie(COOKIE, cookieOptions());
const ttlFor = (remember) => (remember ? parseDuration(env.refreshTtl) : Math.min(parseDuration(env.refreshTtl), 86400000));

export async function startSession(req, res, user, remember) {
  const ttl = ttlFor(remember);
  const session = new RefreshSession({ user: user._id, remember, userAgent: req.get('user-agent')?.slice(0, 200), expiresAt: new Date(Date.now() + ttl), tokenHash: 'new' });
  const token = signRefresh(session._id, ttl);
  session.tokenHash = sha256(token);
  await session.save();
  setCookie(res, token, remember, ttl);
  return signAccess(user);
}

function readToken(token) {
  try { return jwt.verify(token, env.jwtRefreshSecret, { algorithms: ['HS256'] }); }
  catch { throw new ApiError(401, 'Session expired'); }
}

/** Rotates the refresh token. A replayed old token revokes the session (10 s grace for parallel tabs). */
export async function rotateSession(req, res) {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new ApiError(401, 'No session');
  const { sid } = readToken(token);
  const hash = sha256(token);
  const session = await RefreshSession.findById(sid);
  if (!session || session.expiresAt < new Date()) throw new ApiError(401, 'Session expired');
  if (session.tokenHash !== hash) {
    if (session.prevHash === hash && Date.now() - session.rotatedAt < 10000) return session.user;
    await session.deleteOne();
    throw new ApiError(401, 'Session expired');
  }
  const ttl = session.expiresAt - Date.now();
  const next = signRefresh(session._id, ttl);
  const updated = await RefreshSession.updateOne({ _id: session._id, tokenHash: hash }, { tokenHash: sha256(next), prevHash: hash, rotatedAt: new Date() });
  if (updated.modifiedCount) setCookie(res, next, session.remember, ttl);
  return session.user;
}

export async function endSession(req, res) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try { await RefreshSession.deleteOne({ _id: readToken(token).sid }); } catch { /* already invalid */ }
  }
  clearCookie(res);
}
