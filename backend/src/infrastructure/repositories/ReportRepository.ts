import { ArticleReport } from '../../domain/entities';
import type { ReportStatusEnum } from '../../domain/enums';
import type { IReportRepository } from '../../domain/repositories';
import { nowSql, type Db, type Row } from '../database';

export class SqliteReportRepository implements IReportRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): ArticleReport {
    return new ArticleReport(r.id, r.article_id, r.user_id, r.reason, r.status as ReportStatusEnum, r.created_at);
  }

  create(articleId: number, userId: number, reason: string): ArticleReport {
    const info = this.db
      .prepare('INSERT INTO article_reports (article_id, user_id, reason, created_at) VALUES (?, ?, ?, ?)')
      .run(articleId, userId, reason, nowSql());
    return this.findById(Number(info.lastInsertRowid))!;
  }

  list(status?: ReportStatusEnum): ArticleReport[] {
    const rows = status
      ? (this.db.prepare('SELECT * FROM article_reports WHERE status = ? ORDER BY created_at DESC').all(status) as Row[])
      : (this.db.prepare('SELECT * FROM article_reports ORDER BY created_at DESC').all() as Row[]);
    return rows.map((r) => this.map(r));
  }

  findById(id: number): ArticleReport | null {
    const r = this.db.prepare('SELECT * FROM article_reports WHERE id = ?').get(id) as Row | undefined;
    return r ? this.map(r) : null;
  }

  setStatus(id: number, status: ReportStatusEnum): void {
    this.db.prepare('UPDATE article_reports SET status = ? WHERE id = ?').run(status, id);
  }

  existsFor(articleId: number, userId: number): boolean {
    return !!this.db
      .prepare("SELECT 1 FROM article_reports WHERE article_id = ? AND user_id = ? AND status = 'PENDING'")
      .get(articleId, userId);
  }
}
