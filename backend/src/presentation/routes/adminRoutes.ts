import { Router } from 'express';
import type { Container } from '../../container';
import { AdPlacementEnum, PlanTypeEnum, ReportStatusEnum, RoleEnum } from '../../domain/enums';
import { StudentVerificationStatusEnum } from '../../domain/studentVerification';
import type { AuthMiddlewares } from '../middleware';
import { asInt, asStr, bodyOf, optBool, optInt, optOneOf, optStr, oneOf, q, type Json } from '../validate';

const optNum = (v: unknown): number | undefined => (v === undefined || v === null || v === '' ? undefined : Number(v));

function planPatch(b: Json) {
  return {
    name: optStr(b.name, 'name', 100),
    planType: optOneOf(b.planType, Object.values(PlanTypeEnum), 'planType'),
    price: optNum(b.price),
    durationDays: optNum(b.durationDays),
    maxSeats: optNum(b.maxSeats),
    canAccessPremium: optBool(b.canAccessPremium),
    canDisableAds: optBool(b.canDisableAds),
    isActive: optBool(b.isActive),
  };
}

function adPatch(b: Json) {
  return {
    advertiserName: optStr(b.advertiserName, 'advertiserName', 120),
    // "description" is the admin-facing name of the ad title / alt text
    title: optStr(b.description ?? b.title, 'description', 200),
    imageUrl: optStr(b.imageUrl, 'imageUrl', 500),
    imageData: optStr(b.imageData, 'imageData', 4_000_000),
    targetUrl: optStr(b.targetUrl, 'targetUrl', 500),
    format: optOneOf(b.format, ['square', 'rectangular'] as const, 'format'),
    placement: optOneOf(b.placement, Object.values(AdPlacementEnum), 'placement'),
    categoryId: b.categoryId === null ? null : optInt(b.categoryId, 'categoryId'),
    isActive: optBool(b.isActive),
    startDate: optStr(b.startDate, 'startDate', 30),
    endDate: optStr(b.endDate, 'endDate', 30),
  };
}

/** Admin console (ADMIN only). */
export function adminRoutes(c: Container, { requireRole }: AuthMiddlewares): Router {
  const r = Router();
  r.use(requireRole(RoleEnum.ADMIN));

  r.get('/statistics', (req, res) => {
    const from = optStr(q(req, 'from'), 'from', 30) ?? null;
    const to = optStr(q(req, 'to'), 'to', 30) ?? null;
    res.json(c.adminService.getDashboardStatistics(from, to));
  });

  // ---- users ------------------------------------------------------------------
  r.get('/users', (req, res) => {
    res.json(
      c.adminService.getUsers({
        q: optStr(q(req, 'q'), 'q', 100),
        role: optOneOf(q(req, 'role'), Object.values(RoleEnum), 'role'),
        banned: optBool(q(req, 'banned')),
        sortBy: optOneOf(q(req, 'sortBy'), ['createdAt', 'email', 'role', 'fullName'] as const, 'sortBy'),
        order: optOneOf(q(req, 'order'), ['asc', 'desc'] as const, 'order'),
      }),
    );
  });

  r.patch('/users/:id/role', (req, res) => {
    const role = oneOf(bodyOf(req).role, [RoleEnum.READER, RoleEnum.JOURNALIST, RoleEnum.ADMIN] as const, 'role');
    res.json(c.adminService.changeRole(req.user!, asInt(req.params.id, 'id'), role));
  });

  r.patch('/users/:id/ban', (req, res) => {
    res.json(c.adminService.toggleUserBlock(req.user!, asInt(req.params.id, 'id'), optBool(bodyOf(req).banned)));
  });

  /** `planId` assigns that plan without payment; `planId: null` cancels the active subscription. */
  r.patch('/users/:id/subscription', (req, res) => {
    const planId = bodyOf(req).planId;
    res.json(c.adminService.changeUserSubscription(asInt(req.params.id, 'id'), planId === null ? null : asInt(planId, 'planId')));
  });

  // ---- journalist verification --------------------------------------------------
  r.get('/journalist-requests', (_req, res) => {
    res.json(c.adminService.listJournalistRequests());
  });

  r.post('/journalist-requests/:userId/approve', (req, res) => {
    res.json(c.adminService.approveJournalistRequest(req.user!, asInt(req.params.userId, 'userId')));
  });

  r.post('/journalist-requests/:userId/reject', (req, res) => {
    res.json(c.adminService.rejectJournalistRequest(asInt(req.params.userId, 'userId')));
  });

  // ---- moderation -------------------------------------------------------------
  r.get('/reports', (req, res) => {
    res.json(c.adminService.listReports(optOneOf(q(req, 'status'), Object.values(ReportStatusEnum), 'status')));
  });

  r.patch('/reports/:id', (req, res) => {
    const b = bodyOf(req);
    const status = oneOf(b.status, [ReportStatusEnum.RESOLVED, ReportStatusEnum.DISMISSED] as const, 'status');
    const action = optOneOf(b.action, ['ARCHIVE', 'DELETE'] as const, 'action');
    res.json(c.adminService.resolveReport(asInt(req.params.id, 'id'), status, action));
  });

  r.get('/comments', (_req, res) => {
    res.json(c.adminService.listComments(100));
  });

  // ---- categories -------------------------------------------------------------
  r.post('/categories', (req, res) => {
    const b = bodyOf(req);
    res
      .status(201)
      .json(c.categoryService.create(asStr(b.name, 'name', 100), optStr(b.slug, 'slug', 120), b.parentId == null ? null : asInt(b.parentId, 'parentId')));
  });

  r.patch('/categories/:id', (req, res) => {
    const b = bodyOf(req);
    res.json(
      c.categoryService.update(asInt(req.params.id, 'id'), {
        name: optStr(b.name, 'name', 100),
        slug: optStr(b.slug, 'slug', 120),
        parentId: b.parentId === undefined ? undefined : b.parentId === null ? null : asInt(b.parentId, 'parentId'),
      }),
    );
  });

  r.delete('/categories/:id', (req, res) => {
    c.categoryService.delete(asInt(req.params.id, 'id'));
    res.status(204).end();
  });

  // ---- student verification -----------------------------------------------------
  r.get('/student-verifications', (req, res) => {
    res.json(c.studentVerificationService.list(optOneOf(q(req, 'status'), Object.values(StudentVerificationStatusEnum), 'status')));
  });

  /** Streams the private student document (the only way to read it; never served statically). */
  r.get('/student-verifications/:id/document', (req, res) => {
    const d = c.studentVerificationService.document(asInt(req.params.id, 'id'));
    res.setHeader('Content-Type', d.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(d.name)}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(d.path);
  });

  r.post('/student-verifications/:id/approve', (req, res) => {
    res.json(c.studentVerificationService.approve(req.user!, asInt(req.params.id, 'id')));
  });

  r.post('/student-verifications/:id/reject', (req, res) => {
    res.json(c.studentVerificationService.reject(req.user!, asInt(req.params.id, 'id'), asStr(bodyOf(req).reason, 'reason', 500)));
  });

  // ---- plans ------------------------------------------------------------------
  r.get('/plans', (_req, res) => {
    res.json(c.adminService.listPlans());
  });

  r.post('/plans', (req, res) => {
    res.status(201).json(c.adminService.createPlan(planPatch(bodyOf(req))));
  });

  r.patch('/plans/:id', (req, res) => {
    res.json(c.adminService.updatePlan(asInt(req.params.id, 'id'), planPatch(bodyOf(req))));
  });

  // ---- ads --------------------------------------------------------------------
  r.get('/ads', (_req, res) => {
    res.json(c.adService.listAll());
  });

  r.post('/ads', (req, res) => {
    res.status(201).json(c.adService.create(adPatch(bodyOf(req))));
  });

  r.patch('/ads/:id', (req, res) => {
    res.json(c.adService.update(asInt(req.params.id, 'id'), adPatch(bodyOf(req))));
  });

  r.delete('/ads/:id', (req, res) => {
    c.adService.delete(asInt(req.params.id, 'id'));
    res.status(204).end();
  });

  // ---- finance ----------------------------------------------------------------
  r.get('/transactions', (_req, res) => {
    res.json(
      c.adminService.getTransactionHistory().map((t) => ({
        id: t.id,
        userId: t.userId,
        userEmail: t.userEmail,
        subscriptionId: t.subscriptionId,
        planName: t.planName,
        type: t.type,
        amount: t.amount,
        status: t.status,
        gatewayTransactionId: t.gatewayTransactionId,
        lastFourDigits: t.lastFourDigits,
        maskedCard: t.getMaskedCard(),
        createdAt: t.createdAt,
      })),
    );
  });

  return r;
}
