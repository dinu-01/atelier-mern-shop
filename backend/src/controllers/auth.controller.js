import { env, smtpConfigured } from '../config/env.js';
import { User, PasswordResetToken, RefreshSession, Cart, Wishlist } from '../models/index.js';
import { ApiError, fail, ok, sha256, randomToken, pick } from '../utils/core.js';
import * as auth from '../services/auth.service.js';
import { sendMail, notifyUser } from '../services/notify.service.js';

export const publicUser = (u) => ({ id: u._id, ...pick(u, ['firstName', 'lastName', 'email', 'phone', 'role', 'status', 'createdAt']), avatar: u.avatar?.url });

export async function register(req, res) {
  const { firstName, lastName, email, phone, password } = req.body;
  if (await User.exists({ email })) fail(409, 'An account with this email already exists');
  const user = await User.create({ firstName, lastName, email, phone, passwordHash: await auth.hashPassword(password), termsAcceptedAt: new Date() });
  const accessToken = await auth.startSession(req, res, user, false);
  ok(res, { user: publicUser(user), accessToken }, 'Welcome to ATELIER. Your account is ready.', 201);
}

export async function login(req, res) {
  const { email, password, remember } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await auth.checkPassword(password, user.passwordHash))) fail(401, 'Incorrect email or password');
  if (user.status !== 'active') fail(403, user.status === 'blocked' ? 'This account has been blocked. Please contact us.' : 'This account is deactivated');
  const accessToken = await auth.startSession(req, res, user, Boolean(remember));
  ok(res, { user: publicUser(user), accessToken }, `Welcome back, ${user.firstName}`);
}

export async function refresh(req, res) {
  let user;
  try {
    const userId = await auth.rotateSession(req, res);
    user = await User.findById(userId);
    if (!user || user.status !== 'active') {
      await RefreshSession.deleteMany({ user: userId });
      fail(403, 'This account is not active');
    }
  } catch (err) {
    auth.clearCookie(res);
    // A visitor with no session is normal, not an error.
    if (err instanceof ApiError && err.message === 'No session') return ok(res, null);
    throw err;
  }
  return ok(res, { user: publicUser(user), accessToken: auth.signAccess(user) });
}

export async function logout(req, res) {
  await auth.endSession(req, res);
  ok(res, null, 'Signed out');
}

export const me = (req, res) => ok(res, publicUser(req.user));

export async function forgotPassword(req, res) {
  if (env.isProd && !smtpConfigured()) fail(503, 'Password reset by email is not configured. Please contact the shop.');
  const user = await User.findOne({ email: req.body.email, status: 'active' });
  if (user) {
    const token = randomToken();
    await PasswordResetToken.deleteMany({ user: user._id });
    await PasswordResetToken.create({ user: user._id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60000) });
    await sendMail({ to: user.email, subject: 'Reset your password', message: 'Use this link within 30 minutes to choose a new password.', link: `/reset-password?token=${token}` })
      .catch((err) => console.error('Reset email failed:', err.message));
  }
  ok(res, { delivery: smtpConfigured() ? 'email' : 'development-file' },
    smtpConfigured() ? 'If an account exists for that email, a reset link has been sent.'
      : 'Development mode: no email provider is configured, so nothing was emailed. If the account exists, the reset link was saved in backend/.dev-mail/.');
}

export async function resetPassword(req, res) {
  const record = await PasswordResetToken.findOneAndUpdate(
    { tokenHash: sha256(req.body.token), usedAt: null, expiresAt: { $gt: new Date() } }, { usedAt: new Date() });
  if (!record) fail(400, 'This reset link is invalid or has expired');
  await User.updateOne({ _id: record.user }, { passwordHash: await auth.hashPassword(req.body.password), passwordChangedAt: new Date() });
  await RefreshSession.deleteMany({ user: record.user });
  await notifyUser(record.user, { type: 'password', title: 'Your password was changed', message: 'If this was not you, contact us immediately.' });
  ok(res, null, 'Password updated. Please sign in.');
}

export async function changePassword(req, res) {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await auth.checkPassword(req.body.currentPassword, user.passwordHash))) fail(400, 'Current password is incorrect');
  user.passwordHash = await auth.hashPassword(req.body.newPassword);
  user.passwordChangedAt = new Date();
  await user.save();
  await RefreshSession.deleteMany({ user: user._id });
  const accessToken = await auth.startSession(req, res, user, false);
  ok(res, { accessToken }, 'Password changed. Other devices have been signed out.');
}

export async function ensureCustomerDocs(userId) {
  await Promise.all([
    Cart.updateOne({ user: userId }, { $setOnInsert: { items: [] } }, { upsert: true }),
    Wishlist.updateOne({ user: userId }, { $setOnInsert: { products: [] } }, { upsert: true }),
  ]);
}
