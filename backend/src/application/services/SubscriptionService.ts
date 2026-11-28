import type { CardDTO, SubscriptionSummaryDTO } from '../../domain/dto';
import type { Subscription, SubscriptionPlan, User } from '../../domain/entities';
import { PlanTypeEnum, RoleEnum, SubscriptionStatusEnum } from '../../domain/enums';
import { badRequest, forbidden, notFound } from '../../domain/errors';
import type { IArticleRepository, ISubscriptionRepository, IUserRepository } from '../../domain/repositories';
import { approvalValidUntil, type IStudentVerificationRepository } from '../../domain/studentVerification';
import type { ITeamRepository } from '../../domain/team';
import { addDays, nowSql } from '../../domain/time';
import type { PaymentFacade } from '../patterns/facades';
import type { ViewerContext } from '../viewer';

/** Win-back offer for readers whose subscription has just expired. */
export const EXPIRED_DISCOUNT = { percent: 20, windowDays: 14 } as const;

export class SubscriptionService {
  constructor(
    private readonly subscriptions: ISubscriptionRepository,
    private readonly paymentFacade: PaymentFacade,
    private readonly articles: IArticleRepository,
    private readonly users: IUserRepository,
    private readonly studentVerifications: IStudentVerificationRepository,
    private readonly teams: ITeamRepository,
  ) {}

  /** Loads the user's latest subscription and lets the State object handle a lapsed end date. */
  getCurrentSubscription(userId: number): Subscription | null {
    const sub = this.subscriptions.findLatestByUser(userId);
    if (sub && sub.isActive() && sub.endDate < nowSql()) {
      sub.expire();
      this.subscriptions.save(sub);
      this.enforceAuthorRule(userId);
    }
    if (sub && sub.isActive() && this.endTeamMembershipIfOwnerLapsed(sub)) this.enforceAuthorRule(userId);
    return sub;
  }

  /**
   * A team member's subscription lives only as long as the owner's Corporate Team subscription:
   * when that one expires or is cancelled (or replaced), the member's copy ends the same way.
   */
  private endTeamMembershipIfOwnerLapsed(member: Subscription): boolean {
    const ownerSubId = this.teams.ownerSubscriptionIdOf(member.id);
    if (ownerSubId === null) return false;
    const owner = this.subscriptions.findById(ownerSubId);
    if (owner && owner.isActive() && owner.endDate >= nowSql()) return false;
    if (owner && owner.getStateName() === SubscriptionStatusEnum.CANCELLED) member.cancel();
    else member.expire();
    this.subscriptions.save(member);
    return true;
  }

  resolveViewer(user: User | null): ViewerContext {
    if (!user) return { user: null, canAccessPremium: false, canDisableAds: false };
    const sub = this.getCurrentSubscription(user.id);
    const isAdmin = user.role === RoleEnum.ADMIN;
    return {
      user,
      canAccessPremium: isAdmin || !!sub?.canAccessPremium(),
      canDisableAds: isAdmin || !!sub?.canDisableAds(),
    };
  }

  summarize(sub: Subscription | null): SubscriptionSummaryDTO {
    if (!sub) {
      return {
        id: null,
        planId: null,
        planName: 'Free',
        planType: PlanTypeEnum.FREE,
        state: 'NONE',
        startDate: null,
        endDate: null,
        canAccessPremium: false,
        canDisableAds: false,
      };
    }
    return {
      id: sub.id,
      planId: sub.plan.id,
      planName: sub.plan.name,
      planType: sub.plan.planType,
      state: sub.getStateName(),
      startDate: sub.startDate,
      endDate: sub.endDate,
      canAccessPremium: sub.canAccessPremium(),
      canDisableAds: sub.canDisableAds(),
    };
  }

  getCurrent(user: User): SubscriptionSummaryDTO {
    return this.summarize(this.getCurrentSubscription(user.id));
  }

  listPlans(): SubscriptionPlan[] {
    return this.subscriptions.findAllPlans(false);
  }

  /**
   * Win-back offer: a reader whose latest subscription EXPIRED less than EXPIRED_DISCOUNT.windowDays ago
   * gets EXPIRED_DISCOUNT.percent off any paid plan. Returns null when no offer applies.
   */
  expiredDiscountFor(userId: number): { percent: number; validUntil: string } | null {
    const sub = this.getCurrentSubscription(userId);
    if (!sub || sub.getStateName() !== SubscriptionStatusEnum.EXPIRED) return null;
    const validUntil = addDays(new Date(`${sub.endDate.replace(' ', 'T')}Z`), EXPIRED_DISCOUNT.windowDays);
    return validUntil >= nowSql() ? { percent: EXPIRED_DISCOUNT.percent, validUntil } : null;
  }

  /** Price the user would really pay for the plan right now (the discount is applied on the server). */
  priceFor(userId: number, plan: SubscriptionPlan): number {
    const d = plan.price > 0 ? this.expiredDiscountFor(userId) : null;
    return d ? Math.round(plan.price * (100 - d.percent)) / 100 : plan.price;
  }

  checkout(user: User, planId: number, card: CardDTO | undefined): SubscriptionSummaryDTO {
    const plan = this.subscriptions.findPlanById(planId);
    if (!plan) throw notFound('Plan not found');
    if (!plan.isActive) throw badRequest('This plan is no longer available');
    if (plan.planType === PlanTypeEnum.STUDENT && !approvalValidUntil(this.studentVerifications.findLatestByUser(user.id))) {
      throw forbidden('The Student plan requires an approved student document. Upload one in Subscription & Billing.');
    }
    if (plan.price > 0) {
      if (!card) throw badRequest('Card details are required');
      // Priced before paying: a successful payment replaces the EXPIRED subscription the discount depends on.
      this.paymentFacade.processSubscriptionPayment(user, plan, card, this.priceFor(user.id, plan));
    } else {
      this.paymentFacade.activateFreePlan(user, plan);
    }
    this.enforceAuthorRule(user.id);
    return this.getCurrent(user);
  }

  cancel(user: User): SubscriptionSummaryDTO {
    const sub = this.requireActive(user);
    sub.cancel();
    this.subscriptions.save(sub);
    this.enforceAuthorRule(user.id);
    return this.summarize(sub);
  }

  /**
   * Admin override: gives the user the plan right away, WITHOUT a payment (no transaction is recorded).
   * Replaces whatever active subscription the user had, like a normal purchase does.
   */
  adminAssignPlan(userId: number, planId: number): SubscriptionSummaryDTO {
    const user = this.users.findById(userId);
    if (!user) throw notFound('User not found');
    const plan = this.subscriptions.findPlanById(planId);
    if (!plan) throw notFound('Plan not found');
    if (!plan.isActive) throw badRequest('This plan is not available');
    this.paymentFacade.activateFreePlan(user, plan);
    this.enforceAuthorRule(userId);
    return this.getCurrent(user);
  }

  /** Admin override: ends the user's active subscription (CancelledState). */
  adminCancel(userId: number): SubscriptionSummaryDTO {
    const sub = this.getCurrentSubscription(userId);
    if (!sub || sub.getStateName() !== SubscriptionStatusEnum.ACTIVE) throw badRequest('This user has no active subscription');
    sub.cancel();
    this.subscriptions.save(sub);
    this.enforceAuthorRule(userId);
    return this.summarize(sub);
  }

  /** Demo helper: forces the end date to "now" and lets the State object handle the expiration. */
  simulateExpire(user: User): SubscriptionSummaryDTO {
    const sub = this.requireActive(user);
    sub.endDate = nowSql();
    sub.expire();
    this.subscriptions.save(sub);
    this.enforceAuthorRule(user.id);
    return this.summarize(sub);
  }

  /**
   * Business rule: only a journalist with an active premium-capable subscription may own premium articles.
   * When the subscription is cancelled, expires or is replaced by a plan without premium access,
   * the journalist's premium articles become standard. Returns how many were converted.
   */
  enforceAuthorRule(userId: number): number {
    const author = this.users.findById(userId);
    if (!author || author.role !== RoleEnum.JOURNALIST) return 0;
    const sub = this.subscriptions.findLatestByUser(userId);
    const premium = !!sub && sub.isActive() && sub.endDate >= nowSql() && sub.canAccessPremium();
    return premium ? 0 : this.articles.clearPremiumByAuthor(userId);
  }

  private requireActive(user: User): Subscription {
    const sub = this.getCurrentSubscription(user.id);
    if (!sub || sub.getStateName() !== SubscriptionStatusEnum.ACTIVE) throw badRequest('You have no active subscription');
    return sub;
  }
}
