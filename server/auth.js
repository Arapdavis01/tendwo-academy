const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const { db, normPhone, normKey } = require('./db');
const { clean, bad } = require('./util');
const { ROLES, permsOf, creatable, requirePerm } = require('./permissions');
const { audit } = require('./audit');

const SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('Set JWT_SECRET in the environment before running in production.');
}

function startSession(res, u) {
  const token = jwt.sign({ id: u.id, v: u.session_version }, SECRET, { expiresIn: '7d' });
  res.cookie('school_token', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 3600 * 1000 });
}
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, id_number: u.id_number, staff_no: u.staff_no, tsc_no: u.tsc_no, role: u.role, role_label: ROLES[u.role], job_title: u.job_title,
  class_id: u.class_id, must_change: !!u.must_change, permissions: permsOf(u.role), creatable: creatable(u) });

async function loadUser(req, res, next) {
  try {
    const token = req.cookies?.school_token;
    if (token) {
      const { id, v } = jwt.verify(token, SECRET);
      const u = await db.get('SELECT * FROM users WHERE id = ?', id);
      // A password change or reset raises session_version, which signs out every older session.
      if (u && u.active && (v ?? 0) === u.session_version) req.user = u;
    }
  } catch { /* invalid or expired token: treat as signed out */ }
  next();
}
const requireRole = (...roles) => (req, res, next) =>
  !req.user ? bad(res, 'Please sign in.', 401)
  : roles.includes(req.user.role) ? next()
  : bad(res, 'You do not have access to this page.', 403);

const router = express.Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Wait a few minutes and try again.' } });

// Parents may sign in with a child's admission number, their ID number, email or phone.
// Teachers: TSC number, staff number, ID number or email. Staff: staff number, ID number or email.
// The tab chosen on the login page (kind) only decides which account wins if two people share an identifier.
const TEACHING = ['teacher', 'principal', 'headteacher', 'deputy'];
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);
const maskId = (s) => (s.length > 4 ? s.slice(0, 2) + '***' + s.slice(-2) : '***');
router.post('/login', loginLimiter, async (req, res) => {
  const id = clean(req.body?.identifier, 120), kind = clean(req.body?.kind, 10);
  const password = String(req.body?.password ?? '');
  if (!id || !password) return bad(res, 'Enter your details and your password.');
  const key = normKey(id);
  const rows = await db.all(`SELECT u.* FROM users u WHERE u.active = 1 AND (
      u.email = lower(?) OR (u.phone IS NOT NULL AND u.phone = ?)
      OR upper(replace(u.id_number, ' ', '')) = ? OR upper(replace(u.staff_no, ' ', '')) = ? OR upper(replace(u.tsc_no, ' ', '')) = ?
      OR u.id IN (SELECT parent_id FROM students WHERE active = 1 AND parent_id IS NOT NULL AND upper(replace(adm_no, ' ', '')) = ?)
    ) LIMIT 6`, id, normPhone(id), key, key, key, key);
  const inTab = (u) => (kind === 'parent' ? u.role === 'parent' : kind === 'teacher' ? TEACHING.includes(u.role) : kind === 'staff' ? u.role !== 'parent' && !TEACHING.includes(u.role) : true);
  rows.sort((x, y) => inTab(y) - inTab(x));
  let u = null;
  for (const c of rows) if (bcrypt.compareSync(password, c.password_hash)) { u = c; break; }
  if (!rows.length) bcrypt.compareSync(password, DUMMY_HASH); // keep timing similar when nobody matches
  if (!u) {
    await audit(req, 'login_failed', maskId(id), null);
    return bad(res, 'Those details or the password are not correct. Check them and try again.', 401);
  }
  startSession(res, u);
  await audit(req, 'login', '', u);
  res.json({ user: publicUser(u) });
});

const forgotLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many requests from this device. Please call the school office.' } });
router.post('/forgot', forgotLimiter, async (req, res) => {
  const id = clean(req.body?.identifier, 120), contact = clean(req.body?.contact, 60);
  if (!id) return bad(res, 'Enter the email, ID number, admission number, staff number or TSC number you sign in with.');
  const key = normKey(id);
  const found = await db.get(`SELECT u.id FROM users u WHERE u.active = 1 AND (
      u.email = lower(?) OR (u.phone IS NOT NULL AND u.phone = ?)
      OR upper(replace(u.id_number, ' ', '')) = ? OR upper(replace(u.staff_no, ' ', '')) = ? OR upper(replace(u.tsc_no, ' ', '')) = ?
      OR u.id IN (SELECT parent_id FROM students WHERE active = 1 AND parent_id IS NOT NULL AND upper(replace(adm_no, ' ', '')) = ?)
    ) ORDER BY u.id LIMIT 1`, id, normPhone(id), key, key, key, key);
  const recent = found && await db.get("SELECT 1 FROM password_requests WHERE user_id = ? AND handled = 0 AND created_at > now() - interval '1 hour'", found.id);
  if (!recent) await db.run('INSERT INTO password_requests (identifier, contact, user_id) VALUES (?, ?, ?)', id, contact || null, found?.id ?? null);
  await audit(req, 'password_help_requested', maskId(id), null);
  res.json({ ok: true }); // same answer whether or not an account exists, so nobody can test which numbers are registered
});

router.post('/logout', (req, res) => { res.clearCookie('school_token'); res.json({ ok: true }); });

router.get('/me', (req, res) => req.user ? res.json({ user: publicUser(req.user) }) : bad(res, 'Not signed in.', 401));

router.post('/password', async (req, res) => {
  if (!req.user) return bad(res, 'Please sign in.', 401);
  const { current, next } = req.body || {};
  if (!bcrypt.compareSync(String(current ?? ''), req.user.password_hash)) return bad(res, 'Your current password is not correct.');
  if (String(next ?? '').length < 8) return bad(res, 'Use at least 8 characters for the new password.');
  await db.run('UPDATE users SET password_hash = ?, must_change = 0, session_version = session_version + 1 WHERE id = ?', bcrypt.hashSync(String(next), 10), req.user.id);
  startSession(res, { ...req.user, session_version: req.user.session_version + 1 }); // keep this device signed in, end all others
  await audit(req, 'password_changed');
  res.json({ ok: true });
});

module.exports = { authRouter: router, loadUser, requireRole, requirePerm };
