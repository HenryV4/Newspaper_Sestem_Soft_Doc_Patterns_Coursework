import { Article, type MediaItem } from '../../domain/entities';
import { ArticleStatusEnum, MediaTypeEnum } from '../../domain/enums';
import type { IArticleRepository } from '../../domain/repositories';
import { bool, nowSql, placeholders, type Db, type Row } from '../database';

export class SqliteArticleRepository implements IArticleRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): Article {
    return new Article(
      r.id,
      r.author_id,
      r.category_id,
      r.title,
      r.slug,
      r.summary,
      r.content,
      bool(r.is_premium),
      bool(r.is_breaking),
      r.status as ArticleStatusEnum,
      r.views_count,
      r.likes_count,
      r.dislikes_count,
      r.published_at ?? null,
      r.created_at,
    );
  }

  private many(sql: string, ...params: unknown[]): Article[] {
    return this.hydrate((this.db.prepare(sql).all(...params) as Row[]).map((r) => this.map(r)));
  }

  findById(id: number): Article | null {
    const r = this.db.prepare('SELECT * FROM articles WHERE id = ?').get(id) as Row | undefined;
    return r ? this.hydrate([this.map(r)])[0]! : null;
  }

  findPublished(): Article[] {
    return this.many("SELECT * FROM articles WHERE status = 'PUBLISHED' ORDER BY published_at DESC, id DESC");
  }

  findPublishedByCategoryIds(ids: number[]): Article[] {
    if (!ids.length) return [];
    const ph = placeholders(ids.length);
    return this.many(
      `SELECT * FROM articles WHERE status = 'PUBLISHED' AND (category_id IN (${ph})
         OR id IN (SELECT article_id FROM article_categories WHERE category_id IN (${ph})))
       ORDER BY published_at DESC, id DESC`,
      ...ids,
      ...ids,
    );
  }

  findByAuthor(authorId: number, status?: ArticleStatusEnum): Article[] {
    return status
      ? this.many('SELECT * FROM articles WHERE author_id = ? AND status = ? ORDER BY created_at DESC, id DESC', authorId, status)
      : this.many('SELECT * FROM articles WHERE author_id = ? ORDER BY created_at DESC, id DESC', authorId);
  }

  findArchived(page: number, size: number): Article[] {
    return this.many(
      "SELECT * FROM articles WHERE status = 'ARCHIVED' ORDER BY published_at DESC, id DESC LIMIT ? OFFSET ?",
      size,
      Math.max(0, page - 1) * size,
    );
  }

  findByIds(ids: number[]): Article[] {
    if (!ids.length) return [];
    return this.many(`SELECT * FROM articles WHERE id IN (${placeholders(ids.length)})`, ...ids);
  }

  insert(a: Article): Article {
    const tx = this.db.transaction(() => {
      const info = this.db
        .prepare(
          `INSERT INTO articles (author_id, category_id, title, slug, summary, content, is_premium, is_breaking,
             status, views_count, likes_count, dislikes_count, published_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
        )
        .run(
          a.authorId,
          a.categoryId,
          a.title,
          a.slug,
          a.summary,
          a.content,
          a.isPremium ? 1 : 0,
          a.isBreaking ? 1 : 0,
          a.status,
          a.publishedAt,
          nowSql(),
        );
      const id = Number(info.lastInsertRowid);
      this.writeRelations(id, a);
      return id;
    });
    return this.findById(tx())!;
  }

  update(a: Article): void {
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE articles SET category_id = ?, title = ?, slug = ?, summary = ?, content = ?, is_premium = ?,
             is_breaking = ?, status = ?, published_at = ? WHERE id = ?`,
        )
        .run(
          a.categoryId,
          a.title,
          a.slug,
          a.summary,
          a.content,
          a.isPremium ? 1 : 0,
          a.isBreaking ? 1 : 0,
          a.status,
          a.publishedAt,
          a.id,
        );
      this.writeRelations(a.id, a);
    });
    tx();
  }

  private writeRelations(articleId: number, a: Article): void {
    this.db.prepare('DELETE FROM article_categories WHERE article_id = ?').run(articleId);
    const cats = new Set<number>([a.categoryId, ...a.categoryIds]);
    const insCat = this.db.prepare('INSERT INTO article_categories (article_id, category_id) VALUES (?, ?)');
    for (const c of cats) insCat.run(articleId, c);

    this.db.prepare('DELETE FROM article_tags WHERE article_id = ?').run(articleId);
    const findTag = this.db.prepare('SELECT id FROM tags WHERE name = ? COLLATE NOCASE');
    const insTag = this.db.prepare('INSERT INTO tags (name) VALUES (?)');
    const insLink = this.db.prepare('INSERT OR IGNORE INTO article_tags (article_id, tag_id) VALUES (?, ?)');
    for (const name of new Set(a.tags.map((t) => t.trim()).filter(Boolean))) {
      const existing = findTag.get(name) as Row | undefined;
      const tagId = existing ? (existing.id as number) : Number(insTag.run(name).lastInsertRowid);
      insLink.run(articleId, tagId);
    }

    this.db.prepare('DELETE FROM article_media WHERE article_id = ?').run(articleId);
    const insMedia = this.db.prepare(
      'INSERT INTO article_media (article_id, media_url, media_type, caption) VALUES (?, ?, ?, ?)',
    );
    for (const m of a.media) insMedia.run(articleId, m.url, m.type, m.caption);
  }

  delete(id: number): void {
    this.db.prepare('DELETE FROM articles WHERE id = ?').run(id);
  }

  incrementViews(id: number): void {
    this.db.prepare('UPDATE articles SET views_count = views_count + 1 WHERE id = ?').run(id);
  }

  clearPremiumByAuthor(authorId: number): number {
    return this.db.prepare('UPDATE articles SET is_premium = 0 WHERE author_id = ? AND is_premium = 1').run(authorId).changes;
  }

  adjustReactions(id: number, dLikes: number, dDislikes: number): void {
    this.db
      .prepare(
        `UPDATE articles SET likes_count = MAX(0, likes_count + ?), dislikes_count = MAX(0, dislikes_count + ?) WHERE id = ?`,
      )
      .run(dLikes, dDislikes, id);
  }

  slugExists(slug: string, exceptId?: number): boolean {
    return !!this.db.prepare('SELECT 1 FROM articles WHERE slug = ? AND id != ?').get(slug, exceptId ?? -1);
  }

  getCommentCounts(ids: number[]): Map<number, number> {
    const out = new Map<number, number>();
    if (!ids.length) return out;
    const rows = this.db
      .prepare(
        `SELECT article_id, COUNT(*) AS c FROM comments WHERE article_id IN (${placeholders(ids.length)}) GROUP BY article_id`,
      )
      .all(...ids) as Row[];
    for (const r of rows) out.set(r.article_id, r.c);
    return out;
  }

  allTags(): { id: number; name: string }[] {
    return this.db.prepare('SELECT id, name FROM tags ORDER BY name').all() as { id: number; name: string }[];
  }

  hydrate(articles: Article[]): Article[] {
    if (!articles.length) return articles;
    const ids = articles.map((a) => a.id);
    const ph = placeholders(ids.length);
    const tags = new Map<number, string[]>();
    for (const r of this.db
      .prepare(
        `SELECT at.article_id, t.name FROM article_tags at JOIN tags t ON t.id = at.tag_id
         WHERE at.article_id IN (${ph}) ORDER BY t.name`,
      )
      .all(...ids) as Row[]) {
      (tags.get(r.article_id) ?? tags.set(r.article_id, []).get(r.article_id)!).push(r.name);
    }
    const cats = new Map<number, number[]>();
    for (const r of this.db
      .prepare(`SELECT article_id, category_id FROM article_categories WHERE article_id IN (${ph})`)
      .all(...ids) as Row[]) {
      (cats.get(r.article_id) ?? cats.set(r.article_id, []).get(r.article_id)!).push(r.category_id);
    }
    const media = new Map<number, MediaItem[]>();
    for (const r of this.db
      .prepare(`SELECT * FROM article_media WHERE article_id IN (${ph}) ORDER BY id`)
      .all(...ids) as Row[]) {
      (media.get(r.article_id) ?? media.set(r.article_id, []).get(r.article_id)!).push({
        id: r.id,
        url: r.media_url,
        type: r.media_type as MediaTypeEnum,
        caption: r.caption ?? null,
      });
    }
    for (const a of articles) {
      a.tags = tags.get(a.id) ?? [];
      a.categoryIds = cats.get(a.id) ?? [a.categoryId];
      a.media = media.get(a.id) ?? [];
    }
    return articles;
  }

}
