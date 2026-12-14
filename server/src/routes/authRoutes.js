import { Router } from 'express';
import {
  loginOwner, loginCustomer, setAuthCookie, clearAuthCookie, requireRole,
} from '../services/authService.js';

export const authRouter = Router();

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const { user, error } = await loginOwner(email, password);
    if (error) return res.status(401).json({ error });
    setAuthCookie(res, user);
    return res.json({ user: user.toPublicJSON() });
  } catch (err) { return next(err); }
});

authRouter.post('/customer-login', async (req, res, next) => {
  try {
    const { mobile, password } = req.body || {};
    const { user, error } = await loginCustomer(mobile, password);
    if (error) return res.status(401).json({ error });
    setAuthCookie(res, user);
    return res.json({ user: user.toPublicJSON() });
  } catch (err) { return next(err); }
});

authRouter.get('/me', requireRole('owner', 'customer'), async (req, res) => {
  return res.json({ user: req.user.toPublicJSON() });
});

authRouter.post('/logout', async (req, res) => {
  clearAuthCookie(res);
  return res.json({ ok: true });
});
