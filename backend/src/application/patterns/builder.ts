import { Article, type MediaItem } from '../../domain/entities';
import { ArticleStatusEnum } from '../../domain/enums';
import { badRequest } from '../../domain/errors';
import type { IArticleBuilder } from '../../domain/patterns';

export function slugify(text: string): string {
  const s = text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return s || 'article';
}

/** Builder: assembles a valid Article step by step. */
export class ArticleBuilder implements IArticleBuilder {
  private title = '';
  private content = '';
  private summary = '';
  private authorId = 0;
  private categoryId = 0;
  private extraCategoryIds = new Set<number>();
  private tags: string[] = [];
  private media: MediaItem[] = [];
  private isPremium = false;
  private isBreaking = false;
  private status: ArticleStatusEnum = ArticleStatusEnum.DRAFT;

  constructor() {
    this.reset();
  }

  reset(): IArticleBuilder {
    this.title = '';
    this.content = '';
    this.summary = '';
    this.authorId = 0;
    this.categoryId = 0;
    this.extraCategoryIds = new Set();
    this.tags = [];
    this.media = [];
    this.isPremium = false;
    this.isBreaking = false;
    this.status = ArticleStatusEnum.DRAFT;
    return this;
  }

  setTitle(title: string): IArticleBuilder {
    this.title = title.trim();
    return this;
  }

  setContent(content: string): IArticleBuilder {
    this.content = content.trim();
    return this;
  }

  setSummary(summary: string): IArticleBuilder {
    this.summary = summary.trim();
    return this;
  }

  setAuthor(authorId: number): IArticleBuilder {
    this.authorId = authorId;
    return this;
  }

  /** Primary category. */
  setCategory(categoryId: number): IArticleBuilder {
    this.categoryId = categoryId;
    return this;
  }

  /** Additional (secondary) category; the first one added becomes primary when none was set. */
  addCategory(categoryId: number): IArticleBuilder {
    if (!this.categoryId) this.categoryId = categoryId;
    else if (categoryId !== this.categoryId) this.extraCategoryIds.add(categoryId);
    return this;
  }

  setTags(tags: string[]): IArticleBuilder {
    this.tags = [...new Set(tags.map((t) => t.trim()).filter(Boolean))];
    return this;
  }

  setMedia(media: MediaItem[]): IArticleBuilder {
    this.media = media.map((m) => ({ url: m.url.trim(), type: m.type, caption: m.caption?.trim() || null }));
    return this;
  }

  setPremium(isPremium: boolean): IArticleBuilder {
    this.isPremium = isPremium;
    return this;
  }

  setBreaking(isBreaking: boolean): IArticleBuilder {
    this.isBreaking = isBreaking;
    return this;
  }

  setStatus(status: ArticleStatusEnum): IArticleBuilder {
    this.status = status;
    return this;
  }

  build(): Article {
    if (!this.title) throw badRequest('Article title is required');
    if (!this.content) throw badRequest('Article content is required');
    if (!this.authorId) throw badRequest('Article author is required');
    if (!this.categoryId) throw badRequest('At least one category is required');
    const summary = this.summary || this.content.replace(/\s+/g, ' ').slice(0, 200);
    const article = new Article(
      0,
      this.authorId,
      this.categoryId,
      this.title,
      slugify(this.title),
      summary,
      this.content,
      this.isPremium,
      this.isBreaking,
      this.status,
      0,
      0,
      0,
      null,
      '',
      [this.categoryId, ...this.extraCategoryIds],
      this.tags,
      this.media,
    );
    this.reset();
    return article;
  }
}

export interface DirectorOptions {
  summary?: string;
  tags?: string[];
  media?: MediaItem[];
  status?: ArticleStatusEnum;
  isPremium?: boolean;
  isBreaking?: boolean;
}

/** Director: ready-made construction recipes on top of any IArticleBuilder. */
export class ArticleDirector {
  private base(
    builder: IArticleBuilder,
    title: string,
    content: string,
    authorId: number,
    categoryIds: number[],
    o: DirectorOptions,
  ): IArticleBuilder {
    if (!categoryIds.length) throw badRequest('At least one category is required');
    builder.reset().setTitle(title).setContent(content).setAuthor(authorId);
    builder.setCategory(categoryIds[0]!);
    for (const c of categoryIds.slice(1)) builder.addCategory(c);
    if (o.summary) builder.setSummary(o.summary);
    builder.setTags(o.tags ?? []).setMedia(o.media ?? []);
    if (o.status) builder.setStatus(o.status);
    return builder;
  }

  constructStandardArticle(
    builder: IArticleBuilder,
    title: string,
    content: string,
    authorId: number,
    categoryIds: number[],
    o: DirectorOptions = {},
  ): Article {
    return this.base(builder, title, content, authorId, categoryIds, o)
      .setPremium(o.isPremium ?? false)
      .setBreaking(o.isBreaking ?? false)
      .build();
  }

  constructBreakingNews(
    builder: IArticleBuilder,
    title: string,
    content: string,
    authorId: number,
    categoryIds: number[],
    o: DirectorOptions = {},
  ): Article {
    return this.base(builder, title, content, authorId, categoryIds, o)
      .setBreaking(true)
      .setPremium(false)
      .build();
  }

  constructPremiumArticle(
    builder: IArticleBuilder,
    title: string,
    content: string,
    authorId: number,
    categoryIds: number[],
    o: DirectorOptions = {},
  ): Article {
    return this.base(builder, title, content, authorId, categoryIds, o)
      .setPremium(true)
      .setBreaking(false)
      .build();
  }
}
