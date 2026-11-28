import { Category } from '../../domain/entities';
import type { ICategoryRepository } from '../../domain/repositories';
import type { Db, Row } from '../database';

export class SqliteCategoryRepository implements ICategoryRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): Category {
    return new Category(r.id, r.name, r.slug, r.parent_id ?? null);
  }

  findAll(): Category[] {
    return (this.db.prepare('SELECT * FROM categories ORDER BY id').all() as Row[]).map((r) => this.map(r));
  }

  findById(id: number): Category | null {
    const r = this.db.prepare('SELECT * FROM categories WHERE id = ?').get(id) as Row | undefined;
    return r ? this.map(r) : null;
  }

  create(name: string, slug: string, parentId: number | null): Category {
    const info = this.db
      .prepare('INSERT INTO categories (name, slug, parent_id) VALUES (?, ?, ?)')
      .run(name, slug, parentId);
    return this.findById(Number(info.lastInsertRowid))!;
  }

  update(c: Category): void {
    this.db.prepare('UPDATE categories SET name = ?, slug = ?, parent_id = ? WHERE id = ?').run(c.name, c.slug, c.parentId, c.id);
  }

  delete(id: number): void {
    this.db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  }

  slugExists(slug: string, exceptId?: number): boolean {
    return !!this.db.prepare('SELECT 1 FROM categories WHERE slug = ? AND id != ?').get(slug, exceptId ?? -1);
  }

  countArticlesUsing(id: number): number {
    return (this.db.prepare('SELECT COUNT(*) AS c FROM articles WHERE category_id = ?').get(id) as Row).c as number;
  }
}
