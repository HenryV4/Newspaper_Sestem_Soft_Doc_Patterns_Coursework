import { ArticleInteraction } from '../../domain/entities';
import type { IInteractionRepository } from '../../domain/repositories';
import { bool, nowSql, type Db, type Row } from '../database';

export class SqliteInteractionRepository implements IInteractionRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): ArticleInteraction {
    return new ArticleInteraction(
      r.id,
      r.user_id,
      r.article_id,
      bool(r.is_liked),
      bool(r.is_disliked),
      bool(r.is_bookmarked),
      r.viewed_at,
    );
  }

  find(userId: number, articleId: number): ArticleInteraction | null {
    const r = this.db
      .prepare('SELECT * FROM article_interactions WHERE user_id = ? AND article_id = ?')
      .get(userId, articleId) as Row | undefined;
    return r ? this.map(r) : null;
  }

  create(userId: number, articleId: number): ArticleInteraction {
    const info = this.db
      .prepare('INSERT INTO article_interactions (user_id, article_id, viewed_at) VALUES (?, ?, ?)')
      .run(userId, articleId, nowSql());
    return this.find(userId, articleId) ?? new ArticleInteraction(Number(info.lastInsertRowid), userId, articleId, false, false, false, nowSql());
  }

  save(i: ArticleInteraction): void {
    this.db
      .prepare(
        'UPDATE article_interactions SET is_liked = ?, is_disliked = ?, is_bookmarked = ?, viewed_at = ? WHERE id = ?',
      )
      .run(i.isLiked ? 1 : 0, i.isDisliked ? 1 : 0, i.isBookmarked ? 1 : 0, i.viewedAt, i.id);
  }

  listByUser(userId: number, kind: 'liked' | 'bookmarked' | 'viewed'): ArticleInteraction[] {
    const where = { liked: 'is_liked = 1', bookmarked: 'is_bookmarked = 1', viewed: '1 = 1' }[kind];
    return (
      this.db
        .prepare(`SELECT * FROM article_interactions WHERE user_id = ? AND ${where} ORDER BY viewed_at DESC`)
        .all(userId) as Row[]
    ).map((r) => this.map(r));
  }
}
