import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, AUTH_EXPIRED_EVENT, TOKEN_KEY } from '../api/client';
import type { Role, SubscriptionSummary, UserSummary } from '../api/types';

export type AuthMode = 'login' | 'register';

interface AuthState {
  user: UserSummary | null;
  subscription: SubscriptionSummary | null;
  loading: boolean;
  /** Bumps whenever identity or subscription changes, so data hooks can refetch. */
  version: number;
  isAdFree: boolean;
  canReadPremium: boolean;
  authModal: AuthMode | null;
  sessionNotice: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string) => Promise<void>;
  logout: () => void;
  refresh: () => Promise<void>;
  setSubscription: (s: SubscriptionSummary) => void;
  openAuth: (mode?: AuthMode) => void;
  closeAuth: () => void;
  hasRole: (...roles: Role[]) => boolean;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [subscription, setSub] = useState<SubscriptionSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(!!localStorage.getItem(TOKEN_KEY));
  const [version, setVersion] = useState(0);
  const [authModal, setAuthModal] = useState<AuthMode | null>(null);
  const [sessionNotice, setNotice] = useState<string | null>(null);

  const clear = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    setSub(null);
    setVersion((v) => v + 1);
  }, []);

  const refresh = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      setUser(null);
      setSub(null);
      return;
    }
    try {
      const { subscription: sub, ...u } = await api.me();
      setUser(u);
      setSub(sub);
    } catch {
      /* the response interceptor already cleared an invalid session */
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  useEffect(() => {
    const onExpired = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setNotice(/banned/i.test(detail) ? 'Your account has been banned.' : 'Your session expired. Please sign in again.');
      setUser(null);
      setSub(null);
      setVersion((v) => v + 1);
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  const finish = useCallback((token: string, u: UserSummary, s: SubscriptionSummary) => {
    localStorage.setItem(TOKEN_KEY, token);
    setNotice(null);
    setUser(u);
    setSub(s);
    setVersion((v) => v + 1);
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      user,
      subscription,
      loading,
      version,
      isAdFree: !!subscription?.canDisableAds || user?.role === 'ADMIN',
      canReadPremium: !!subscription?.canAccessPremium || user?.role === 'ADMIN',
      authModal,
      sessionNotice,
      login: async (email, password) => {
        const r = await api.login(email, password);
        finish(r.token, r.user, r.subscription);
      },
      register: async (email, password, fullName) => {
        const r = await api.register(email, password, fullName);
        finish(r.token, r.user, r.subscription);
      },
      logout: clear,
      refresh,
      setSubscription: (s) => {
        setSub(s);
        setVersion((v) => v + 1);
      },
      openAuth: (mode = 'login') => setAuthModal(mode),
      closeAuth: () => setAuthModal(null),
      hasRole: (...roles) => !!user && roles.includes(user.role),
    }),
    [user, subscription, loading, version, authModal, sessionNotice, finish, clear, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
