import { PaymentTransaction, type AdminTransactionRow } from '../../domain/entities';
import { PaymentStatusEnum, TransactionTypeEnum } from '../../domain/enums';
import type { IPaymentRepository, NewTransaction } from '../../domain/repositories';
import { nowSql, type Db, type Row } from '../database';

export class SqlitePaymentRepository implements IPaymentRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): PaymentTransaction {
    return new PaymentTransaction(
      r.id,
      r.user_id,
      r.subscription_id ?? null,
      r.transaction_type as TransactionTypeEnum,
      r.amount,
      r.status as PaymentStatusEnum,
      r.gateway_transaction_id,
      r.last_four_digits,
      r.created_at,
    );
  }

  insert(t: NewTransaction): PaymentTransaction {
    const info = this.db
      .prepare(
        `INSERT INTO payment_transactions (user_id, subscription_id, transaction_type, amount, status,
           gateway_transaction_id, last_four_digits, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(t.userId, t.subscriptionId, t.type, t.amount, t.status, t.gatewayTransactionId, t.lastFourDigits, nowSql());
    return this.map(this.db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(Number(info.lastInsertRowid)) as Row);
  }

  list(): AdminTransactionRow[] {
    const rows = this.db
      .prepare(
        `SELECT t.*, u.email AS user_email, p.name AS plan_name
         FROM payment_transactions t
         JOIN users u ON u.id = t.user_id
         LEFT JOIN subscriptions s ON s.id = t.subscription_id
         LEFT JOIN subscription_plans p ON p.id = s.plan_id
         ORDER BY t.created_at DESC, t.id DESC`,
      )
      .all() as Row[];
    return rows.map((r) => Object.assign(this.map(r), { userEmail: r.user_email as string, planName: (r.plan_name ?? null) as string | null }));
  }

  sumSuccessfulPayouts(userId: number): number {
    const r = this.db
      .prepare(
        "SELECT COALESCE(SUM(amount), 0) AS s FROM payment_transactions WHERE user_id = ? AND transaction_type = 'PAYOUT' AND status = 'SUCCESS'",
      )
      .get(userId) as Row;
    return r.s as number;
  }
}
