// Shared JWT-cookie helpers for the three roles (client "user", admin, worker).
// Used by the HTTP auth middlewares, the login/logout controllers and the
// Socket.IO handshake so every entry point authenticates the same way.
const jwt = require('jsonwebtoken');
const { blacklistModel } = require('../models/blacklisttoken');

// How long a login lasts. The app keeps people signed in across launches, so a month
// rather than a day. Logout and team removal still end a session immediately.
const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

const ROLES = {
  user: { cookie: 'token', secretEnv: 'USER_JWT_SECRET' },
  admin: { cookie: 'admintoken', secretEnv: 'ADMIN_JWT_SECRET' },
  worker: { cookie: 'workertoken', secretEnv: 'WORKER_JWT_SECRET' },
};

// Cross-site cookies: the API and the web/Capacitor app live on different origins.
const COOKIE_OPTIONS = { httpOnly: true, secure: true, sameSite: 'none' };

class AuthError extends Error {}

const roleConfig = (role) => {
  const config = ROLES[role];
  if (!config) throw new Error(`Unknown role: ${role}`);
  return config;
};

const signToken = (role, payload) =>
  jwt.sign(payload, process.env[roleConfig(role).secretEnv], { expiresIn: `${SESSION_DAYS}d` });

const setAuthCookie = (res, role, token) =>
  res.cookie(roleConfig(role).cookie, token, { ...COOKIE_OPTIONS, maxAge: SESSION_MS });

const clearAuthCookie = (res, role) =>
  res.cookie(roleConfig(role).cookie, '', { ...COOKIE_OPTIONS, maxAge: 0 });

// Returns the decoded payload or throws AuthError with a user-facing message.
const verifyRoleToken = async (role, token) => {
  if (!token) throw new AuthError(role === 'user' ? 'You are not logged in' : `You are not logged in as ${role}`);

  const blacklisted = await blacklistModel.exists({ token });
  if (blacklisted) throw new AuthError('Session has ended. Please log in again.');

  let data;
  try {
    data = jwt.verify(token, process.env[roleConfig(role).secretEnv]);
  } catch {
    throw new AuthError('Session expired. Please log in again.');
  }

  if (role === 'admin') return loadTeamMember(data);
  return data;
};

// Admin tokens belong to a team member who must still exist: removing someone from the
// team ends their sessions immediately. The role is read fresh on every request, so a
// role change applies without logging out. The ADMIN_EMAIL account is always an owner.
const loadTeamMember = async (data) => {
  const { adminModel } = require('../models/adminModel');
  const email = String(data.email || '').toLowerCase();
  const admin = await adminModel.findOne({ email }).select('_id name email teamRole').lean();
  if (!admin) throw new AuthError('Your team account was removed. Please contact the studio owner.');
  const isPrimaryOwner = email === String(process.env.ADMIN_EMAIL || '').toLowerCase();
  return {
    ...data,
    _id: admin._id,
    id: String(admin._id),
    name: admin.name,
    email: admin.email,
    teamRole: isPrimaryOwner ? 'owner' : admin.teamRole || 'designer',
    isPrimaryOwner,
  };
};

// Blacklist a token on logout; ignore duplicates (unique index) so logout is idempotent.
const revokeToken = async (token) => {
  if (!token) return;
  try {
    // Keep it blacklisted until the token would have expired on its own.
    const exp = jwt.decode(token)?.exp;
    const expiresAt = exp ? new Date(exp * 1000) : new Date(Date.now() + SESSION_MS);
    await blacklistModel.create({ token, expiresAt });
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
};

// Minimal cookie-header parser for the Socket.IO handshake (no extra dependency).
const parseCookieHeader = (header = '') =>
  header.split(';').reduce((acc, part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return acc;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    try {
      acc[key] = decodeURIComponent(value);
    } catch {
      acc[key] = value;
    }
    return acc;
  }, {});

module.exports = {
  ROLES,
  AuthError,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  verifyRoleToken,
  revokeToken,
  parseCookieHeader,
};
