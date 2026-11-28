import { Router } from 'express';
import type { Container } from '../../container';
import { RoleEnum } from '../../domain/enums';
import { viewerOf, type AuthMiddlewares } from '../middleware';
import { asInt } from '../validate';

/** Author pages / follow (Observer) and notifications / daily digest. */
export function socialRoutes(c: Container, { optionalAuth, requireRole }: AuthMiddlewares): Router {
  const r = Router();
  const reader = requireRole(RoleEnum.READER);

  r.get('/authors/:id', optionalAuth, (req, res) => {
    res.json(c.journalistService.getAuthorProfile(asInt(req.params.id, 'id'), viewerOf(req)));
  });

  r.post('/authors/:id/subscribe', reader, (req, res) => {
    res.json(c.journalistService.toggleFollow(req.user!, asInt(req.params.id, 'id')));
  });

  r.get('/notifications', reader, (req, res) => {
    res.json(c.notificationService.list(req.user!.id));
  });

  r.patch('/notifications/read-all', reader, (req, res) => {
    c.notificationService.markAllRead(req.user!.id);
    res.json({ unreadCount: 0 });
  });

  r.patch('/notifications/:id/read', reader, (req, res) => {
    const n = c.notificationService.markRead(req.user!.id, asInt(req.params.id, 'id'));
    res.json(n);
  });

  /** Generates (and delivers) today's digest for the calling user. */
  r.post('/notifications/digest', reader, (req, res) => {
    const result = c.dailyDigestService.sendDigestTo(req.user!);
    res.json({
      delivered: result.delivered,
      articles: c.assembler.assemble(result.articles, viewerOf(req)),
      unreadCount: c.notificationService.list(req.user!.id).unreadCount,
    });
  });

  return r;
}
