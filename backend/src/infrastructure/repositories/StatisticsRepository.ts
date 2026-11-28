import type { PlatformStatisticsDTO } from '../../domain/dto';
import type { IStatisticsRepository } from '../../domain/repositories';
import { nowSql, type Db, type Row } from '../database';

export class SqliteStatisticsRepository implements IStatisticsRepository {
  constructor(private readonly db: Db) {}

  compute(from: string | null, to: string | null): PlatformStatisticsDTO {
    const lo = from ?? '0000-01-01';
    const hi = to ? `${to.slice(0, 10)} 23:59:59` : '9999-12-31 23:59:59';

    const revenueRows = this.db
      .prepare(
        `SELECT date(created_at) AS d, SUM(amount) AS s FROM payment_transactions
         WHERE transaction_type = 'SUBSCRIPTION' AND status = 'SUCCESS' AND created_at >= ? AND created_at <= ?
         GROUP BY d ORDER BY d`,
      )
      .all(lo, hi) as Row[];
    const dailyRevenueChart: Record<string, number> = {};
    let totalRevenue = 0;
    for (const r of revenueRows) {
      dailyRevenueChart[r.d] = Math.round(r.s * 100) / 100;
      totalRevenue += r.s;
    }

    // Cumulative user growth: everybody registered before the window counts as the baseline.
    const baseline = (this.db.prepare('SELECT COUNT(*) AS c FROM users WHERE created_at < ?').get(lo) as Row).c as number;
    const growthRows = this.db
      .prepare('SELECT date(created_at) AS d, COUNT(*) AS c FROM users WHERE created_at >= ? AND created_at <= ? GROUP BY d ORDER BY d')
      .all(lo, hi) as Row[];
    const usersGrowthChart: Record<string, number> = {};
    let running = baseline;
    for (const r of growthRows) {
      running += r.c;
      usersGrowthChart[r.d] = running;
    }

    const one = (sql: string, ...p: unknown[]): number => ((this.db.prepare(sql).get(...p) as Row).c as number) ?? 0;
    const activeSubscriptions = one(
      `SELECT COUNT(*) AS c FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
       WHERE s.status = 'ACTIVE' AND s.end_date > ? AND p.plan_type != 'FREE'`,
      nowSql(),
    );

    const topCategories = (
      this.db
        .prepare(
          `SELECT c.id, c.name, COUNT(a.id) AS article_count, COALESCE(SUM(a.views_count), 0) AS views
           FROM categories c JOIN articles a ON a.category_id = c.id AND a.status = 'PUBLISHED'
           GROUP BY c.id ORDER BY views DESC LIMIT 5`,
        )
        .all() as Row[]
    ).map((r) => ({ id: r.id as number, name: r.name as string, articleCount: r.article_count as number, views: r.views as number }));

    return {
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      dailyRevenueChart,
      activeSubscriptions,
      usersGrowthChart,
      totalUsers: one('SELECT COUNT(*) AS c FROM users'),
      totalPublishedArticles: one("SELECT COUNT(*) AS c FROM articles WHERE status = 'PUBLISHED'"),
      totalViews: one("SELECT COALESCE(SUM(views_count), 0) AS c FROM articles WHERE status = 'PUBLISHED'"),
      pendingReports: one("SELECT COUNT(*) AS c FROM article_reports WHERE status = 'PENDING'"),
      topCategories,
    };
  }

  authorTotals(authorId: number): { views: number; likes: number; dislikes: number; premiumViews: number; standardViews: number } {
    const r = this.db
      .prepare(
        `SELECT COALESCE(SUM(views_count), 0) AS views, COALESCE(SUM(likes_count), 0) AS likes,
           COALESCE(SUM(dislikes_count), 0) AS dislikes,
           COALESCE(SUM(CASE WHEN is_premium = 1 THEN views_count ELSE 0 END), 0) AS premium_views,
           COALESCE(SUM(CASE WHEN is_premium = 0 THEN views_count ELSE 0 END), 0) AS standard_views
         FROM articles WHERE author_id = ? AND status != 'DRAFT'`,
      )
      .get(authorId) as Row;
    return { views: r.views, likes: r.likes, dislikes: r.dislikes, premiumViews: r.premium_views, standardViews: r.standard_views };
  }
}
