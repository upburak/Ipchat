import { statusOf } from '../status.js';
import { Router } from 'express';
import { register, login, setPin, loginWithPin, verifySession, ownProfile } from '../auth.js';
import { db } from '../db.js';

export const authRouter = Router();

export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  const user = verifySession(token);
  if (!user) return res.status(401).json({ error: 'Yetkisiz' });
  req.user = user;
  next();
}

authRouter.post('/register', (req, res) => {
  try {
    const { username, password } = req.body;
    res.json(register(username, password));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

authRouter.post('/login', (req, res) => {
  try {
    const { username, password } = req.body;
    res.json(login(username, password));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

authRouter.post('/login-pin', (req, res) => {
  try {
    const { deviceToken, pin } = req.body;
    res.json(loginWithPin(deviceToken, pin));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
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
