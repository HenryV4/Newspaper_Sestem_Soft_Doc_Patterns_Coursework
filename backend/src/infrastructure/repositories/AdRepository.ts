import { Advertisement } from '../../domain/entities';
import type { AdPlacementEnum } from '../../domain/enums';
import type { IAdRepository, NewAd } from '../../domain/repositories';
import { bool, placeholders, type Db, type Row } from '../database';

export class SqliteAdRepository implements IAdRepository {
  constructor(private readonly db: Db) {}

  private map(r: Row): Advertisement {
    return new Advertisement(
      r.id,
      r.advertiser_name,
      r.title,
      r.banner_url,
      r.target_url,
      r.placement as AdPlacementEnum,
      r.category_id ?? null,
      r.impressions_count,
      r.clicks_count,
      bool(r.is_active),
      r.start_date,
      r.end_date,
    );
  }

  findActive(nowIso: string): Advertisement[] {
    return (
      this.db
        .prepare('SELECT * FROM advertisements WHERE is_active = 1 AND start_date <= ? AND end_date >= ? ORDER BY id')
        .all(nowIso, nowIso) as Row[]
    ).map((r) => this.map(r));
  }

  findAll(): Advertisement[] {
    return (this.db.prepare('SELECT * FROM advertisements ORDER BY id DESC').all() as Row[]).map((r) => this.map(r));
  }

  findById(id: number): Advertisement | null {
    const r = this.db.prepare('SELECT * FROM advertisements WHERE id = ?').get(id) as Row | undefined;
    return r ? this.map(r) : null;
  }

  create(ad: NewAd): Advertisement {
    const info = this.db
      .prepare(
        `INSERT INTO advertisements (advertiser_name, title, banner_url, target_url, placement, category_id,
           impressions_count, clicks_count, is_active, start_date, end_date) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?)`,
      )
      .run(
        ad.advertiserName,
        ad.title,
        ad.imageUrl,
        ad.targetUrl,
        ad.placement,
        ad.categoryId,
        ad.isActive ? 1 : 0,
        ad.startDate,
        ad.endDate,
      );
    return this.findById(Number(info.lastInsertRowid))!;
  }

  update(ad: Advertisement): void {
    this.db
      .prepare(
        `UPDATE advertisements SET advertiser_name = ?, title = ?, banner_url = ?, target_url = ?, placement = ?,
           category_id = ?, is_active = ?, start_date = ?, end_date = ? WHERE id = ?`,
      )
      .run(
        ad.advertiserName,
        ad.title,
        ad.imageUrl,
        ad.targetUrl,
        ad.placement,
        ad.categoryId,
        ad.isActive ? 1 : 0,
        ad.startDate,
        ad.endDate,
        ad.id,
      );
  }

  delete(id: number): void {
    this.db.prepare('DELETE FROM advertisements WHERE id = ?').run(id);
  }

  incrementImpressions(ids: number[]): void {
    if (!ids.length) return;
    this.db
      .prepare(`UPDATE advertisements SET impressions_count = impressions_count + 1 WHERE id IN (${placeholders(ids.length)})`)
      .run(...ids);
  }

  incrementClicks(id: number): void {
    this.db.prepare('UPDATE advertisements SET clicks_count = clicks_count + 1 WHERE id = ?').run(id);
  }
}
