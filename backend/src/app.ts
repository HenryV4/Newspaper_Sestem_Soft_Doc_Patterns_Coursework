import cors from 'cors';
import express, { type Express } from 'express';
import { createContainer } from './container';
import { config } from './infrastructure/config';
import { errorHandler, notFoundHandler } from './presentation/errorHandler';
import { createAuthMiddlewares } from './presentation/middleware';
import { accountRoutes } from './presentation/routes/accountRoutes';
import { adminRoutes } from './presentation/routes/adminRoutes';
import { authRoutes } from './presentation/routes/authRoutes';
import { contentRoutes } from './presentation/routes/contentRoutes';
import { journalistRoutes } from './presentation/routes/journalistRoutes';
import { socialRoutes } from './presentation/routes/socialRoutes';
import { teamRoutes } from './presentation/routes/teamRoutes';
import { setupSwagger } from './presentation/swagger';

/** Builds the Express app. The database must already be initialised. */
export function createApp(): Express {
  const container = createContainer();
  const mw = createAuthMiddlewares(container);
  const app = express();
  app.locals.container = container; // lets server.ts start the digest scheduler

  app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',') }));
  app.use(express.json({ limit: '4mb' })); // ad banners arrive as base64 data URLs (max 2 MB decoded)
  app.use(
    '/uploads',
    express.static(config.uploadDir, {
      index: false,
      dotfiles: 'deny',
      maxAge: '7d',
      setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
    }),
  );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes(container, mw));
  app.use('/api/journalist', journalistRoutes(container, mw));
  app.use('/api/admin', adminRoutes(container, mw));
  app.use('/api', contentRoutes(container, mw));
  app.use('/api', socialRoutes(container, mw));
  app.use('/api/team', teamRoutes(container, mw));
  app.use('/api', accountRoutes(container, mw));
  setupSwagger(app);

  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}
