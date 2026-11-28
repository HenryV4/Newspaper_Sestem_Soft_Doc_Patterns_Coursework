import type { User } from '../domain/entities';
import type { ViewerContext } from '../application/viewer';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Authenticated user (absent for guests). */
      user?: User;
      /** Subscription-aware view context, always present after the auth middlewares ran. */
      viewer?: ViewerContext;
    }
  }
}

export {};
