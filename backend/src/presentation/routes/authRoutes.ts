import { Router } from 'express';
import type { Container } from '../../container';
import { config } from '../../infrastructure/config';
import type { AuthMiddlewares } from '../middleware';
import { asStr, bodyOf } from '../validate';

export function authRoutes(c: Container, { requireAuth }: AuthMiddlewares): Router {
  const r = Router();

  r.post('/register', async (req, res) => {
    const b = bodyOf(req);
    const result = await c.authService.register(asStr(b.email, 'email', 255), asStr(b.password, 'password', 200), asStr(b.fullName, 'fullName', 150));
    res.status(201).json(result);
  });

  r.post('/login', async (req, res) => {
    const b = bodyOf(req);
    const result = await c.authService.login(asStr(b.email, 'email', 255), asStr(b.password, 'password', 200));
    c.dailyDigestService.onLogin(result.user.id); // "every time I sign in" digest
    res.json(result);
  });

  r.put('/password', requireAuth, async (req, res) => {
    const b = bodyOf(req);
    await c.authService.changePassword(req.user!, asStr(b.currentPassword, 'currentPassword', 200), asStr(b.newPassword, 'newPassword', 200));
    res.json({ message: 'Your password was changed.' });
  });

  /** Dev/test convenience for the sign-in dialog; switched off when NODE_ENV=production. */
  r.get('/demo-accounts', (_req, res) => {
    res.json(config.demoEnabled ? c.authService.listDemoAccounts(config.demoEmails, config.seedPassword, config.ownEmails) : []);
  });

  r.get('/me', requireAuth, (req, res) => {
    res.json(c.authService.me(req.user!));
  });

  return r;
}
