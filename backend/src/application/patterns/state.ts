import type { Subscription, SubscriptionPlan } from '../../domain/entities';
import { SubscriptionStatusEnum } from '../../domain/enums';
import { conflict } from '../../domain/errors';
import type { ISubscriptionState } from '../../domain/patterns';

/** Subscription is paid-up: plan flags decide the privileges. */
export class ActiveState implements ISubscriptionState {
  canAccessPremiumContent(plan: SubscriptionPlan): boolean {
    return plan.canAccessPremium;
  }

  canDisableAds(plan: SubscriptionPlan): boolean {
    return plan.canDisableAds;
  }

  getStateName(): string {
    return SubscriptionStatusEnum.ACTIVE;
  }

  handleExpiration(sub: Subscription): void {
    sub.setState(new ExpiredState());
  }

  cancel(sub: Subscription): void {
    sub.setState(new CancelledState());
  }
}

/** The paid period ended: privileges are gone. */
export class ExpiredState implements ISubscriptionState {
  canAccessPremiumContent(_plan: SubscriptionPlan): boolean {
    return false;
  }

  canDisableAds(_plan: SubscriptionPlan): boolean {
    return false;
  }

  getStateName(): string {
    return SubscriptionStatusEnum.EXPIRED;
  }

  handleExpiration(_sub: Subscription): void {
    /* already expired */
  }

  cancel(_sub: Subscription): void {
    throw conflict('An expired subscription cannot be cancelled');
  }
}

/** The user cancelled: privileges are revoked immediately. */
export class CancelledState implements ISubscriptionState {
  canAccessPremiumContent(_plan: SubscriptionPlan): boolean {
    return false;
  }

  canDisableAds(_plan: SubscriptionPlan): boolean {
    return false;
  }

  getStateName(): string {
    return SubscriptionStatusEnum.CANCELLED;
  }

  handleExpiration(_sub: Subscription): void {
    /* a cancelled subscription stays cancelled */
  }

  cancel(_sub: Subscription): void {
    throw conflict('The subscription is already cancelled');
  }
}

export function stateFromStatus(status: SubscriptionStatusEnum): ISubscriptionState {
  switch (status) {
    case SubscriptionStatusEnum.ACTIVE:
      return new ActiveState();
    case SubscriptionStatusEnum.EXPIRED:
      return new ExpiredState();
    default:
      return new CancelledState();
  }
}
