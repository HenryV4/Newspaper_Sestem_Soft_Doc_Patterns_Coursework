import { Comment } from '../../domain/entities';
import type { ICommentRepository } from '../../domain/repositories';
import { nowSql, type Db, type Row } from '../database';

export class SqliteCommentRepository implements ICommentRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): Comment {
    return new Comment(r.id, r.article_id, r.user_id, r.content, r.created_at);
  }

  findByArticle(articleId: number): Comment[] {
    return (
      this.db.prepare('SELECT * FROM comments WHERE article_id = ? ORDER BY created_at DESC, id DESC').all(articleId) as Row[]
    ).map((r) => this.map(r));
  }

  findById(id: number): Comment | null {
    const r = this.db.prepare('SELECT * FROM comments WHERE id = ?').get(id) as Row | undefined;
    return r ? this.map(r) : null;
  }

  create(articleId: number, userId: number, text: string): Comment {
    const info = this.db
      .prepare('INSERT INTO comments (article_id, user_id, content, created_at) VALUES (?, ?, ?, ?)')
      .run(articleId, userId, text, nowSql());
    return this.findById(Number(info.lastInsertRowid))!;
  }

  delete(id: number): void {
    this.db.prepare('DELETE FROM comments WHERE id = ?').run(id);
  }

  listRecent(limit: number): Comment[] {
    return (this.db.prepare('SELECT * FROM comments ORDER BY created_at DESC, id DESC LIMIT ?').all(limit) as Row[]).map(
      (r) => this.map(r),
    );
  }
}
