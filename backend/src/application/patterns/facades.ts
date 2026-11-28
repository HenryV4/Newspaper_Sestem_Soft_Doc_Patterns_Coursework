import type { CardDTO } from '../../domain/dto';
import type {
  Article,
  PaymentTransaction,
  Subscription,
  SubscriptionPlan,
  UpdateHandler,
  User,
} from '../../domain/entities';
import {
  ArticleStatusEnum,
  PaymentStatusEnum,
  SubscriptionStatusEnum,
  TransactionTypeEnum,
} from '../../domain/enums';
import { AppError, badRequest } from '../../domain/errors';
import type { IPaymentGateway } from '../../domain/patterns';
import type {
  IArticleRepository,
  IPaymentRepository,
  ISubscriptionRepository,
  IUserRepository,
} from '../../domain/repositories';
import { addDays, nowSql } from '../../domain/time';

const lastFour = (card: CardDTO): string => String(card?.cardNumber ?? '').replace(/\D/g, '').slice(-4).padStart(4, '0');

/**
 * Facade over the multi-step payment workflow:
 * card validation + charge (gateway) -> PaymentTransaction -> Subscription activation.
 */
export class PaymentFacade {
  constructor(
    private readonly paymentGateway: IPaymentGateway,
    private readonly payments: IPaymentRepository,
    private readonly subscriptions: ISubscriptionRepository,
  ) {}

  /** `amount` defaults to the plan price; pass a lower one for a discounted checkout. */
  processSubscriptionPayment(
    user: User,
    plan: SubscriptionPlan,
    cardData: CardDTO,
    amount: number = plan.price,
  ): PaymentTransaction {
    if (!plan.isActive) throw badRequest('This plan is no longer available');
    let gatewayId: string;
    try {
      gatewayId = this.paymentGateway.charge(amount, cardData);
    } catch (e) {
      // A declined charge is audited as FAILED; plain validation errors (400) are not charges.
      if (e instanceof AppError && e.status === 402) {
        this.payments.insert({
          userId: user.id,
          subscriptionId: null,
          type: TransactionTypeEnum.SUBSCRIPTION,
          amount,
          status: PaymentStatusEnum.FAILED,
          gatewayTransactionId: `gw_failed_${Date.now().toString(36)}`,
          lastFourDigits: lastFour(cardData),
        });
      }
      throw e;
    }

    for (const old of this.subscriptions.findActiveByUser(user.id)) {
      old.cancel();
      this.subscriptions.save(old);
    }
    const now = new Date();
    const sub = this.subscriptions.insert(
      user.id,
      plan.id,
      SubscriptionStatusEnum.ACTIVE,
      nowSql(now),
      addDays(now, plan.durationDays),
    );
    return this.payments.insert({
      userId: user.id,
      subscriptionId: sub.id,
      type: TransactionTypeEnum.SUBSCRIPTION,
      amount,
      status: PaymentStatusEnum.SUCCESS,
      gatewayTransactionId: gatewayId,
      lastFourDigits: lastFour(cardData),
    });
  }

  /** Activates a zero-price plan without touching the payment gateway. */
  activateFreePlan(user: User, plan: SubscriptionPlan): Subscription {
    for (const old of this.subscriptions.findActiveByUser(user.id)) {
      old.cancel();
      this.subscriptions.save(old);
    }
    const now = new Date();
    return this.subscriptions.insert(
      user.id,
      plan.id,
      SubscriptionStatusEnum.ACTIVE,
      nowSql(now),
      addDays(now, plan.durationDays),
    );
  }

  processPayout(user: User, amount: number, cardData: CardDTO): PaymentTransaction {
    let gatewayId: string;
    try {
      gatewayId = this.paymentGateway.payout(amount, cardData);
    } catch (e) {
      if (e instanceof AppError && e.status === 402) {
        this.payments.insert({
          userId: user.id,
          subscriptionId: null,
          type: TransactionTypeEnum.PAYOUT,
          amount,
          status: PaymentStatusEnum.FAILED,
          gatewayTransactionId: `gw_failed_${Date.now().toString(36)}`,
          lastFourDigits: lastFour(cardData),
        });
      }
      throw e;
    }
    return this.payments.insert({
      userId: user.id,
      subscriptionId: null,
      type: TransactionTypeEnum.PAYOUT,
      amount,
      status: PaymentStatusEnum.SUCCESS,
      gatewayTransactionId: gatewayId,
      lastFourDigits: lastFour(cardData),
    });
  }
}

/**
 * Facade over article persistence + publication side effects
 * (published_at stamping and Observer notification of the author's followers).
 */
export class ArticlePublishingFacade {
  constructor(
    private readonly articles: IArticleRepository,
    private readonly users: IUserRepository,
    private readonly onFollowerUpdate: UpdateHandler,
  ) {}

  save(article: Article): Article {
    const previous = article.id ? this.articles.findById(article.id) : null;
    const justPublished =
      article.status === ArticleStatusEnum.PUBLISHED && (!previous || previous.status === ArticleStatusEnum.DRAFT);
    if (article.status === ArticleStatusEnum.PUBLISHED && !article.publishedAt) article.publishedAt = nowSql();

    let saved: Article;
    if (previous) {
      this.articles.update(article);
      saved = this.articles.findById(article.id)!;
    } else {
      saved = this.articles.insert(article);
    }
    if (justPublished) this.notifyFollowers(saved);
    return saved;
  }

  private notifyFollowers(article: Article): void {
    const author = this.users.findById(article.authorId);
    if (!author) return;
    for (const follower of this.users.findSubscribersOf(author.id)) {
      follower.setUpdateHandler(this.onFollowerUpdate);
      author.attach(follower);
    }
    author.notifyObservers(article);
  }
}
