import { Router } from 'express';
import type { Container } from '../../container';
import { AdPlacementEnum, InteractionTypeEnum, RoleEnum } from '../../domain/enums';
import { asInt, asStr, bodyOf, optBool, optInt, optOneOf, optStr, oneOf, q } from '../validate';
import { viewerOf, type AuthMiddlewares } from '../middleware';

/** Articles, comments, reports, categories, tags and ads. */
export function contentRoutes(c: Container, { optionalAuth, requireRole }: AuthMiddlewares): Router {
  const r = Router();
  const reader = requireRole(RoleEnum.READER);

  // ---- feed -----------------------------------------------------------------
  r.get('/articles', optionalAuth, (req, res) => {
    const strategy = optOneOf(q(req, 'strategy'), ['latest', 'popular', 'personalized'] as const, 'strategy');
    res.json(
      c.newsFeedService.fetchFeed(viewerOf(req), {
        strategy,
        categoryId: optInt(q(req, 'categoryId'), 'categoryId'),
        tag: optStr(q(req, 'tag'), 'tag', 50),
        search: optStr(q(req, 'search'), 'search', 200),
        breaking: optBool(q(req, 'breaking')),
        authorId: optInt(q(req, 'authorId'), 'authorId'),
        from: optStr(q(req, 'from'), 'from', 30),
        to: optStr(q(req, 'to'), 'to', 30),
        page: optInt(q(req, 'page'), 'page'),
        pageSize: optInt(q(req, 'pageSize'), 'pageSize'),
      }),
    );
  });

  // Registered before "/articles/:id" so that "archive" is not parsed as an id.
  r.get('/articles/archive', optionalAuth, (req, res) => {
    res.json(
      c.newsFeedService.getArchivedArticles(viewerOf(req), optInt(q(req, 'page'), 'page') ?? 1, optInt(q(req, 'size'), 'size') ?? 20),
    );
  });

  r.get('/articles/:id', optionalAuth, (req, res) => {
    res.json(c.articleService.getDetail(asInt(req.params.id, 'id'), viewerOf(req)));
  });

  // ---- engagement -------------------------------------------------------------
  r.post('/articles/:id/interact', reader, (req, res) => {
    const type = oneOf(bodyOf(req).type, Object.values(InteractionTypeEnum), 'type');
    res.json(c.articleService.interact(req.user!, asInt(req.params.id, 'id'), type));
  });

  r.get('/articles/:id/comments', (req, res) => {
    res.json(c.articleService.listComments(asInt(req.params.id, 'id')));
  });

  r.post('/articles/:id/comments', reader, (req, res) => {
    const text = asStr(bodyOf(req).text, 'text', 2000);
    res.status(201).json(c.articleService.addComment(req.user!, asInt(req.params.id, 'id'), text));
  });

  r.delete('/comments/:id', reader, (req, res) => {
    c.articleService.deleteComment(req.user!, asInt(req.params.id, 'id'));
    res.status(204).end();
  });

  r.post('/articles/:id/report', reader, (req, res) => {
    c.articleService.report(req.user!, asInt(req.params.id, 'id'), asStr(bodyOf(req).reason, 'reason', 255));
    res.status(201).json({ message: 'Report submitted. Thank you for helping keep the platform safe.' });
  });

  // ---- taxonomy ---------------------------------------------------------------
  r.get('/categories/tree', (_req, res) => {
    res.json(c.categoryService.getTree());
  });

  r.get('/categories', (_req, res) => {
    res.json(c.categoryService.flat());
  });

  r.get('/tags', (_req, res) => {
    res.json(c.tags());
  });

  // ---- ads --------------------------------------------------------------------
  r.get('/ads/active', optionalAuth, (req, res) => {
    const placement = optOneOf(q(req, 'placement'), Object.values(AdPlacementEnum), 'placement');
    const format = optOneOf(q(req, 'format'), ['square', 'rectangular'] as const, 'format');
    res.json(c.adService.getActiveAds(viewerOf(req), { placement, format, categoryId: optInt(q(req, 'categoryId'), 'categoryId') }));
  });

  r.post('/ads/:id/click', (req, res) => {
    c.adService.recordClick(asInt(req.params.id, 'id'));
    res.status(204).end();
  });

  return r;
}
