import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { User } from '../models/User.js';

const TOKEN_COOKIE = 'dairydesk_token';

export function signToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, customerId: user.customerId ? user.customerId.toString() : null },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

export function setAuthCookie(res, user) {
  const token = signToken(user);
  res.cookie(TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
  return token;
}

export function clearAuthCookie(res) {
  res.clearCookie(TOKEN_COOKIE, { httpOnly: true, sameSite: 'lax', path: '/' });
}

/** Resolve a token to a live user document, or null. Always checks the DB so
 *  disabled accounts and password resets take effect immediately. */
export async function resolveToken(token) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
  const user = await User.findById(payload.sub);
  if (!user || !user.loginEnabled) return null;
  return user;
}

/** Attach req.user when a valid token is present (from cookie or Bearer header). */
export async function authMiddleware(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : null;
    const token = bearer || req.cookies?.[TOKEN_COOKIE] || null;
    req.user = token ? await resolveToken(token) : null;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Please log in.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have access to this.' });
    }
    next();
  };
}

export const requireOwner = requireRole('owner');
export const requireCustomer = requireRole('customer');

export async function loginOwner(email, password) {
  if (!email || !password) return { error: 'Email and password are required.' };
  const user = await User.findOne({ role: 'owner', email: String(email).trim().toLowerCase() });
  if (!user || !(await user.verifyPassword(password))) {
    return { error: 'Invalid email or password.' };
  }
  if (!user.loginEnabled) return { error: 'This account is disabled.' };
  return { user };
}

export async function loginCustomer(mobile, password) {
  if (!mobile || !password) return { error: 'Mobile number and password are required.' };
  const user = await User.findOne({ role: 'customer', mobile: String(mobile).trim() });
  if (!user || !(await user.verifyPassword(password))) {
    return { error: 'Invalid mobile number or password.' };
  }
  if (!user.loginEnabled || !user.customerId) return { error: 'This account is disabled.' };
  return { user };
}
