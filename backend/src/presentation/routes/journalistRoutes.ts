import express, { Router } from 'express';
import type { Container } from '../../container';
import { config } from '../../infrastructure/config';
import { MEDIA_MIME_TYPES } from '../../infrastructure/MediaStorage';
import type { ArticleInputDTO } from '../../domain/dto';
import { ArticleStatusEnum, MediaTypeEnum, RoleEnum } from '../../domain/enums';
import { badRequest } from '../../domain/errors';
import type { AuthMiddlewares } from '../middleware';
import { asInt, asNumber, asStr, bodyOf, intArray, optBool, optOneOf, optStr, q, type Json } from '../validate';
import { parseCard } from './accountRoutes';

function parseArticle(b: Json): ArticleInputDTO {
  const media = b.media === undefined ? [] : b.media;
  if (!Array.isArray(media)) throw badRequest('media must be an array');
  if (b.tags !== undefined && !Array.isArray(b.tags)) throw badRequest('tags must be an array');
  return {
    title: asStr(b.title, 'title', 255),
    summary: optStr(b.summary, 'summary', 2000),
    content: asStr(b.content, 'content', 200_000),
    preset: optOneOf(b.preset, ['STANDARD', 'BREAKING', 'PREMIUM'] as const, 'preset'),
    isPremium: optBool(b.isPremium),
    isBreaking: optBool(b.isBreaking),
    categoryId: asInt(b.categoryId, 'categoryId'),
    secondaryCategoryIds: b.secondaryCategoryIds === undefined ? [] : intArray(b.secondaryCategoryIds, 'secondaryCategoryIds'),
    tags: ((b.tags as unknown[] | undefined) ?? []).map((t) => String(t)),
    media: media.map((m) => {
      const o = (m ?? {}) as Json;
      return {
        url: asStr(o.url, 'media.url', 500),
        type: optOneOf(o.type, Object.values(MediaTypeEnum), 'media.type') ?? MediaTypeEnum.IMAGE,
        caption: optStr(o.caption as unknown, 'media.caption', 255) ?? null,
      };
    }),
    status: optOneOf(b.status, Object.values(ArticleStatusEnum), 'status'),
  };
}

/** Journalist Studio (JOURNALIST only). */
export function journalistRoutes(c: Container, { requireRole }: AuthMiddlewares): Router {
  const r = Router();
  r.use(requireRole(RoleEnum.JOURNALIST));

  r.get('/articles', (req, res) => {
    const status = optOneOf(q(req, 'status'), Object.values(ArticleStatusEnum), 'status');
    res.json(c.journalistService.listArticles(req.user!, status));
  });

  /** Uploads one photo / video as the raw request body (Content-Type = the file's MIME type). */
  r.post(
    '/media',
    express.raw({ type: MEDIA_MIME_TYPES, limit: `${Math.ceil(config.maxMediaVideoBytes / 1024 / 1024) + 1}mb` }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body)) throw badRequest('Send the file as the request body with its image/* or video/* Content-Type');
      res.status(201).json(c.mediaStorage.save(String(req.headers['content-type'] ?? ''), req.body));
    },
  );

  r.post('/articles', (req, res) => {
    res.status(201).json(c.journalistService.create(req.user!, parseArticle(bodyOf(req))));
  });

  r.put('/articles/:id', (req, res) => {
    res.json(c.journalistService.update(req.user!, asInt(req.params.id, 'id'), parseArticle(bodyOf(req))));
  });

  r.delete('/articles/:id', (req, res) => {
    c.journalistService.remove(req.user!, asInt(req.params.id, 'id'));
    res.status(204).end();
  });

  r.get('/earnings', (req, res) => {
    res.json(c.journalistService.earnings(req.user!));
  });

  r.post('/payout', (req, res) => {
    const b = bodyOf(req);
    res.status(201).json(c.journalistService.requestPayout(req.user!, asNumber(b.amount, 'amount'), parseCard(b.card)));
  });

  return r;
}
