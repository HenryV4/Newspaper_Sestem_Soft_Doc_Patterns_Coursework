import { Router } from 'express';
import type { Container } from '../../container';
import { RoleEnum } from '../../domain/enums';
import { badRequest } from '../../domain/errors';
import type { AuthMiddlewares } from '../middleware';
import { asInt, asStr, bodyOf } from '../validate';

const tokenOf = (v: unknown): string => {
  const t = String(v ?? '');
  if (!/^[a-f0-9]{16,128}$/.test(t)) throw badRequest('Invalid invitation link');
  return t;
};

/** Corporate Team: the owner invites people by e-mail; invitees accept or decline. */
export function teamRoutes(c: Container, { requireRole }: AuthMiddlewares): Router {
  const r = Router();
  r.use(requireRole(RoleEnum.READER));

  r.get('/', (req, res) => {
    res.json(c.teamService.overview(req.user!));
  });

  r.post('/invitations', (req, res) => {
    res.status(201).json(c.teamService.invite(req.user!, asStr(bodyOf(req).email, 'email', 255)));
  });

  r.delete('/invitations/:id', (req, res) => {
    c.teamService.cancelInvitation(req.user!, asInt(req.params.id, 'id'));
    res.status(204).end();
  });

  r.delete('/members/:userId', (req, res) => {
    c.teamService.removeMember(req.user!, asInt(req.params.userId, 'userId'));
    res.status(204).end();
  });

  r.get('/my-invitations', (req, res) => {
    res.json(c.teamService.myInvitations(req.user!));
  });

  r.get('/invitations/:token', (req, res) => {
    res.json(c.teamService.viewInvitation(req.user!, tokenOf(req.params.token)));
  });

  r.post('/invitations/:token/accept', (req, res) => {
    res.json(c.teamService.accept(req.user!, tokenOf(req.params.token)));
  });

  r.post('/invitations/:token/decline', (req, res) => {
    c.teamService.decline(req.user!, tokenOf(req.params.token));
    res.status(204).end();
  });

  return r;
}
