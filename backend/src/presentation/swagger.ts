import type { Express } from 'express';
import swaggerUi from 'swagger-ui-express';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Auth = 'none' | 'optional' | 'reader' | 'journalist' | 'admin';

interface Endpoint {
  m: Method;
  path: string;
  tag: string;
  summary: string;
  auth: Auth;
  /** Example / schema hint of the JSON body, as property -> type name. */
  body?: Record<string, string | Record<string, string>>;
  query?: Record<string, string>;
  status?: number;
}

const card = { cardNumber: 'string (4242424242424242 succeeds, 4000000000000002 is declined)', expiryMonth: 'integer', expiryYear: 'integer', cvv: 'string', cardHolder: 'string' };
const article = {
  title: 'string',
  summary: 'string',
  content: 'string',
  preset: 'STANDARD | BREAKING | PREMIUM (ArticleDirector preset)',
  isPremium: 'boolean',
  isBreaking: 'boolean',
  categoryId: 'integer (primary category)',
  secondaryCategoryIds: 'integer[]',
  tags: 'string[]',
  media: 'array of { url, type: IMAGE | VIDEO, caption }',
  status: 'DRAFT | PUBLISHED | ARCHIVED',
};

const endpoints: Endpoint[] = [
  // Auth
  { m: 'post', path: '/api/auth/register', tag: 'Auth', summary: 'Register a new READER account', auth: 'none', body: { email: 'string', password: 'string (min 8)', fullName: 'string' }, status: 201 },
  { m: 'post', path: '/api/auth/login', tag: 'Auth', summary: 'Sign in and receive a JWT', auth: 'none', body: { email: 'string', password: 'string' } },
  { m: 'get', path: '/api/auth/demo-accounts', tag: 'Auth', summary: 'Quick-login demo accounts with live role and subscription tier (disabled in production)', auth: 'none' },
  { m: 'get', path: '/api/auth/me', tag: 'Auth', summary: 'Current user with subscription summary', auth: 'reader' },
  // News
  { m: 'get', path: '/api/articles', tag: 'News & Articles', summary: 'Feed (Strategy + Composite filtering). Premium bodies are never included in lists.', auth: 'optional', query: { strategy: 'latest | popular | personalized', categoryId: 'integer (includes descendants)', tag: 'string', search: 'string', breaking: 'boolean', authorId: 'integer', from: 'date', to: 'date', page: 'integer', pageSize: 'integer' } },
  { m: 'get', path: '/api/articles/archive', tag: 'News & Articles', summary: 'Archived articles', auth: 'optional', query: { page: 'integer', size: 'integer' } },
  { m: 'get', path: '/api/articles/{id}', tag: 'News & Articles', summary: 'Article detail; premium text is truncated server-side (isPaywalled=true) without an eligible subscription', auth: 'optional' },
  { m: 'post', path: '/api/articles/{id}/interact', tag: 'News & Articles', summary: 'Toggle LIKE / DISLIKE / BOOKMARK', auth: 'reader', body: { type: 'LIKE | DISLIKE | BOOKMARK' } },
  { m: 'get', path: '/api/articles/{id}/comments', tag: 'News & Articles', summary: 'Comments of an article', auth: 'none' },
  { m: 'post', path: '/api/articles/{id}/comments', tag: 'News & Articles', summary: 'Post a comment', auth: 'reader', body: { text: 'string' }, status: 201 },
  { m: 'delete', path: '/api/comments/{id}', tag: 'News & Articles', summary: 'Delete own comment (admins: any comment)', auth: 'reader', status: 204 },
  { m: 'post', path: '/api/articles/{id}/report', tag: 'News & Articles', summary: 'Report an article for moderation', auth: 'reader', body: { reason: 'string' }, status: 201 },
  // Taxonomy
  { m: 'get', path: '/api/categories/tree', tag: 'Categories & Tags', summary: 'Category hierarchy (Composite pattern)', auth: 'none' },
  { m: 'get', path: '/api/categories', tag: 'Categories & Tags', summary: 'Flat category list', auth: 'none' },
  { m: 'get', path: '/api/tags', tag: 'Categories & Tags', summary: 'All tags', auth: 'none' },
  // Authors & notifications
  { m: 'get', path: '/api/authors/{id}', tag: 'Authors & Notifications', summary: 'Public journalist profile', auth: 'optional' },
  { m: 'post', path: '/api/authors/{id}/subscribe', tag: 'Authors & Notifications', summary: 'Toggle follow (Observer attach / detach)', auth: 'reader' },
  { m: 'get', path: '/api/notifications', tag: 'Authors & Notifications', summary: 'Notifications and unread count', auth: 'reader' },
  { m: 'patch', path: '/api/notifications/read-all', tag: 'Authors & Notifications', summary: 'Mark all notifications as read', auth: 'reader' },
  { m: 'patch', path: '/api/notifications/{id}/read', tag: 'Authors & Notifications', summary: 'Mark one notification as read', auth: 'reader' },
  { m: 'post', path: '/api/notifications/digest', tag: 'Authors & Notifications', summary: 'Generate and deliver the Daily Digest now (DailyDigestService)', auth: 'reader' },
  // Profile & subscriptions
  { m: 'get', path: '/api/profile', tag: 'Profile & Subscriptions', summary: 'Own profile, preferences and subscription', auth: 'reader' },
  { m: 'put', path: '/api/profile', tag: 'Profile & Subscriptions', summary: 'Update profile and notification toggles', auth: 'reader', body: { fullName: 'string', bio: 'string', avatarUrl: 'string', isEmailSubscribed: 'boolean', isPushEnabled: 'boolean', isDailyDigestEnabled: 'boolean', digestMode: 'SCHEDULED | ON_LOGIN | MANUAL', digestHour: 'integer 0-23', digestMinute: 'integer 0-59', timezone: 'IANA zone, e.g. Europe/Kyiv' } },
  { m: 'put', path: '/api/profile/preferences', tag: 'Profile & Subscriptions', summary: 'Replace favourite categories', auth: 'reader', body: { categoryIds: 'integer[]' } },
  { m: 'post', path: '/api/profile/request-journalist', tag: 'Profile & Subscriptions', summary: 'Apply for journalist verification (admin approval)', auth: 'reader', status: 201 },
  { m: 'get', path: '/api/profile/library', tag: 'Profile & Subscriptions', summary: 'Bookmarks, liked articles and reading history', auth: 'reader' },
  { m: 'get', path: '/api/subscriptions/plans', tag: 'Profile & Subscriptions', summary: 'Active subscription plans', auth: 'none' },
  { m: 'get', path: '/api/subscriptions/current', tag: 'Profile & Subscriptions', summary: 'Current subscription and State', auth: 'reader' },
  { m: 'get', path: '/api/subscriptions/offers', tag: 'Profile & Subscriptions', summary: 'Personal offers: 20% win-back discount for 14 days after a subscription expires, and the student verification status', auth: 'reader' },
  { m: 'post', path: '/api/subscriptions/student-verification', tag: 'Profile & Subscriptions', summary: 'Upload a student document (raw body: application/pdf, image/jpeg or image/png, max 5 MB; optional X-File-Name header) for admin review', auth: 'reader', status: 201 },
  { m: 'post', path: '/api/subscriptions/checkout', tag: 'Profile & Subscriptions', summary: 'Buy / upgrade a plan through PaymentFacade', auth: 'reader', body: { planId: 'integer', card }, status: 201 },
  { m: 'post', path: '/api/subscriptions/cancel', tag: 'Profile & Subscriptions', summary: 'Cancel the active subscription (CancelledState)', auth: 'reader' },
  { m: 'post', path: '/api/subscriptions/simulate-expire', tag: 'Profile & Subscriptions', summary: 'Simulate expiration (ExpiredState)', auth: 'reader' },
  // Journalist
  { m: 'get', path: '/api/journalist/articles', tag: 'Journalist Studio', summary: 'My articles with stats', auth: 'journalist', query: { status: 'DRAFT | PUBLISHED | ARCHIVED' } },
  { m: 'post', path: '/api/journalist/articles', tag: 'Journalist Studio', summary: 'Create an article (Builder + Director); publishing notifies followers', auth: 'journalist', body: article, status: 201 },
  { m: 'put', path: '/api/journalist/articles/{id}', tag: 'Journalist Studio', summary: 'Edit an own article', auth: 'journalist', body: article },
  { m: 'delete', path: '/api/journalist/articles/{id}', tag: 'Journalist Studio', summary: 'Delete an own article', auth: 'journalist', status: 204 },
  { m: 'get', path: '/api/journalist/earnings', tag: 'Journalist Studio', summary: 'Accumulated earnings and balance', auth: 'journalist' },
  { m: 'post', path: '/api/journalist/payout', tag: 'Journalist Studio', summary: 'Request a payout (PAYOUT transaction)', auth: 'journalist', body: { amount: 'number', card }, status: 201 },
  // Admin
  { m: 'get', path: '/api/admin/statistics', tag: 'Admin Console', summary: 'PlatformStatisticsDTO', auth: 'admin', query: { from: 'date', to: 'date' } },
  { m: 'get', path: '/api/admin/users', tag: 'Admin Console', summary: 'Search / filter / sort users', auth: 'admin', query: { q: 'string', role: 'READER | JOURNALIST | ADMIN', banned: 'boolean', sortBy: 'createdAt | email | role | fullName', order: 'asc | desc' } },
  { m: 'patch', path: '/api/admin/users/{id}/role', tag: 'Admin Console', summary: 'Promote / demote (approves journalist requests)', auth: 'admin', body: { role: 'READER | JOURNALIST | ADMIN' } },
  { m: 'patch', path: '/api/admin/users/{id}/ban', tag: 'Admin Console', summary: 'Ban / unban (toggle when "banned" is omitted)', auth: 'admin', body: { banned: 'boolean' } },
  { m: 'get', path: '/api/admin/journalist-requests', tag: 'Admin Console', summary: 'Pending journalist verification requests', auth: 'admin' },
  { m: 'post', path: '/api/admin/journalist-requests/{id}/approve', tag: 'Admin Console', summary: 'Approve a request: promotes the reader to JOURNALIST (path id = user id)', auth: 'admin' },
  { m: 'post', path: '/api/admin/journalist-requests/{id}/reject', tag: 'Admin Console', summary: 'Decline a request; the applicant is notified (path id = user id)', auth: 'admin' },
  { m: 'get', path: '/api/admin/reports', tag: 'Admin Console', summary: 'Moderation queue', auth: 'admin', query: { status: 'PENDING | RESOLVED | DISMISSED' } },
  { m: 'patch', path: '/api/admin/reports/{id}', tag: 'Admin Console', summary: 'Dismiss or resolve a report (optionally archive / delete the article)', auth: 'admin', body: { status: 'RESOLVED | DISMISSED', action: 'ARCHIVE | DELETE (only with RESOLVED)' } },
  { m: 'get', path: '/api/admin/comments', tag: 'Admin Console', summary: 'Recent comments for moderation', auth: 'admin' },
  { m: 'post', path: '/api/admin/categories', tag: 'Admin Console', summary: 'Create a category', auth: 'admin', body: { name: 'string', slug: 'string', parentId: 'integer | null' }, status: 201 },
  { m: 'patch', path: '/api/admin/categories/{id}', tag: 'Admin Console', summary: 'Edit / move a category', auth: 'admin', body: { name: 'string', slug: 'string', parentId: 'integer | null' } },
  { m: 'delete', path: '/api/admin/categories/{id}', tag: 'Admin Console', summary: 'Delete a category', auth: 'admin', status: 204 },
  { m: 'get', path: '/api/team', tag: 'Corporate Team', summary: 'My team: seats, members and open invitations (owner) or my membership', auth: 'reader' },
  { m: 'post', path: '/api/team/invitations', tag: 'Corporate Team', summary: 'Owner only: invite a person by e-mail (max seats from the plan, 10 for Corporate Team). Real e-mail for real addresses, console imitation for seeded test users', auth: 'reader', body: { email: 'string' }, status: 201 },
  { m: 'delete', path: '/api/team/invitations/{id}', tag: 'Corporate Team', summary: 'Owner only: cancel a pending invitation', auth: 'reader', status: 204 },
  { m: 'delete', path: '/api/team/members/{userId}', tag: 'Corporate Team', summary: 'Owner only: remove a member (their team access ends)', auth: 'reader', status: 204 },
  { m: 'get', path: '/api/team/my-invitations', tag: 'Corporate Team', summary: 'Open invitations addressed to my e-mail', auth: 'reader' },
  { m: 'get', path: '/api/team/invitations/{token}', tag: 'Corporate Team', summary: 'Invitation details (only for the invited address)', auth: 'reader' },
  { m: 'post', path: '/api/team/invitations/{token}/accept', tag: 'Corporate Team', summary: 'Accept: joins the team (replaces my own plan)', auth: 'reader' },
  { m: 'post', path: '/api/team/invitations/{token}/decline', tag: 'Corporate Team', summary: 'Decline the invitation', auth: 'reader', status: 204 },
  { m: 'patch', path: '/api/admin/users/{id}/subscription', tag: 'Admin Console', summary: 'Change a user\'s plan without payment (planId) or cancel it (planId: null); the user is notified', auth: 'admin', body: { planId: 'integer | null' } },
  { m: 'put', path: '/api/auth/password', tag: 'Auth', summary: 'Change my password (needs the current one; min. 8 characters)', auth: 'reader', body: { currentPassword: 'string', newPassword: 'string' } },
  { m: 'get', path: '/api/admin/student-verifications', tag: 'Admin Console', summary: 'Student verification requests', auth: 'admin', query: { status: 'PENDING | APPROVED | REJECTED' } },
  { m: 'get', path: '/api/admin/student-verifications/{id}/document', tag: 'Admin Console', summary: 'View the uploaded student document (private, admin only)', auth: 'admin' },
  { m: 'post', path: '/api/admin/student-verifications/{id}/approve', tag: 'Admin Console', summary: 'Approve a student document (unlocks the Student plan, notifies the student)', auth: 'admin' },
  { m: 'post', path: '/api/admin/student-verifications/{id}/reject', tag: 'Admin Console', summary: 'Reject a student document with a reason (notifies the student)', auth: 'admin', body: { reason: 'string' } },
  { m: 'get', path: '/api/admin/plans', tag: 'Admin Console', summary: 'All subscription plans (incl. inactive)', auth: 'admin' },
  { m: 'post', path: '/api/admin/plans', tag: 'Admin Console', summary: 'Create a plan', auth: 'admin', body: { name: 'string', planType: 'FREE | NO_ADS | PREMIUM | STUDENT | CORPORATE', price: 'number', durationDays: 'integer', maxSeats: 'integer', canAccessPremium: 'boolean', canDisableAds: 'boolean', isActive: 'boolean' }, status: 201 },
  { m: 'patch', path: '/api/admin/plans/{id}', tag: 'Admin Console', summary: 'Edit / toggle a plan', auth: 'admin', body: { name: 'string', price: 'number', isActive: 'boolean' } },
  { m: 'get', path: '/api/admin/ads', tag: 'Admin Console', summary: 'All advertisements (with format, stats and image URL)', auth: 'admin' },
  { m: 'post', path: '/api/admin/ads', tag: 'Admin Console', summary: 'Create an ad; the banner is uploaded as a base64 data URL (png/jpeg/gif/webp, max 2 MB)', auth: 'admin', body: { format: 'square | rectangular', imageData: 'data:image/png;base64,...', targetUrl: 'string (http/https)', description: 'string', endDate: 'date (optional)' }, status: 201 },
  { m: 'patch', path: '/api/admin/ads/{id}', tag: 'Admin Console', summary: 'Edit / pause an advertisement', auth: 'admin', body: { isActive: 'boolean' } },
  { m: 'delete', path: '/api/admin/ads/{id}', tag: 'Admin Console', summary: 'Delete an ad and its uploaded banner', auth: 'admin', status: 204 },
  { m: 'get', path: '/api/admin/transactions', tag: 'Admin Console', summary: 'Payment audit log', auth: 'admin' },
  // Ads
  { m: 'get', path: '/api/ads/active', tag: 'Ads', summary: 'Active banners (empty for ad-free subscribers)', auth: 'optional', query: { format: 'square | rectangular', placement: 'TOP_BANNER | SIDEBAR | IN_ARTICLE', categoryId: 'integer' } },
  { m: 'post', path: '/api/ads/{id}/click', tag: 'Ads', summary: 'Record a banner click', auth: 'none', status: 204 },
];

const ERRORS = {
  400: { description: 'Validation error' },
  401: { description: 'Authentication required' },
  403: { description: 'Forbidden / banned account' },
  404: { description: 'Not found' },
};

function buildSpec() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const e of endpoints) {
    const params: unknown[] = [];
    for (const name of e.path.match(/\{(\w+)\}/g) ?? []) {
      params.push({ name: name.slice(1, -1), in: 'path', required: true, schema: { type: 'integer' } });
    }
    for (const [name, hint] of Object.entries(e.query ?? {})) {
      params.push({ name, in: 'query', required: false, description: hint, schema: { type: 'string' } });
    }
    const op: Record<string, unknown> = {
      tags: [e.tag],
      summary: e.summary,
      parameters: params,
      responses: {
        [e.status ?? 200]: { description: 'Success' },
        ...(e.auth !== 'none' && e.auth !== 'optional' ? { 401: ERRORS[401], 403: ERRORS[403] } : {}),
        ...(e.body || params.length ? { 400: ERRORS[400] } : {}),
        ...(e.path.includes('{id}') ? { 404: ERRORS[404] } : {}),
      },
    };
    if (e.auth === 'optional') op.security = [{}, { bearerAuth: [] }];
    else if (e.auth !== 'none') {
      op.security = [{ bearerAuth: [] }];
      op.description = `Requires role: ${e.auth.toUpperCase()}`;
    }
    if (e.body) {
      op.requestBody = {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object', properties: Object.fromEntries(Object.entries(e.body).map(([k, v]) => [k, { description: typeof v === 'string' ? v : 'object', ...(typeof v === 'object' ? { type: 'object', example: v } : {}) }])) },
          },
        },
      };
    }
    (paths[e.path] ??= {})[e.m] = op;
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'News Platform System API',
      version: '1.0.0',
      description:
        'REST API of the online newspaper (Layered architecture + 7 GoF patterns). Sign in with POST /api/auth/login (e.g. alex.mercer@newsplatform.com / Password123!), then use "Authorize" with the returned token.',
    },
    servers: [{ url: '/' }],
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths,
  };
}

export function setupSwagger(app: Express): void {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(buildSpec(), { customSiteTitle: 'News Platform API' }));
}
