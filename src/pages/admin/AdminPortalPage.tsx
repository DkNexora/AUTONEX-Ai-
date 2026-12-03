import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  ExternalLink,
  FolderKanban,
  Image,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  Package,
  Percent,
  PlusCircle,
  Settings,
  ShoppingBag,
  Sun,
  TrendingUp,
  UserCog,
  Users,
  Video,
} from 'lucide-react';
import { Link, useRouter } from '../../lib/router.tsx';
import { useApp } from '../../context/AppContext.tsx';
import { convertInrToUsd, formatInr, formatUsd, getOrderDualPrices } from '../../lib/currency.ts';
import { readJsonSafe, resolveAssetUrl } from '../../lib/assetUrl.ts';
import type { AdminDashboardStats, ContactMessage } from '../../types.ts';
import { AdminProductsTab } from './AdminProductsTab.tsx';
import { AdminOrdersTab } from './AdminOrdersTab.tsx';
import { AdminCategoriesTab } from './AdminCategoriesTab.tsx';
import { AdminBannersTab, AdminOffersTab } from './AdminBannersAndOffersTab.tsx';
import {
  AdminProfileTab,
  AdminVideoBannerTab,
  AdminWhatsAppTab,
} from './AdminVideoAndWhatsAppTabs.tsx';
import { AdminCustomersTab, AdminSettingsTab } from './AdminCustomersAndSettingsTab.tsx';

type AdminTab =
  | 'dashboard'
  | 'products'
  | 'products_new'
  | 'categories'
  | 'orders'
  | 'customers'
  | 'offers'
  | 'banners'
  | 'video_banner'
  | 'whatsapp'
  | 'settings'
  | 'profile';

export function AdminPortalPage() {
  const { path, navigate } = useRouter();
  const {
    isAdminAuthenticated,
    adminAuthReady,
    adminMustChangePassword,
    adminNeedsFirstRunClaim,
    adminSessionError,
    refreshAdminSession,
    loginAdmin,
    claimAdmin,
    changeAdminPassword,
    resetAdminPasswordWithGoogle,
    signInWithGoogle,
    logoutCustomer,
    logoutAdmin,
    authFetch,
    settings,
    theme,
    toggleTheme,
  } = useApp();

  const cleanPath = path.replace(/\/+$/, '') || '/admin';

  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [newResetPassword, setNewResetPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [retryingSession, setRetryingSession] = useState(false);

  const [currentForcedPassword, setCurrentForcedPassword] = useState('');
  const [newForcedPassword, setNewForcedPassword] = useState('');
  const [confirmForcedPassword, setConfirmForcedPassword] = useState('');
  const [forcedChangeError, setForcedChangeError] = useState<string | null>(null);
  const [forcedChangeSubmitting, setForcedChangeSubmitting] = useState(false);

  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const needsFirstRunClaim = adminNeedsFirstRunClaim;
  const checkingAuthStatus = !adminAuthReady;

  const activeTab: AdminTab =
    cleanPath === '/admin/products/new'
      ? 'products_new'
      : cleanPath === '/admin/products'
        ? 'products'
        : cleanPath === '/admin/categories'
          ? 'categories'
          : cleanPath === '/admin/orders'
            ? 'orders'
            : cleanPath === '/admin/customers'
              ? 'customers'
              : cleanPath === '/admin/offers'
                ? 'offers'
                : cleanPath === '/admin/banners'
                  ? 'banners'
                  : cleanPath === '/admin/video-banner'
                    ? 'video_banner'
                    : cleanPath === '/admin/whatsapp'
                      ? 'whatsapp'
                      : cleanPath === '/admin/settings'
                        ? 'settings'
                        : cleanPath === '/admin/profile'
                          ? 'profile'
                          : 'dashboard';

  // Enforce strict route redirection between /admin/login and /admin/dashboard
  useEffect(() => {
    if (!adminAuthReady) return;
    if (!isAdminAuthenticated) {
      if (cleanPath !== '/admin/login') {
        navigate('/admin/login', { replace: true });
      }
    } else if (cleanPath === '/admin' || cleanPath === '/admin/login') {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [adminAuthReady, isAdminAuthenticated, cleanPath, navigate]);

  const loadDashboard = useCallback(async () => {
    if (!isAdminAuthenticated || adminMustChangePassword) return;
    setLoadingStats(true);
    setDashboardError(null);
    try {
      const [statsRes, msgRes] = await Promise.all([
        authFetch('/api/admin/dashboard', {}, true),
        authFetch('/api/admin/messages', {}, true),
      ]);
      if (statsRes.ok) {
        setStats(await statsRes.json());
      } else if (statsRes.status !== 401) {
        const errPayload = await readJsonSafe<{ error?: string }>(statsRes);
        setDashboardError(errPayload.error || 'Unable to load dashboard analytics.');
      }
      if (msgRes.ok) {
        const m = await msgRes.json();
        setMessages(Array.isArray(m) ? m : []);
      }
    } catch {
      setDashboardError('Network error while loading dashboard data. Please retry.');
    } finally {
      setLoadingStats(false);
    }
  }, [isAdminAuthenticated, adminMustChangePassword, authFetch]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    setAuthError(null);

    if (!adminEmail.trim() || !adminEmail.includes('@')) {
      setAuthError('Enter your authorized administrator email.');
      return;
    }

    if (needsFirstRunClaim) {
      if (adminPassword.length < 8) {
        setAuthError('Choose an admin password with at least 8 characters.');
        return;
      }
      if (adminPassword !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      if (needsFirstRunClaim) {
        await claimAdmin(adminEmail.trim(), adminPassword);
        await refreshAdminSession();
      } else {
        await loginAdmin(adminEmail.trim(), adminPassword);
      }
      setAdminPassword('');
      setConfirmPassword('');
      navigate('/admin/dashboard', { replace: true });
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authSubmitting) return;
    setAuthError(null);
    if (newResetPassword.length < 8) {
      setAuthError('New password must be at least 8 characters.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await resetAdminPasswordWithGoogle(newResetPassword);
      setNewResetPassword('');
      setShowForgotPassword(false);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleGoogleAdmin = async () => {
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser.role !== 'admin') {
        await logoutCustomer();
        setAuthError(
          'This Google account does not have administrator privileges. Sign in with an authorized admin account.'
        );
      } else {
        navigate('/admin/dashboard', { replace: true });
      }
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleAdminLogout = async () => {
    await logoutAdmin();
    navigate('/admin/login', { replace: true });
  };

  const handleForcedPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (forcedChangeSubmitting) return;
    setForcedChangeError(null);
    if (newForcedPassword.length < 8) {
      setForcedChangeError('New administrator password must be at least 8 characters.');
      return;
    }
    if (newForcedPassword !== confirmForcedPassword) {
      setForcedChangeError('New passwords do not match.');
      return;
    }
    setForcedChangeSubmitting(true);
    try {
      await changeAdminPassword(currentForcedPassword, newForcedPassword);
      setCurrentForcedPassword('');
      setNewForcedPassword('');
      setConfirmForcedPassword('');
    } catch (err: unknown) {
      setForcedChangeError(
        err instanceof Error ? err.message : 'Unable to update administrator password.'
      );
    } finally {
      setForcedChangeSubmitting(false);
    }
  };

  const ThemeToggleButton = (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500"
    >
      {theme === 'dark' ? (
        <>
          <Sun className="h-3.5 w-3.5 text-amber-400" />
          <span className="hidden sm:inline">Light</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-[#2563EB]" />
          <span className="hidden sm:inline">Dark</span>
        </>
      )}
    </button>
  );

  if (!adminAuthReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FF] px-4 py-12 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#2563EB] border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-600 dark:text-slate-300">
            Verifying Admin Session...
          </p>
        </div>
      </div>
    );
  }

  if (!isAdminAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FF] px-4 py-12 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <Link to="/" className="font-display text-base font-bold text-[#172554] dark:text-white">
              {settings.siteName}
            </Link>
            <div className="flex items-center gap-2">
              {ThemeToggleButton}
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-blue-400">
                <Lock className="h-3.5 w-3.5" />
                <span>Admin Panel</span>
              </span>
            </div>
          </div>

          <h1 className="mt-6 font-display text-2xl font-bold text-[#172554] dark:text-white">
            {checkingAuthStatus
              ? 'Checking Admin Session...'
              : showForgotPassword
                ? 'Reset Admin Password'
                : needsFirstRunClaim
                  ? 'First-Run Admin Setup'
                  : 'Admin Panel Login'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            {showForgotPassword
              ? 'Verify ownership using your authorized administrator Google account to set a new admin password.'
              : needsFirstRunClaim
                ? 'Configure your administrator email and initial password to lock the Admin Panel.'
                : 'Sign in with your administrator email and password to access the dashboard.'}
          </p>

          {(authError || adminSessionError) && (
            <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200">
              <span>{authError || adminSessionError}</span>
              {adminSessionError && !authError && (
                <button
                  type="button"
                  disabled={retryingSession}
                  onClick={async () => {
                    setRetryingSession(true);
                    try {
                      await refreshAdminSession();
                    } finally {
                      setRetryingSession(false);
                    }
                  }}
                  className="shrink-0 rounded-md border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60 dark:border-red-800 dark:bg-red-900/40 dark:text-red-200 dark:hover:bg-red-900/70"
                >
                  {retryingSession ? 'Retrying...' : 'Retry Connection'}
                </button>
              )}
            </div>
          )}

          {!checkingAuthStatus && showForgotPassword ? (
            <form onSubmit={handleForgotPasswordSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  New Admin Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  value={newResetPassword}
                  onChange={(e) => setNewResetPassword(e.target.value)}
                  placeholder="Enter new strong password"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={authSubmitting}
                className="btn-gradient w-full rounded-lg px-5 py-3 text-sm font-semibold disabled:opacity-60"
              >
                {authSubmitting
                  ? 'Verifying Google Account...'
                  : 'Verify Google & Reset Password'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForgotPassword(false);
                  setAuthError(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 hover:text-[#172554] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white"
              >
                Back to Admin Login
              </button>
            </form>
          ) : (
            !checkingAuthStatus && (
              <>
                <form onSubmit={handleAdminAuthSubmit} className="mt-6 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                      Admin Email
                    </label>
                    <input
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@autonexai.com"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                        {needsFirstRunClaim
                          ? 'Create Admin Password (min 8 chars)'
                          : 'Admin Password'}
                      </label>
                      {!needsFirstRunClaim && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowForgotPassword(true);
                            setAuthError(null);
                          }}
                          className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                        >
                          Forgot Password
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter administrator password"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>

                  {needsFirstRunClaim && (
                    <div>
                      <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                        Confirm Admin Password
                      </label>
                      <input
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="btn-gradient w-full rounded-lg px-5 py-3 text-sm font-semibold disabled:opacity-60"
                  >
                    {authSubmitting
                      ? 'Authenticating...'
                      : needsFirstRunClaim
                        ? 'Save Admin Credentials & Login'
                        : 'Login'}
                  </button>
                </form>

                <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span>or</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>

                <button
                  type="button"
                  onClick={handleGoogleAdmin}
                  disabled={authSubmitting}
                  className="flex w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500"
                >
                  Login with Authorized Admin Google Account
                </button>
              </>
            )
          )}

          <div className="mt-6 border-t border-slate-100 pt-4 text-center dark:border-slate-800">
            <Link
              to="/"
              className="text-xs font-semibold text-slate-500 hover:text-[#2563EB] dark:text-slate-400 dark:hover:text-blue-400"
            >
              Return to Storefront
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (adminMustChangePassword) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FF] px-4 py-12 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-base font-bold text-[#172554] dark:text-white">
              {settings.siteName}
            </span>
            <div className="flex items-center gap-2">
              {ThemeToggleButton}
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <Lock className="h-3.5 w-3.5" />
                <span>Password Update Required</span>
              </span>
            </div>
          </div>

          <h1 className="mt-6 font-display text-2xl font-bold text-[#172554] dark:text-white">
            Update Initial Admin Password
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            For security, you must set a new personal administrator password after your first login
            before accessing the Admin Dashboard.
          </p>

          {forcedChangeError && (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200">
              {forcedChangeError}
            </div>
          )}

          <form onSubmit={handleForcedPasswordChange} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentForcedPassword}
                onChange={(e) => setCurrentForcedPassword(e.target.value)}
                placeholder="Enter current password"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newForcedPassword}
                onChange={(e) => setNewForcedPassword(e.target.value)}
                placeholder="Choose a strong new password"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmForcedPassword}
                onChange={(e) => setConfirmForcedPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={forcedChangeSubmitting}
              className="btn-gradient w-full rounded-lg px-5 py-3 text-sm font-semibold disabled:opacity-60"
            >
              {forcedChangeSubmitting ? 'Updating Password...' : 'Save Password & Continue'}
            </button>
          </form>

          <button
            type="button"
            onClick={handleAdminLogout}
            className="mt-4 w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:text-red-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-red-400"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const navLinks: Array<{
    id: AdminTab;
    label: string;
    to: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: 'Dashboard', to: '/admin/dashboard', icon: LayoutDashboard },
    { id: 'products', label: 'Manage Products', to: '/admin/products', icon: Package },
    { id: 'products_new', label: 'Add New Product', to: '/admin/products/new', icon: PlusCircle },
    { id: 'categories', label: 'Manage Categories', to: '/admin/categories', icon: FolderKanban },
    { id: 'orders', label: 'Manage Orders', to: '/admin/orders', icon: ShoppingBag },
    { id: 'customers', label: 'Manage Customers', to: '/admin/customers', icon: Users },
    { id: 'offers', label: 'Manage Offers', to: '/admin/offers', icon: Percent },
    { id: 'banners', label: 'Banner Management', to: '/admin/banners', icon: Image },
    { id: 'video_banner', label: 'Video Banner Management', to: '/admin/video-banner', icon: Video },
    { id: 'whatsapp', label: 'WhatsApp Settings', to: '/admin/whatsapp', icon: MessageCircle },
    { id: 'settings', label: 'Website Settings', to: '/admin/settings', icon: Settings },
    { id: 'profile', label: 'Admin Profile', to: '/admin/profile', icon: UserCog },
  ];

  const maxOrdersChart = Math.max(
    1,
    ...(stats?.monthlyAnalytics?.map((m) => m.ordersCount) || [1])
  );
  const maxRevenueChart = Math.max(
    1,
    ...(stats?.monthlyAnalytics?.map((m) => m.revenue) || [1])
  );

  return (
    <div className="flex min-h-screen bg-[#F4F7FF] dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-6 dark:border-slate-800">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-white"
            style={{
              background: `linear-gradient(135deg, ${settings.primaryColor} 0%, ${settings.secondaryColor} 100%)`,
            }}
          >
            AX
          </span>
          <span className="font-display text-base font-bold text-[#172554] dark:text-white">
            {settings.siteName} Admin
          </span>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <Link
                key={item.id}
                to={item.to}
                className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-600 hover:bg-[#F4F7FF] hover:text-[#172554] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={handleAdminLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Logout</span>
          </button>
        </nav>

        <div className="border-t border-slate-200 p-4 dark:border-slate-800">
          <Link
            to="/"
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:text-slate-100 dark:hover:border-blue-500"
          >
            <span>View Storefront</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 sm:px-6 lg:px-8">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Admin Panel /{' '}
            <span className="font-semibold text-[#172554] dark:text-slate-100">
              {navLinks.find((n) => n.id === activeTab)?.label || 'Dashboard'}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            {ThemeToggleButton}
            <Link
              to="/"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:text-slate-100 dark:hover:border-blue-500"
            >
              Storefront
            </Link>
            <button
              type="button"
              onClick={handleAdminLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-300 lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Mobile / Tablet Admin Nav Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900 lg:hidden">
          {navLinks.map((item) => (
            <Link
              key={item.id}
              to={item.to}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold ${
                activeTab === item.id
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-[#F4F7FF] text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </div>

        <div className="flex-1 p-4 sm:p-6 lg:p-8">
          {activeTab === 'dashboard' && (
            <div className="space-y-8">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#172554] dark:text-white">
                  Admin Dashboard
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live database KPIs, monthly order and revenue trends, recent orders, customers,
                  and top products.
                </p>
              </div>

              {dashboardError && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
                  <span>{dashboardError}</span>
                  <button
                    type="button"
                    onClick={loadDashboard}
                    className="rounded-md bg-amber-900/10 px-3 py-1 font-semibold hover:bg-amber-900/20 dark:bg-amber-400/15"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* 7 Dashboard Statistics */}
              {loadingStats || !stats ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                    <div
                      key={i}
                      className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  <StatCard label="Total Products" value={String(stats.totalProducts)} />
                  <StatCard label="Total Orders" value={String(stats.totalOrders)} />
                  <StatCard label="Total Customers" value={String(stats.totalCustomers)} />
                  <StatCard
                    label="Pending Orders"
                    value={String(stats.pendingOrders)}
                    accent="text-amber-700 dark:text-amber-400"
                  />
                  <StatCard
                    label="Confirmed Orders"
                    value={String(stats.confirmedOrders)}
                    accent="text-[#2563EB] dark:text-blue-400"
                  />
                  <StatCard
                    label="Completed Orders"
                    value={String(stats.completedOrders)}
                    accent="text-emerald-700 dark:text-emerald-400"
                  />
                  <StatCard
                    label="Total Revenue"
                    value={`₹${stats.totalRevenue.toLocaleString('en-IN')}`}
                    accent="text-[#7C3AED] dark:text-violet-400"
                    className="col-span-2 sm:col-span-1 lg:col-span-2"
                  />
                </div>
              )}

              {/* Graphical Analytics */}
              {stats && (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
                          Monthly Orders Chart
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Orders placed across the last 6 months
                        </p>
                      </div>
                      <BarChart3 className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                    </div>
                    <div className="mt-6 flex h-44 items-end gap-3 border-b border-slate-100 pb-2 dark:border-slate-800">
                      {stats.monthlyAnalytics.map((m) => {
                        const pct = Math.max(6, Math.round((m.ordersCount / maxOrdersChart) * 100));
                        return (
                          <div key={m.key} className="flex flex-1 flex-col items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#172554] dark:text-slate-200">
                              {m.ordersCount}
                            </span>
                            <div className="flex h-32 w-full items-end justify-center">
                              <div
                                className="w-full max-w-[38px] rounded-t-md bg-gradient-to-t from-[#2563EB] to-[#06B6D4] transition-all"
                                style={{ height: `${m.ordersCount === 0 ? 4 : pct}%` }}
                                title={`${m.label}: ${m.ordersCount} orders`}
                              />
                            </div>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {m.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
                          Revenue Chart
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Recorded payments (₹) across the last 6 months
                        </p>
                      </div>
                      <TrendingUp className="h-4 w-4 text-[#7C3AED] dark:text-violet-400" />
                    </div>
                    <div className="mt-6 flex h-44 items-end gap-3 border-b border-slate-100 pb-2 dark:border-slate-800">
                      {stats.monthlyAnalytics.map((m) => {
                        const pct = Math.max(6, Math.round((m.revenue / maxRevenueChart) * 100));
                        return (
                          <div key={m.key} className="flex flex-1 flex-col items-center gap-2">
                            <span className="font-mono text-[10px] font-semibold tabular-nums text-[#7C3AED] dark:text-violet-400">
                              ₹{m.revenue.toLocaleString('en-IN')}
                            </span>
                            <div className="flex h-32 w-full items-end justify-center">
                              <div
                                className="w-full max-w-[38px] rounded-t-md bg-gradient-to-t from-[#7C3AED] to-[#2563EB] transition-all"
                                style={{ height: `${m.revenue === 0 ? 4 : pct}%` }}
                                title={`${m.label}: ₹${m.revenue.toLocaleString('en-IN')}`}
                              />
                            </div>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {m.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Recent Orders & Popular Products */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
                      Recent Orders
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('/admin/orders')}
                      className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                    >
                      Manage Orders
                    </button>
                  </div>

                  {!stats || stats.recentOrders.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No customer orders recorded yet.
                    </p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <tr>
                            <th className="py-2 font-semibold">Order ID</th>
                            <th className="py-2 font-semibold">Customer</th>
                            <th className="py-2 font-semibold">Product</th>
                            <th className="py-2 text-right font-semibold">Amount</th>
                            <th className="py-2 text-right font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {stats.recentOrders.map((o) => {
                            const dual = getOrderDualPrices(o, settings.usdToInrRate);
                            return (
                              <tr key={o.id}>
                                <td className="py-2.5 font-mono font-semibold text-[#2563EB] dark:text-blue-400">
                                  {o.orderNumber}
                                </td>
                                <td className="py-2.5 text-[#172554] dark:text-slate-100">
                                  {o.fullName}
                                </td>
                                <td className="max-w-[160px] truncate py-2.5 text-slate-600 dark:text-slate-300">
                                  {o.productTitle}
                                </td>
                                <td className="py-2.5 text-right font-mono tabular-nums dark:text-slate-200">
                                  {formatUsd(dual.usd)} / {formatInr(dual.inr)}
                                </td>
                                <td className="py-2.5 text-right font-semibold text-slate-700 dark:text-slate-300">
                                  {o.status}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
                      Popular Products
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('/admin/products')}
                      className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                    >
                      Manage Products
                    </button>
                  </div>
                  {!stats || stats.popularProducts.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No product order activity yet.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {stats.popularProducts.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center gap-3 rounded-lg border border-slate-100 bg-[#F4F7FF] p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                        >
                          <img
                            src={resolveAssetUrl(p.imageUrl)}
                            alt={p.title}
                            referrerPolicy="no-referrer"
                            className="h-10 w-12 shrink-0 rounded border border-slate-200 object-cover dark:border-slate-700"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold text-[#172554] dark:text-slate-100">
                              {p.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {formatUsd(
                                p.priceUsd ?? convertInrToUsd(p.price, settings.usdToInrRate)
                              )}{' '}
                              / {formatInr(p.price)} · {p.category}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="font-mono font-semibold tabular-nums text-[#2563EB] dark:text-blue-400">
                              {p.orderCount} orders
                            </div>
                            <div className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                              ₹{p.revenue.toLocaleString('en-IN')}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Latest Customers & Contact Inquiries */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
                      Latest Customers
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate('/admin/customers')}
                      className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                    >
                      View All Customers
                    </button>
                  </div>
                  {!stats || stats.latestCustomers.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No registered customers yet.
                    </p>
                  ) : (
                    <div className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                      {stats.latestCustomers.map((c) => (
                        <div key={c.id} className="flex items-center justify-between py-2.5">
                          <div>
                            <div className="font-semibold text-[#172554] dark:text-slate-100">
                              {c.fullName || 'Customer'}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {c.email}
                            </div>
                          </div>
                          <div className="text-right font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {c.city || c.mobileNumber || 'Active'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                    <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
                      Contact Inquiries ({messages.length})
                    </h2>
                  </div>
                  {messages.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No contact messages received yet.
                    </p>
                  ) : (
                    <div className="mt-4 max-h-64 space-y-3 overflow-y-auto">
                      {messages.map((m) => (
                        <div
                          key={m.id}
                          className="rounded-lg border border-slate-100 bg-[#F4F7FF] p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                        >
                          <div className="flex items-center justify-between font-semibold text-[#172554] dark:text-slate-100">
                            <span>{m.name}</span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {m.email}
                            </span>
                          </div>
                          <div className="mt-1 font-medium text-[#2563EB] dark:text-blue-400">
                            {m.subject}
                          </div>
                          <p className="mt-1 text-slate-600 dark:text-slate-300">{m.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'products' && <AdminProductsTab defaultOpenNew={false} />}
          {activeTab === 'products_new' && <AdminProductsTab defaultOpenNew={true} />}
          {activeTab === 'categories' && <AdminCategoriesTab />}
          {activeTab === 'orders' && <AdminOrdersTab onStatsChange={loadDashboard} />}
          {activeTab === 'customers' && <AdminCustomersTab />}
          {activeTab === 'offers' && <AdminOffersTab />}
          {activeTab === 'banners' && <AdminBannersTab />}
          {activeTab === 'video_banner' && <AdminVideoBannerTab />}
          {activeTab === 'whatsapp' && <AdminWhatsAppTab />}
          {activeTab === 'settings' && <AdminSettingsTab />}
          {activeTab === 'profile' && <AdminProfileTab />}
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  accent = 'text-[#172554] dark:text-white',
  className = '',
}: {
  label: string;
  value: string;
  accent?: string;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`mt-2 font-display text-2xl font-bold tabular-nums ${accent}`}>{value}</div>
    </div>
  );
}
