import type { User } from '../domain/entities';

/** Who is looking at the content, and what their subscription lets them see. */
export interface ViewerContext {
  user: User | null;
  canAccessPremium: boolean;
  canDisableAds: boolean;
}

export const GUEST_VIEWER: ViewerContext = { user: null, canAccessPremium: false, canDisableAds: false };
