import type { Article, Category } from '../../domain/entities';
import type { CategoryComponent, CategoryTreeNode } from '../../domain/patterns';
import type { IArticleRepository } from '../../domain/repositories';

type ArticleSource = Pick<IArticleRepository, 'findPublishedByCategoryIds'>;

function byNewest(a: Article, b: Article): number {
  return (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') || b.id - a.id;
}

/** Leaf: a category without sub-categories. */
export class CategoryLeaf implements CategoryComponent {
  constructor(
    private readonly category: Category,
    private readonly source: ArticleSource,
  ) {}

  getId(): number {
    return this.category.id;
  }

  getName(): string {
    return this.category.name;
  }

  getArticles(): Article[] {
    return this.source.findPublishedByCategoryIds([this.category.id]);
  }

  add(_component: CategoryComponent): void {
    throw new Error('A leaf category cannot contain children');
  }

  remove(_component: CategoryComponent): void {
    throw new Error('A leaf category has no children');
  }

  getAllIds(): number[] {
    return [this.category.id];
  }

  toTree(): CategoryTreeNode {
    return {
      id: this.category.id,
      name: this.category.name,
      slug: this.category.slug,
      parentId: this.category.parentId,
      articleCount: this.getArticles().length,
      children: [],
    };
  }
}

/** Composite: aggregates its own articles and those of every descendant. */
export class CompositeCategory implements CategoryComponent {
  private children: CategoryComponent[] = [];

  constructor(
    private readonly category: Category,
    private readonly source: ArticleSource,
  ) {}

  getId(): number {
    return this.category.id;
  }

  getName(): string {
    return this.category.name;
  }

  add(component: CategoryComponent): void {
    if (!this.children.includes(component)) this.children.push(component);
  }

  remove(component: CategoryComponent): void {
    this.children = this.children.filter((c) => c !== component);
  }

  getChildren(): CategoryComponent[] {
    return this.children;
  }

  getArticles(): Article[] {
    const seen = new Map<number, Article>();
    for (const a of this.source.findPublishedByCategoryIds([this.category.id])) seen.set(a.id, a);
    for (const child of this.children) for (const a of child.getArticles()) seen.set(a.id, a);
    return [...seen.values()].sort(byNewest);
  }

  getAllIds(): number[] {
    return [this.category.id, ...this.children.flatMap((c) => c.getAllIds())];
  }

  toTree(): CategoryTreeNode {
    return {
      id: this.category.id,
      name: this.category.name,
      slug: this.category.slug,
      parentId: this.category.parentId,
      articleCount: this.getArticles().length,
      children: this.children.map((c) => c.toTree()),
    };
  }
}

/** Builds the Composite tree from the flat categories table (parent_id). */
export class CategoryTreeBuilder {
  constructor(private readonly source: ArticleSource) {}

  build(categories: Category[]): { roots: CategoryComponent[]; index: Map<number, CategoryComponent> } {
    const byParent = new Map<number | null, Category[]>();
    const ids = new Set(categories.map((c) => c.id));
    for (const c of categories) {
      // Orphans (parent missing) are treated as roots.
      const key = c.parentId !== null && ids.has(c.parentId) ? c.parentId : null;
      (byParent.get(key) ?? byParent.set(key, []).get(key)!).push(c);
    }
    const index = new Map<number, CategoryComponent>();
    const make = (c: Category, trail: Set<number>): CategoryComponent => {
      const kids = (byParent.get(c.id) ?? []).filter((k) => !trail.has(k.id));
      const node: CategoryComponent = kids.length
        ? new CompositeCategory(c, this.source)
        : new CategoryLeaf(c, this.source);
      index.set(c.id, node);
      for (const k of kids) node.add(make(k, new Set([...trail, c.id])));
      return node;
    };
    const roots = (byParent.get(null) ?? []).map((c) => make(c, new Set()));
    return { roots, index };
  }
}
