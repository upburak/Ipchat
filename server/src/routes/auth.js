import { statusOf } from '../status.js';
import { Router } from 'express';
import { register, login, setPin, loginWithPin, verifySession, endSession, ownProfile } from '../auth.js';
import { db } from '../db.js';
import { isLocalAddress } from '../local-request.js';
import { loginLimiter, registerLimiter, TOO_MANY } from '../rate-limit.js';

export const authRouter = Router();

export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  const user = verifySession(token);
  if (!user) return res.status(401).json({ error: 'Yetkisiz' });
  req.user = user;
  next();
}

authRouter.post('/register', (req, res) => {
  if (registerLimiter.blocked(req.ip)) return res.status(429).json({ error: TOO_MANY });
  registerLimiter.hit(req.ip);
  try {
    const { username, password } = req.body;
    res.json(register(username, password, { local: isLocalAddress(req.ip) }));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

authRouter.post('/login', (req, res) => {
  if (loginLimiter.blocked(req.ip)) return res.status(429).json({ error: TOO_MANY });
  try {
    const { username, password } = req.body;
    res.json(login(username, password));
    loginLimiter.reset(req.ip);
  } catch (err) {
    loginLimiter.hit(req.ip);
    res.status(400).json({ error: err.message });
  }
});

authRouter.post('/login-pin', (req, res) => {
  if (loginLimiter.blocked(req.ip)) return res.status(429).json({ error: TOO_MANY });
  try {
    const { deviceToken, pin } = req.body;
    res.json(loginWithPin(deviceToken, pin));
    loginLimiter.reset(req.ip);
  } catch (err) {
    loginLimiter.hit(req.ip);
    res.status(400).json({ error: err.message });
  }
});

authRouter.post('/logout', requireAuth, (req, res) => {
  endSession(req.headers.authorization.replace('Bearer ', ''));
  res.json({ ok: true });
});

authRouter.post('/pin/set', requireAuth, (req, res) => {
  try {
    const { pin } = req.body;
    res.json(setPin(req.user.id, pin));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  const row = db.prepare('SELECT display_name, title, avatar_url FROM users WHERE id = ?').get(req.user.id);
  res.json({ userId: req.user.id, username: req.user.username, isAdmin: req.user.isAdmin, ...ownProfile(row), ...statusOf(req.user.id) });
});
