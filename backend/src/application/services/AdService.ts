import type { Advertisement } from '../../domain/entities';
import { AdPlacementEnum } from '../../domain/enums';
import { badRequest, notFound } from '../../domain/errors';
import type { IAdRepository } from '../../domain/repositories';
import type { IImageStorage } from '../../domain/storage';
import { nowSql } from '../../domain/time';
import type { ViewerContext } from '../viewer';
import type { CategoryService } from './CategoryService';

/** Banner shape: square slots are the sidebar; rectangular slots are the top banner and the in-article slot. */
export type AdFormat = 'square' | 'rectangular';

export const formatOf = (p: AdPlacementEnum): AdFormat => (p === AdPlacementEnum.SIDEBAR ? 'square' : 'rectangular');
export const placementFor = (f: AdFormat): AdPlacementEnum => (f === 'square' ? AdPlacementEnum.SIDEBAR : AdPlacementEnum.TOP_BANNER);

export interface AdDTO {
  id: number;
  advertiserName: string;
  /** Description / alt text. */
  title: string;
  imageUrl: string;
  targetUrl: string;
  placement: AdPlacementEnum;
  format: AdFormat;
  categoryId: number | null;
  impressionsCount: number;
  clicksCount: number;
  isActive: boolean;
  startDate: string;
  endDate: string;
}

export interface AdInput {
  advertiserName?: string;
  title?: string;
  /** Existing image URL (http/https or a stored /uploads path). */
  imageUrl?: string;
  /** Newly uploaded image as a data URL; stored on the server and replaces imageUrl. */
  imageData?: string;
  targetUrl?: string;
  format?: AdFormat;
  placement?: AdPlacementEnum;
  categoryId?: number | null;
  isActive?: boolean;
  startDate?: string;
  endDate?: string;
}

export interface ActiveAdQuery {
  placement?: AdPlacementEnum;
  format?: AdFormat;
  categoryId?: number;
}

const URL_RE = /^https?:\/\/\S+$/i;
const YEAR_MS = 365 * 86_400_000;

export const toAdDTO = (a: Advertisement): AdDTO => ({
  id: a.id,
  advertiserName: a.advertiserName,
  title: a.title,
  imageUrl: a.imageUrl,
  targetUrl: a.targetUrl,
  placement: a.placement,
  format: formatOf(a.placement),
  categoryId: a.categoryId,
  impressionsCount: a.impressionsCount,
  clicksCount: a.clicksCount,
  isActive: a.isActive,
  startDate: a.startDate,
  endDate: a.endDate,
});

function normalizeDate(value: string, endOfDay: boolean): string {
  const v = String(value ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v} ${endOfDay ? '23:59:59' : '00:00:00'}`;
  const d = new Date(v.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) throw badRequest(`Invalid date: ${value}`);
  return nowSql(d);
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Advertiser';
  }
};

export class AdService {
  constructor(
    private readonly ads: IAdRepository,
    private readonly categories: CategoryService,
    private readonly storage: IImageStorage,
  ) {}

  /** Guests and readers whose plan cannot disable ads see banners; ad-free subscribers get an empty list. */
  getActiveAds(viewer: ViewerContext, q: ActiveAdQuery = {}): AdDTO[] {
    if (viewer.canDisableAds) return [];
    const allowedCategories = q.categoryId !== undefined ? new Set(this.categories.ancestorIds(q.categoryId)) : null;
    const list = this.ads
      .findActive(nowSql())
      .filter((a) => !q.placement || a.placement === q.placement)
      .filter((a) => !q.format || formatOf(a.placement) === q.format)
      .filter((a) => a.categoryId === null || !allowedCategories || allowedCategories.has(a.categoryId));
    this.ads.incrementImpressions(list.map((a) => a.id));
    return list.map(toAdDTO);
  }

  recordClick(id: number): void {
    if (!this.ads.findById(id)) throw notFound('Advertisement not found');
    this.ads.incrementClicks(id);
  }

  listAll(): AdDTO[] {
    return this.ads.findAll().map(toAdDTO);
  }

  create(input: AdInput): AdDTO {
    if (!input.format && !input.placement) throw badRequest('Choose a format: square or rectangular');
    if (!input.imageData && !input.imageUrl) throw badRequest('A banner image is required');
    const now = new Date();
    const v = this.validate({
      ...input,
      startDate: input.startDate ?? nowSql(now),
      endDate: input.endDate ?? nowSql(new Date(now.getTime() + YEAR_MS)),
    });
    const imageUrl = input.imageData ? this.storage.saveImageDataUrl(input.imageData) : v.imageUrl;
    return toAdDTO(
      this.ads.create({
        advertiserName: v.advertiserName,
        title: v.title,
        imageUrl,
        targetUrl: v.targetUrl,
        placement: v.placement,
        categoryId: v.categoryId,
        impressionsCount: 0,
        clicksCount: 0,
        isActive: v.isActive,
        startDate: v.startDate,
        endDate: v.endDate,
      }),
    );
  }

  update(id: number, patch: AdInput): AdDTO {
    const ad = this.ads.findById(id);
    if (!ad) throw notFound('Advertisement not found');
    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as AdInput;
    const v = this.validate({
      advertiserName: ad.advertiserName,
      title: ad.title,
      imageUrl: ad.imageUrl,
      targetUrl: ad.targetUrl,
      placement: ad.placement,
      categoryId: ad.categoryId,
      isActive: ad.isActive,
      startDate: ad.startDate,
      endDate: ad.endDate,
      ...defined,
    });
    const previousImage = ad.imageUrl;
    const imageUrl = patch.imageData ? this.storage.saveImageDataUrl(patch.imageData) : v.imageUrl;
    Object.assign(ad, { ...v, imageUrl });
    this.ads.update(ad);
    if (imageUrl !== previousImage) this.storage.delete(previousImage);
    return toAdDTO(ad);
  }

  /** Removes the campaign and its uploaded banner file; the ad disappears from every slot immediately. */
  delete(id: number): void {
    const ad = this.ads.findById(id);
    if (!ad) throw notFound('Advertisement not found');
    this.ads.delete(id);
    this.storage.delete(ad.imageUrl);
  }

  private validate(i: AdInput) {
    const title = String(i.title ?? '').trim();
    if (!title) throw badRequest('A description is required');
    if (title.length > 200) throw badRequest('The description is too long (max 200 characters)');
    const targetUrl = String(i.targetUrl ?? '').trim();
    if (!URL_RE.test(targetUrl) || targetUrl.length > 500) throw badRequest('The link must be a valid http(s) URL');
    const imageUrl = String(i.imageUrl ?? '').trim();
    if (!i.imageData && !(URL_RE.test(imageUrl) || imageUrl.startsWith('/uploads/'))) {
      throw badRequest('A banner image is required');
    }
    const placement = i.format ? placementFor(i.format) : i.placement;
    if (!placement || !Object.values(AdPlacementEnum).includes(placement)) throw badRequest('Invalid ad format');
    const categoryId = i.categoryId === undefined || i.categoryId === null ? null : Number(i.categoryId);
    if (categoryId !== null && !this.categories.flat().some((c) => c.id === categoryId)) throw badRequest('Unknown category');
    const startDate = normalizeDate(i.startDate ?? nowSql(), false);
    const endDate = normalizeDate(i.endDate ?? '', true);
    if (endDate < startDate) throw badRequest('The end date must not be before the start date');
    return {
      advertiserName: String(i.advertiserName ?? '').trim().slice(0, 120) || hostOf(targetUrl),
      title,
      imageUrl,
      targetUrl,
      placement,
      categoryId,
      isActive: i.isActive ?? true,
      startDate,
      endDate,
    };
  }
}
