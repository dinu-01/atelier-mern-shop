import { start, stop, api, customer, admin, auth, PASSWORD, m, env } from './helpers.js';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

before(start);
after(stop);
const xhr = { 'X-Requested-With': 'XMLHttpRequest' };
const register = { firstName: 'A', lastName: 'B', email: 'Dup@Example.com', phone: '+94771234567', password: PASSWORD, confirmPassword: PASSWORD, acceptTerms: true };

describe('authentication', () => {
  it('registers, normalises the email and hashes the password', async () => {
    const res = await api().post('/api/auth/register').send(register);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.user.role, 'customer');
    assert.equal(res.body.data.user.passwordHash, undefined);
    assert.match(res.headers['set-cookie'][0], /HttpOnly/);
    const stored = await m.User.findOne({ email: 'dup@example.com' }).select('+passwordHash');
    assert.notEqual(stored.passwordHash, PASSWORD);
    assert.match(stored.passwordHash, /^\$2[aby]\$/);
  });
  it('rejects duplicate email, weak password, bad phone and missing terms', async () => {
    assert.equal((await api().post('/api/auth/register').send(register)).status, 409);
    for (const bad of [{ password: 'weakpass', confirmPassword: 'weakpass' }, { phone: '12345' }, { acceptTerms: false }, { confirmPassword: 'x' }]) {
      assert.equal((await api().post('/api/auth/register').send({ ...register, email: 'n@example.com', ...bad })).status, 422, JSON.stringify(bad));
    }
  });
  it('ignores a role sent by the browser', async () => {
    const res = await api().post('/api/auth/register').send({ ...register, email: 'sneaky@example.com', role: 'admin' });
    assert.equal(res.body.data.user.role, 'customer');
  });
  it('logs in, rejects a wrong password and NoSQL injection', async () => {
    assert.equal((await api().post('/api/auth/login').send({ email: 'dup@example.com', password: PASSWORD })).status, 200);
    assert.equal((await api().post('/api/auth/login').send({ email: 'dup@example.com', password: 'Wrong!Pass1' })).status, 401);
    assert.equal((await api().post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } })).status, 422);
  });
  it('protects customer routes and admin routes', async () => {
    const c = await customer();
    assert.equal((await api().get('/api/cart')).status, 401);
    assert.equal((await api().get('/api/admin/dashboard')).status, 401);
    assert.equal((await api().get('/api/admin/dashboard').set(auth(c.token))).status, 403);
    assert.equal((await api().post('/api/admin/products').set(auth(c.token)).send({})).status, 403);
    assert.equal((await api().get('/api/admin/dashboard').set(auth(await admin()))).status, 200);
  });
  it('rotates the refresh cookie, needs the CSRF header and ends on logout', async () => {
    const c = await customer();
    assert.equal((await api().post('/api/auth/refresh').set('Cookie', c.cookie)).status, 403);
    assert.equal((await api().post('/api/auth/refresh').set('Cookie', c.cookie).set(xhr).set('Origin', 'https://evil.example')).status, 403);
    const res = await api().post('/api/auth/refresh').set('Cookie', c.cookie).set(xhr);
    assert.equal(res.status, 200);
    const next = res.headers['set-cookie'];
    assert.notEqual(next[0], c.cookie[0]);
    assert.equal((await api().post('/api/auth/logout').set('Cookie', next).set(xhr)).status, 200);
    assert.equal((await api().post('/api/auth/refresh').set('Cookie', next).set(xhr)).status, 401);
  });
  it('revokes the session when an old refresh token is replayed', async () => {
    const c = await customer();
    const res = await api().post('/api/auth/refresh').set('Cookie', c.cookie).set(xhr);
    await m.RefreshSession.updateMany({ user: c.user.id }, { rotatedAt: new Date(Date.now() - 60000) });
    assert.equal((await api().post('/api/auth/refresh').set('Cookie', c.cookie).set(xhr)).status, 401);
    assert.equal((await api().post('/api/auth/refresh').set('Cookie', res.headers['set-cookie']).set(xhr)).status, 401);
  });
  it('locks out a blocked account immediately', async () => {
    const c = await customer(); const a = await admin();
    assert.equal((await api().patch(`/api/admin/customers/${c.user.id}`).set(auth(a)).send({ status: 'blocked' })).status, 200);
    assert.equal((await api().get('/api/cart').set(auth(c.token))).status, 403);
    assert.equal((await api().post('/api/auth/login').send({ email: c.email, password: PASSWORD })).status, 403);
  });
  it('resets a password once, through the development mail file', async () => {
    const c = await customer();
    const res = await api().post('/api/auth/forgot-password').send({ email: c.email });
    assert.match(res.body.message, /nothing was emailed/);
    const file = fs.readdirSync(env.devMailDir).filter((f) => f.includes(c.email.replace(/[^a-z0-9]+/gi, '_'))).at(-1);
    const token = fs.readFileSync(path.join(env.devMailDir, file), 'utf8').match(/token=([a-f0-9]{64})/)[1];
    const body = { token, password: 'N3w!Password', confirmPassword: 'N3w!Password' };
    assert.equal((await api().post('/api/auth/reset-password').send(body)).status, 200);
    assert.equal((await api().post('/api/auth/reset-password').send(body)).status, 400);
    assert.equal((await api().post('/api/auth/login').send({ email: c.email, password: PASSWORD })).status, 401);
    assert.equal((await api().post('/api/auth/login').send({ email: c.email, password: 'N3w!Password' })).status, 200);
  });
  it('rejects an expired reset token', async () => {
    const c = await customer();
    await api().post('/api/auth/forgot-password').send({ email: c.email });
    await m.PasswordResetToken.updateMany({ user: c.user.id }, { expiresAt: new Date(Date.now() - 1000) });
    const file = fs.readdirSync(env.devMailDir).filter((f) => f.includes(c.email.replace(/[^a-z0-9]+/gi, '_'))).at(-1);
    const token = fs.readFileSync(path.join(env.devMailDir, file), 'utf8').match(/token=([a-f0-9]{64})/)[1];
    assert.equal((await api().post('/api/auth/reset-password').send({ token, password: PASSWORD, confirmPassword: PASSWORD })).status, 400);
  });
});
