import { Subscription, SubscriptionPlan } from '../../domain/entities';
import { PlanTypeEnum, SubscriptionStatusEnum } from '../../domain/enums';
import type { ISubscriptionState } from '../../domain/patterns';
import type { ISubscriptionRepository, NewPlan } from '../../domain/repositories';
import { bool, type Db, type Row } from '../database';

/** Maps a persisted status to its State object (injected to keep infrastructure independent of application). */
export type StateResolver = (status: SubscriptionStatusEnum) => ISubscriptionState;

export class SqliteSubscriptionRepository implements ISubscriptionRepository {
  constructor(
    private readonly db: Db,
    private readonly resolveState: StateResolver,
  ) {}

  private mapPlan(r: Row): SubscriptionPlan {
    return new SubscriptionPlan(
      r.id,
      r.name,
      r.plan_type as PlanTypeEnum,
      r.price,
      r.duration_days,
      r.max_seats,
      bool(r.can_access_premium),
      bool(r.can_disable_ads),
      bool(r.is_active),
    );
  }

  private mapSub(r: Row): Subscription {
    const plan = this.findPlanById(r.plan_id)!;
    return new Subscription(
      r.id,
      r.user_id,
      plan,
      this.resolveState(r.status as SubscriptionStatusEnum),
      r.start_date,
      r.end_date,
    );
  }

  findAllPlans(includeInactive: boolean): SubscriptionPlan[] {
    const sql = `SELECT * FROM subscription_plans ${includeInactive ? '' : 'WHERE is_active = 1'} ORDER BY price, id`;
    return (this.db.prepare(sql).all() as Row[]).map((r) => this.mapPlan(r));
  }

  findPlanById(id: number): SubscriptionPlan | null {
    const r = this.db.prepare('SELECT * FROM subscription_plans WHERE id = ?').get(id) as Row | undefined;
    return r ? this.mapPlan(r) : null;
  }

  createPlan(p: NewPlan): SubscriptionPlan {
    const info = this.db
      .prepare(
        `INSERT INTO subscription_plans (name, plan_type, price, duration_days, max_seats, can_access_premium, can_disable_ads, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        p.name,
        p.planType,
        p.price,
        p.durationDays,
        p.maxSeats,
        p.canAccessPremium ? 1 : 0,
        p.canDisableAds ? 1 : 0,
        p.isActive ? 1 : 0,
      );
    return this.findPlanById(Number(info.lastInsertRowid))!;
  }

  updatePlan(p: SubscriptionPlan): void {
    this.db
      .prepare(
        `UPDATE subscription_plans SET name = ?, plan_type = ?, price = ?, duration_days = ?, max_seats = ?,
           can_access_premium = ?, can_disable_ads = ?, is_active = ? WHERE id = ?`,
      )
      .run(
        p.name,
        p.planType,
        p.price,
        p.durationDays,
        p.maxSeats,
        p.canAccessPremium ? 1 : 0,
        p.canDisableAds ? 1 : 0,
        p.isActive ? 1 : 0,
        p.id,
      );
  }

  findById(id: number): Subscription | null {
    const r = this.db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(id) as Row | undefined;
    return r ? this.mapSub(r) : null;
  }

  findLatestByUser(userId: number): Subscription | null {
    const r = this.db
      .prepare('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(userId) as Row | undefined;
    return r ? this.mapSub(r) : null;
  }

  findActiveByUser(userId: number): Subscription[] {
    return (
      this.db.prepare("SELECT * FROM subscriptions WHERE user_id = ? AND status = 'ACTIVE'").all(userId) as Row[]
    ).map((r) => this.mapSub(r));
  }

  insert(userId: number, planId: number, status: SubscriptionStatusEnum, start: string, end: string): Subscription {
    const info = this.db
      .prepare('INSERT INTO subscriptions (user_id, plan_id, status, start_date, end_date) VALUES (?, ?, ?, ?, ?)')
      .run(userId, planId, status, start, end);
    const r = this.db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(Number(info.lastInsertRowid)) as Row;
    return this.mapSub(r);
  }

  save(sub: Subscription): void {
    this.db
      .prepare('UPDATE subscriptions SET status = ?, end_date = ? WHERE id = ?')
      .run(sub.getStateName(), sub.endDate, sub.id);
  }
}
