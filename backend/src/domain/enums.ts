export enum RoleEnum {
  GUEST = 'GUEST',
  READER = 'READER',
  JOURNALIST = 'JOURNALIST',
  ADMIN = 'ADMIN',
}

export enum ArticleStatusEnum {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  ARCHIVED = 'ARCHIVED',
}

export enum PaymentStatusEnum {
  PENDING = 'PENDING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
}

export enum PlanTypeEnum {
  FREE = 'FREE',
  NO_ADS = 'NO_ADS',
  PREMIUM = 'PREMIUM',
  STUDENT = 'STUDENT',
  CORPORATE = 'CORPORATE',
}

export enum InteractionTypeEnum {
  LIKE = 'LIKE',
  DISLIKE = 'DISLIKE',
  BOOKMARK = 'BOOKMARK',
}

export enum SubscriptionStatusEnum {
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
}

export enum TransactionTypeEnum {
  SUBSCRIPTION = 'SUBSCRIPTION',
  PAYOUT = 'PAYOUT',
}

export enum NotificationChannelEnum {
  EMAIL = 'EMAIL',
  PUSH = 'PUSH',
}

export enum MediaTypeEnum {
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
}

export enum AdPlacementEnum {
  TOP_BANNER = 'TOP_BANNER',
  SIDEBAR = 'SIDEBAR',
  IN_ARTICLE = 'IN_ARTICLE',
}

export enum ReportStatusEnum {
  PENDING = 'PENDING',
  RESOLVED = 'RESOLVED',
  DISMISSED = 'DISMISSED',
}
