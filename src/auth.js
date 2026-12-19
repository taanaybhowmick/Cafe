'use strict';
const crypto = require('node:crypto');
const { db } = require('./db');

const COOKIE = 'tdb_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// ---------- Password hashing (scrypt) ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

// ---------- Owner account bootstrap ----------
/**
 * Makes sure an owner account exists, creating it from ADMIN_EMAIL / ADMIN_PASSWORD if needed.
 * Returns false (instead of failing) when no account exists and those settings are missing,
 * so the customer website keeps working while the owner finishes setup.
 */
async function ensureAdmin() {
  const { n } = await db.get('SELECT COUNT(*) AS n FROM admins');
  if (Number(n) > 0) return true;
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn('No owner account yet: set ADMIN_EMAIL and ADMIN_PASSWORD (in .env locally, or in Vercel > Settings > Environment Variables, then redeploy).');
    return false;
  }
  await db.run('INSERT OR IGNORE INTO admins (email, password_hash) VALUES (?, ?)', email, hashPassword(password));
  console.log(`Owner account created for ${email}`);
  return true;
}

// ---------- Sessions ----------
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

async function createSession(adminId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(24).toString('base64url');
  await db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  await db.run('INSERT INTO sessions (token_hash, admin_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)',
    sha256(token), adminId, csrf, Date.now() + SESSION_TTL_MS);
  return token;
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

async function getSession(req) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (!token) return null;
  const row = await db.get(`SELECT s.token_hash, s.csrf_token, s.expires_at, a.id AS admin_id, a.email
    FROM sessions s JOIN admins a ON a.id = s.admin_id WHERE s.token_hash = ?`, sha256(token));
  if (!row || Number(row.expires_at) < Date.now()) return null;
  return row;
}

function setSessionCookie(res, token, secure) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure,
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

async function destroySession(req, res) {
  const s = await getSession(req);
  if (s) await db.run('DELETE FROM sessions WHERE token_hash = ?', s.token_hash);
  res.clearCookie(COOKIE, { path: '/' });
}

// ---------- Middleware ----------
/** For dashboard pages: redirect to login when not signed in. */
async function requireOwnerPage(req, res, next) {
  const s = await getSession(req);
  if (!s) return res.redirect('/admin/login');
  req.owner = s;
  next();
}

/** For admin API: 401 when not signed in, CSRF check on writes. */
async function requireOwnerApi(req, res, next) {
  const s = await getSession(req);
  if (!s) return res.status(401).json({ error: 'Your session has expired. Please log in again.' });
  if (req.method !== 'GET' && req.get('x-csrf-token') !== s.csrf_token) {
    return res.status(403).json({ error: 'Security check failed. Please refresh the page and try again.' });
  }
  req.owner = s;
  next();
}

// ---------- Login rate limiting (per IP, in memory) ----------
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;

function loginAllowed(ip) {
  const a = attempts.get(ip);
  if (!a || a.reset < Date.now()) return true;
  return a.count < MAX_ATTEMPTS;
}
function recordFailedLogin(ip) {
  const a = attempts.get(ip);
  if (!a || a.reset < Date.now()) attempts.set(ip, { count: 1, reset: Date.now() + WINDOW_MS });
  else a.count++;
}
function clearLoginAttempts(ip) {
  attempts.delete(ip);
}

const OWNER_SETUP_MESSAGE =
  'The owner login is not set up yet. Add ADMIN_EMAIL and ADMIN_PASSWORD under Vercel > Project > Settings > Environment Variables (or in .env when running locally), then redeploy / restart.';

module.exports = {
  OWNER_SETUP_MESSAGE,
  hashPassword,
  verifyPassword,
  ensureAdmin,
  createSession,
  getSession,
  setSessionCookie,
  destroySession,
  requireOwnerPage,
  requireOwnerApi,
  loginAllowed,
  recordFailedLogin,
  clearLoginAttempts,
};
