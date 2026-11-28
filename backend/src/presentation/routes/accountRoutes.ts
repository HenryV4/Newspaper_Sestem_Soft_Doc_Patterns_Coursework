import express, { Router } from 'express';
import type { Container } from '../../container';
import type { CardDTO } from '../../domain/dto';
import { RoleEnum } from '../../domain/enums';
import { badRequest } from '../../domain/errors';
import { config } from '../../infrastructure/config';
import { DOCUMENT_MIME_TYPES } from '../../infrastructure/DocumentStorage';
import type { AuthMiddlewares } from '../middleware';
import { DIGEST_MODES } from '../../domain/entities';
import { asInt, asNumber, asStr, bodyOf, intArray, optBool, optInt, optOneOf, optStr, type Json } from '../validate';

export function parseCard(v: unknown): CardDTO {
  if (!v || typeof v !== 'object') throw badRequest('Card details are required');
  const b = v as Json;
  return {
    cardNumber: asStr(b.cardNumber, 'cardNumber', 25),
    expiryMonth: asNumber(b.expiryMonth, 'expiryMonth'),
    expiryYear: asNumber(b.expiryYear, 'expiryYear'),
    cvv: asStr(String(b.cvv ?? ''), 'cvv', 4),
    cardHolder: asStr(b.cardHolder, 'cardHolder', 100),
  };
}

/** Profile, preferences and subscriptions. */
export function accountRoutes(c: Container, { requireRole }: AuthMiddlewares): Router {
  const r = Router();
  const reader = requireRole(RoleEnum.READER);

  r.get('/profile', reader, (req, res) => {
    res.json(c.profileService.getProfile(req.user!));
  });

  r.put('/profile', reader, (req, res) => {
    const b = bodyOf(req);
    res.json(
      c.profileService.updateProfile(req.user!, {
        fullName: optStr(b.fullName, 'fullName', 150),
        bio: b.bio === null ? null : optStr(b.bio, 'bio', 1000),
        avatarUrl: b.avatarUrl === null ? null : optStr(b.avatarUrl, 'avatarUrl', 500),
        isEmailSubscribed: optBool(b.isEmailSubscribed),
        isPushEnabled: optBool(b.isPushEnabled),
        isDailyDigestEnabled: optBool(b.isDailyDigestEnabled),
        digestMode: optOneOf(b.digestMode, DIGEST_MODES, 'digestMode'),
        digestHour: optInt(b.digestHour, 'digestHour'),
        digestMinute: optInt(b.digestMinute, 'digestMinute'),
        timezone: optStr(b.timezone, 'timezone', 60),
      }),
    );
  });

  r.put('/profile/preferences', reader, (req, res) => {
    res.json(c.profileService.updatePreferences(req.user!, intArray(bodyOf(req).categoryIds, 'categoryIds')));
  });

  r.post('/profile/request-journalist', reader, (req, res) => {
    c.profileService.requestJournalist(req.user!);
    res.status(201).json({ message: 'Your verification request was sent to the administrators.' });
  });

  r.get('/profile/library', reader, (req, res) => {
    res.json(c.profileService.getLibrary(req.user!));
  });

  // ---- subscriptions ----------------------------------------------------------
  r.get('/subscriptions/plans', (_req, res) => {
    res.json(c.subscriptionService.listPlans());
  });

  r.get('/subscriptions/current', reader, (req, res) => {
    res.json(c.subscriptionService.getCurrent(req.user!));
  });

  r.post('/subscriptions/checkout', reader, (req, res) => {
    const b = bodyOf(req);
    const card = b.card === undefined ? undefined : parseCard(b.card);
    res.status(201).json(c.subscriptionService.checkout(req.user!, asInt(b.planId, 'planId'), card));
  });

  /** Personal offers: the win-back discount for an expired subscription and the student verification status. */
  r.get('/subscriptions/offers', reader, (req, res) => {
    res.json({
      expiredDiscount: c.subscriptionService.expiredDiscountFor(req.user!.id),
      student: c.studentVerificationService.statusFor(req.user!.id),
    });
  });

  /** Student ID upload: the raw file is the request body (PDF / JPEG / PNG); X-File-Name carries its name. */
  r.post(
    '/subscriptions/student-verification',
    reader,
    express.raw({ type: DOCUMENT_MIME_TYPES, limit: `${Math.ceil(config.maxDocumentBytes / 1024 / 1024) + 1}mb` }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body)) throw badRequest('Send the document as the request body with its PDF / JPEG / PNG Content-Type');
      const rawName = String(req.headers['x-file-name'] ?? '');
      let name: string | undefined;
      try {
        name = decodeURIComponent(rawName);
      } catch {
        name = undefined;
      }
      res.status(201).json(c.studentVerificationService.submit(req.user!, String(req.headers['content-type'] ?? ''), req.body, name));
    },
  );

  r.post('/subscriptions/cancel', reader, (req, res) => {
    res.json(c.subscriptionService.cancel(req.user!));
  });

  r.post('/subscriptions/simulate-expire', reader, (req, res) => {
    res.json(c.subscriptionService.simulateExpire(req.user!));
  });

  return r;
}
