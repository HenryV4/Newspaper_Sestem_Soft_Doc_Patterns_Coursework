import { ArticleBuilder, ArticleDirector } from './application/patterns/builder';
import { ArticlePublishingFacade, PaymentFacade } from './application/patterns/facades';
import { EmailNotificationFactory, PushNotificationFactory } from './application/patterns/notification';
import { stateFromStatus } from './application/patterns/state';
import { LatestNewsStrategy, PersonalizedFeedStrategy, PopularNewsStrategy } from './application/patterns/strategy';
import { AdminDashboardService } from './application/services/AdminDashboardService';
import { AdService } from './application/services/AdService';
import { ArticleAssembler } from './application/services/ArticleAssembler';
import { ArticleService } from './application/services/ArticleService';
import { AuthService } from './application/services/AuthService';
import { CategoryService } from './application/services/CategoryService';
import { DailyDigestService } from './application/services/DailyDigestService';
import { JournalistService } from './application/services/JournalistService';
import { NewsFeedService } from './application/services/NewsFeedService';
import { NotificationService } from './application/services/NotificationService';
import { ProfileService } from './application/services/ProfileService';
import { SubscriptionService } from './application/services/SubscriptionService';
import { NotificationChannelEnum } from './domain/enums';
import { config } from './infrastructure/config';
import { DatabaseConnection } from './infrastructure/database';
import { LocalImageStorage } from './infrastructure/ImageStorage';
import { LocalDocumentStorage } from './infrastructure/DocumentStorage';
import { LocalMediaStorage } from './infrastructure/MediaStorage';
import { SqliteStudentVerificationRepository } from './infrastructure/repositories/StudentVerificationRepository';
import { SqliteTeamRepository } from './infrastructure/repositories/TeamRepository';
import { TeamService } from './application/services/TeamService';
import { StudentVerificationService } from './application/services/StudentVerificationService';
import { SimulatedPaymentGateway } from './infrastructure/PaymentGateway';
import { SqliteAdRepository } from './infrastructure/repositories/AdRepository';
import { SqliteArticleRepository } from './infrastructure/repositories/ArticleRepository';
import { SqliteCategoryRepository } from './infrastructure/repositories/CategoryRepository';
import { SqliteCommentRepository } from './infrastructure/repositories/CommentRepository';
import { SqliteInteractionRepository } from './infrastructure/repositories/InteractionRepository';
import { SqliteNotificationRepository } from './infrastructure/repositories/NotificationRepository';
import { SqlitePaymentRepository } from './infrastructure/repositories/PaymentRepository';
import { SqliteReportRepository } from './infrastructure/repositories/ReportRepository';
import { SqliteStatisticsRepository } from './infrastructure/repositories/StatisticsRepository';
import { SqliteSubscriptionRepository } from './infrastructure/repositories/SubscriptionRepository';
import { SqliteUserRepository } from './infrastructure/repositories/UserRepository';

/** Composition root: wires repositories, patterns and services together. */
export function createContainer() {
  const db = DatabaseConnection.get();

  // Repositories
  const userRepo = new SqliteUserRepository(db);
  const articleRepo = new SqliteArticleRepository(db);
  const categoryRepo = new SqliteCategoryRepository(db);
  const interactionRepo = new SqliteInteractionRepository(db);
  const commentRepo = new SqliteCommentRepository(db);
  const subscriptionRepo = new SqliteSubscriptionRepository(db, stateFromStatus);
  const paymentRepo = new SqlitePaymentRepository(db);
  const notificationRepo = new SqliteNotificationRepository(db);
  const adRepo = new SqliteAdRepository(db);
  const reportRepo = new SqliteReportRepository(db);
  const statsRepo = new SqliteStatisticsRepository(db);
  const studentRepo = new SqliteStudentVerificationRepository(db);
  const teamRepo = new SqliteTeamRepository(db);

  // Patterns
  const gateway = new SimulatedPaymentGateway();
  const paymentFacade = new PaymentFacade(gateway, paymentRepo, subscriptionRepo);
  const emailFactory = new EmailNotificationFactory(config.smtp);
  const pushFactory = new PushNotificationFactory();
  const latest = new LatestNewsStrategy(articleRepo);
  const popular = new PopularNewsStrategy(articleRepo);
  const personalized = new PersonalizedFeedStrategy(articleRepo, categoryRepo, interactionRepo, popular);

  // Services
  const subscriptionService = new SubscriptionService(subscriptionRepo, paymentFacade, articleRepo, userRepo, studentRepo, teamRepo);
  const notificationService = new NotificationService(notificationRepo, userRepo, {
    [NotificationChannelEnum.EMAIL]: emailFactory,
    [NotificationChannelEnum.PUSH]: pushFactory,
  }, config.appUrl);
  const publishingFacade = new ArticlePublishingFacade(articleRepo, userRepo, notificationService.onArticlePublished);
  const assembler = new ArticleAssembler(articleRepo, userRepo, categoryRepo, interactionRepo);
  const categoryService = new CategoryService(categoryRepo, articleRepo);
  const newsFeedService = new NewsFeedService(
    { latest, popular, personalized },
    articleRepo,
    userRepo,
    categoryService,
    assembler,
  );
  const authService = new AuthService(userRepo, subscriptionService, {
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
  });

  return {
    authService,
    subscriptionService,
    notificationService,
    categoryService,
    newsFeedService,
    assembler,
    articleService: new ArticleService(articleRepo, interactionRepo, commentRepo, reportRepo, userRepo, assembler),
    profileService: new ProfileService(
      userRepo,
      categoryRepo,
      interactionRepo,
      articleRepo,
      notificationRepo,
      subscriptionService,
      assembler,
    ),
    dailyDigestService: new DailyDigestService(userRepo, newsFeedService, notificationService, emailFactory),
    journalistService: new JournalistService(
      articleRepo,
      userRepo,
      categoryRepo,
      paymentRepo,
      statsRepo,
      new ArticleBuilder(),
      new ArticleDirector(),
      publishingFacade,
      paymentFacade,
      assembler,
      subscriptionService,
    ),
    adminService: new AdminDashboardService(
      userRepo,
      articleRepo,
      reportRepo,
      commentRepo,
      paymentRepo,
      statsRepo,
      subscriptionRepo,
      notificationRepo,
      subscriptionService,
      notificationService,
    ),
    adService: new AdService(adRepo, categoryService, new LocalImageStorage(config.uploadDir, config.maxImageBytes)),
    studentVerificationService: new StudentVerificationService(
      studentRepo,
      userRepo,
      new LocalDocumentStorage(config.privateDocDir, config.maxDocumentBytes),
      notificationService,
    ),
    teamService: new TeamService(
      teamRepo,
      subscriptionService,
      subscriptionRepo,
      userRepo,
      notificationRepo,
      notificationService,
      emailFactory,
      config.appUrl,
    ),
    mediaStorage: new LocalMediaStorage(config.uploadDir, config.maxMediaImageBytes, config.maxMediaVideoBytes),
    tags: () => articleRepo.allTags(),
  };
}

export type Container = ReturnType<typeof createContainer>;
