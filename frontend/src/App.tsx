import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthModal } from './components/AuthModal';
import { BreakingTicker } from './components/BreakingTicker';
import { Navbar } from './components/Navbar';
import { EmptyState, Spinner } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/Toast';
import { AdminPage } from './pages/AdminPage';
import { ArticlePage } from './pages/ArticlePage';
import { AuthorPage } from './pages/AuthorPage';
import { HomePage } from './pages/HomePage';
import { TeamInvitePage } from './pages/TeamInvitePage';
import { ProfilePage } from './pages/ProfilePage';
import { StudioPage } from './pages/StudioPage';
import type { Role } from './api/types';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** Route guard: sends guests to sign in and rejects the wrong role. */
function RequireRole({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading, openAuth } = useAuth();
  useEffect(() => {
    if (!loading && !user) openAuth('login');
  }, [loading, user, openAuth]);

  if (loading) return <Spinner />;
  if (!user) return <EmptyState title="Sign in required" hint="Please sign in to open this page." />;
  if (roles && !roles.includes(user.role)) {
    return (
      <EmptyState
        title="Access denied"
        hint={`This area is only available to: ${roles.join(', ')}.`}
        action={<Link to="/" className="btn btn-outline">Back to the news</Link>}
      />
    );
  }
  return <>{children}</>;
}

function Layout() {
  const { sessionNotice } = useAuth();
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <BreakingTicker />
      {sessionNotice && <p className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900">{sessionNotice}</p>}
      <main className="mx-auto w-full max-w-[1560px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
      <footer className="border-t border-stone-200 bg-white py-6 text-center text-xs text-stone-500">
        The Daily Platform — Newspaper System coursework (Variant 10) · API docs at{' '}
        <a className="font-semibold text-brand-600 hover:underline" href="/api-docs" target="_blank" rel="noreferrer">/api-docs</a>
      </footer>
      <AuthModal />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ScrollToTop />
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="article/:id" element={<ArticlePage />} />
              <Route path="author/:id" element={<AuthorPage />} />
              <Route path="team/invite/:token" element={<RequireRole><TeamInvitePage /></RequireRole>} />
              <Route path="profile" element={<RequireRole><ProfilePage /></RequireRole>} />
              <Route path="studio" element={<RequireRole roles={['JOURNALIST']}><StudioPage /></RequireRole>} />
              <Route path="admin" element={<RequireRole roles={['ADMIN']}><AdminPage /></RequireRole>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
