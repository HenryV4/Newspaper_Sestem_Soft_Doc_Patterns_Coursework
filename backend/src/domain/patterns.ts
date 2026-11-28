/**
 * GoF pattern contracts (interfaces) from class_diagram.drawio.
 * Concrete implementations live in application/patterns.
 */
import type { Article, MediaItem, Subscription, SubscriptionPlan, User } from './entities';
import type { CardDTO } from './dto';
import type { ArticleStatusEnum, NotificationChannelEnum } from './enums';

// ---- Builder ------------------------------------------------------------
export interface IArticleBuilder {
  reset(): IArticleBuilder;
  setTitle(title: string): IArticleBuilder;
  setContent(content: string): IArticleBuilder;
  setSummary(summary: string): IArticleBuilder;
  setAuthor(authorId: number): IArticleBuilder;
  setCategory(categoryId: number): IArticleBuilder;
  addCategory(categoryId: number): IArticleBuilder;
  setTags(tags: string[]): IArticleBuilder;
  setMedia(media: MediaItem[]): IArticleBuilder;
  setPremium(isPremium: boolean): IArticleBuilder;
  setBreaking(isBreaking: boolean): IArticleBuilder;
  setStatus(status: ArticleStatusEnum): IArticleBuilder;
  build(): Article;
}

// ---- Composite ----------------------------------------------------------
export interface CategoryTreeNode {
  id: number;
  name: string;
  slug: string;
  parentId: number | null;
  articleCount: number;
  children: CategoryTreeNode[];
}

export interface CategoryComponent {
  getId(): number;
  getName(): string;
  getArticles(): Article[];
  add(component: CategoryComponent): void;
  remove(component: CategoryComponent): void;
  /** Serialises the node (and descendants) for the REST API. */
  toTree(): CategoryTreeNode;
  /** Ids of this node and every descendant. */
  getAllIds(): number[];
}

// ---- Strategy -----------------------------------------------------------
export interface IRecommendationStrategy {
  readonly name: string;
  recommendArticles(user: User | null, limit: number): Article[];
}

// ---- Observer -----------------------------------------------------------
export interface IObserver {
  update(article: Article): void;
}

export interface ISubject {
  attach(observer: IObserver): void;
  detach(observer: IObserver): void;
  notifyObservers(article: Article): void;
}

// ---- Factory Method -----------------------------------------------------
export interface INotification {
  readonly channel: NotificationChannelEnum;
  send(recipient: string, message: string): void;
}

// ---- State --------------------------------------------------------------
export interface ISubscriptionState {
  canAccessPremiumContent(plan: SubscriptionPlan): boolean;
  canDisableAds(plan: SubscriptionPlan): boolean;
  getStateName(): string;
  handleExpiration(sub: Subscription): void;
  cancel(sub: Subscription): void;
}

// ---- Facade / Payment gateway -------------------------------------------
export interface IPaymentGateway {
  /** Charges the card and returns the gateway transaction id; throws when the card is declined. */
  charge(amount: number, cardData: CardDTO): string;
  /** Sends money to the card (author payout) and returns the gateway transaction id. */
  payout(amount: number, cardData: CardDTO): string;
}
