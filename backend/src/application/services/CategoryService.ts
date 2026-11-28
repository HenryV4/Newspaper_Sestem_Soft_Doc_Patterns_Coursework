import { Category } from '../../domain/entities';
import { badRequest, conflict, notFound } from '../../domain/errors';
import type { CategoryComponent, CategoryTreeNode } from '../../domain/patterns';
import type { IArticleRepository, ICategoryRepository } from '../../domain/repositories';
import { CategoryTreeBuilder } from '../patterns/composite';
import { slugify } from '../patterns/builder';

export class CategoryService {
  private readonly treeBuilder: CategoryTreeBuilder;

  constructor(
    private readonly categories: ICategoryRepository,
    articles: IArticleRepository,
  ) {
    this.treeBuilder = new CategoryTreeBuilder(articles);
  }

  /** Rebuilt on every call so that admin edits are visible immediately. */
  private build(): { roots: CategoryComponent[]; index: Map<number, CategoryComponent> } {
    return this.treeBuilder.build(this.categories.findAll());
  }

  getTree(): CategoryTreeNode[] {
    return this.build().roots.map((r) => r.toTree());
  }

  findNode(id: number): CategoryComponent | null {
    return this.build().index.get(id) ?? null;
  }

  flat(): Category[] {
    return this.categories.findAll();
  }

  create(name: string, slug: string | undefined, parentId: number | null): Category {
    if (parentId !== null && !this.categories.findById(parentId)) throw badRequest('Parent category does not exist');
    return this.categories.create(name, this.uniqueSlug(slug || name), parentId);
  }

  update(id: number, patch: { name?: string; slug?: string; parentId?: number | null }): Category {
    const c = this.categories.findById(id);
    if (!c) throw notFound('Category not found');
    if (patch.name !== undefined) c.name = patch.name;
    if (patch.slug !== undefined && patch.slug !== c.slug) c.slug = this.uniqueSlug(patch.slug, id);
    if (patch.parentId !== undefined) {
      if (patch.parentId !== null) {
        if (!this.categories.findById(patch.parentId)) throw badRequest('Parent category does not exist');
        const node = this.findNode(id);
        if (patch.parentId === id || node?.getAllIds().includes(patch.parentId)) {
          throw badRequest('A category cannot be moved under itself or its own descendant');
        }
      }
      c.parentId = patch.parentId;
    }
    this.categories.update(c);
    return c;
  }

  delete(id: number): void {
    if (!this.categories.findById(id)) throw notFound('Category not found');
    if (this.categories.countArticlesUsing(id) > 0) {
      throw conflict('Category is the primary category of existing articles; move or delete them first');
    }
    this.categories.delete(id);
  }

  private uniqueSlug(source: string, exceptId?: number): string {
    const base = slugify(source);
    let slug = base;
    for (let i = 2; this.categories.slugExists(slug, exceptId); i++) slug = `${base}-${i}`;
    return slug;
  }

  /** Ids of a category and its ancestors (used to match category-targeted ads). */
  ancestorIds(id: number): number[] {
    const parentOf = new Map(this.categories.findAll().map((c) => [c.id, c.parentId]));
    const out: number[] = [];
    let cur: number | null | undefined = id;
    while (cur != null && !out.includes(cur)) {
      out.push(cur);
      cur = parentOf.get(cur);
    }
    return out;
  }
}
