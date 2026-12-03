import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Home,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Menu,
  MessageCircle,
  Moon,
  PackageCheck,
  Sun,
  User,
  X,
} from 'lucide-react';
import { Link, useRouter } from '../lib/router.tsx';
import { useApp } from '../context/AppContext.tsx';
import { resolveAssetUrl } from '../lib/assetUrl.ts';

export function Layout({ children }: { children: React.ReactNode }) {
  const { path } = useRouter();
  const {
    settings,
    user,
    isAdminAuthenticated,
    monthlyOffers,
    toasts,
    dismissToast,
    theme,
    toggleTheme,
  } = useApp();
  const [promoDismissed, setPromoDismissed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [settings.logoUrl]);

  const isAdminRoute = path.startsWith('/admin');
  const activeOffer = monthlyOffers[0];
  const digits = settings.whatsappNumber.replace(/\D/g, '') || '918908390970';
  const waNumber = digits.length === 10 ? `91${digits}` : digits;
  const supportWaUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(
    `Hello ${settings.siteName}, I have a question regarding your digital products.`
  )}`;

  if (isAdminRoute) {
    return (
      <div className="min-h-screen bg-[#F4F7FF] text-[#172554] dark:bg-slate-950 dark:text-slate-100">
        {children}
        <ToastOverlay toasts={toasts} dismissToast={dismissToast} />
      </div>
    );
  }

  const navItems = [
    { label: 'HOME', to: '/' },
    { label: 'PRODUCTS', to: '/products' },
    { label: 'OFFERS', to: '/offers' },
    { label: 'ABOUT', to: '/about' },
    { label: 'CONTACT', to: '/contact' },
  ];

  const adminDashboardTarget = isAdminAuthenticated ? '/admin/dashboard' : '/admin/login';

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F7FF] pb-16 text-[#172554] dark:bg-slate-950 dark:text-slate-100 md:pb-0">
      {/* Slim Dismissible Top Offer Bar (Desktop only so mobile sticky height stays <=15%) */}
      {settings.showPromoBanner && activeOffer && !promoDismissed && (
        <div
          className="hidden h-9 items-center justify-center gap-3 px-4 text-xs font-medium text-white md:flex"
          style={{
            background: `linear-gradient(90deg, ${settings.primaryColor} 0%, ${settings.secondaryColor} 100%)`,
          }}
        >
          <span className="truncate">
            {activeOffer.title} — Save {activeOffer.discountPercentage}% across eligible digital products
          </span>
          <Link
            to="/offers"
            className="shrink-0 whitespace-nowrap font-semibold underline underline-offset-2 hover:opacity-90"
          >
            Explore Offers
          </Link>
          <button
            type="button"
            onClick={() => setPromoDismissed(true)}
            aria-label="Dismiss promotional announcement"
            className="ml-2 rounded p-0.5 hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Navigation Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-1.5 px-2.5 sm:gap-3 sm:px-6 md:h-16 md:gap-4 lg:px-8">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-display text-xs font-bold tracking-tight text-[#172554] dark:text-white sm:gap-2 sm:text-base lg:text-lg"
          >
            {settings.logoUrl && !logoFailed ? (
              <img
                src={resolveAssetUrl(settings.logoUrl)}
                alt={settings.siteName}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="h-6 w-6 rounded-md object-contain sm:h-7 sm:w-7"
              />
            ) : (
              <span
                className="flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white sm:h-7 sm:w-7 sm:text-xs"
                style={{
                  background: `linear-gradient(135deg, ${settings.primaryColor} 0%, ${settings.secondaryColor} 100%)`,
                }}
              >
                AX
              </span>
            )}
            <span>{settings.siteName}</span>
          </Link>

          {/* Zone 2: Desktop Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 md:flex lg:gap-4 xl:gap-5 lg:text-[13px]"
          >
            {navItems.map((item) => {
              const active = path === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`shrink-0 whitespace-nowrap py-1 tracking-wide transition-colors ${
                    active
                      ? 'border-b-2 border-[#2563EB] font-bold text-[#2563EB] dark:border-blue-400 dark:text-blue-400'
                      : 'hover:text-[#172554] dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}

            <Link
              to="/admin/login"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-gradient-to-r from-[#2563EB] to-[#7C3AED] px-3 py-1.5 text-[11px] font-bold tracking-wide text-white shadow-sm transition-all hover:opacity-95 hover:shadow lg:text-xs"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>ADMIN PANEL</span>
            </Link>
          </nav>

          {/* Zone 3: Theme toggle + Mobile ADMIN PANEL + ADMIN DASHBOARD + Sign In + Hamburger */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="hidden sm:inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-1.5 lg:p-2 text-[#172554] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-[#2563EB]" />
              )}
            </button>

            <Link
              to="/admin/login"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-gradient-to-r from-[#2563EB] to-[#7C3AED] px-1.5 py-1 text-[10px] font-bold tracking-tight text-white shadow-sm sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs sm:tracking-wide md:hidden"
            >
              <Lock className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" />
              <span>ADMIN PANEL</span>
            </Link>

            <Link
              to={adminDashboardTarget}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-gradient-to-r from-[#7C3AED] to-[#2563EB] px-1.5 py-1 text-[10px] font-bold tracking-tight text-white shadow-sm transition-all hover:opacity-95 hover:shadow sm:gap-1.5 sm:rounded-lg sm:px-3 sm:py-1.5 sm:text-[11px] sm:tracking-wide lg:py-2 lg:text-xs"
            >
              <LayoutDashboard className="h-2.5 w-2.5 shrink-0 sm:h-3.5 sm:w-3.5" />
              <span>ADMIN DASHBOARD</span>
            </Link>

            {user ? (
              <Link
                to="/dashboard"
                className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172554] hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500 sm:inline-flex lg:px-3 lg:py-2"
              >
                <User className="h-3.5 w-3.5" />
                <span className="max-w-[90px] truncate">{user.fullName || 'Dashboard'}</span>
              </Link>
            ) : (
              <Link
                to="/login"
                className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#172554] hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500 sm:inline-flex lg:px-3 lg:py-2"
              >
                <User className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white p-1 text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:rounded-lg sm:p-1.5 md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4 sm:h-5 sm:w-5" />
              ) : (
                <Menu className="h-4 w-4 sm:h-5 sm:w-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Hamburger Dropdown Menu */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 shadow-lg dark:border-slate-800 dark:bg-slate-900 md:hidden">
            <nav aria-label="Mobile drawer navigation" className="flex flex-col space-y-1.5">
              {navItems.map((item) => {
                const active = path === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`rounded-lg px-3 py-2.5 text-sm font-semibold tracking-wide transition-colors ${
                      active
                        ? 'bg-[#F4F7FF] text-[#2563EB] dark:bg-slate-800 dark:text-blue-400'
                        : 'text-[#172554] hover:bg-[#F4F7FF] dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              <button
                type="button"
                onClick={toggleTheme}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-[#F4F7FF] px-3 py-2.5 text-sm font-semibold text-[#172554] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <span>Appearance: {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-[#2563EB]" />
                )}
              </button>

              <div className="my-2 flex flex-col gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Link
                  to="/admin/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#2563EB] to-[#7C3AED] px-4 py-2.5 text-xs font-bold tracking-wide text-white shadow-sm"
                >
                  <Lock className="h-4 w-4" />
                  <span>ADMIN PANEL</span>
                </Link>

                <Link
                  to={adminDashboardTarget}
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#7C3AED] to-[#2563EB] px-4 py-2.5 text-xs font-bold tracking-wide text-white shadow-sm"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  <span>ADMIN DASHBOARD</span>
                </Link>

                <Link
                  to={user ? '/dashboard' : '/login'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-[#172554] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <User className="h-4 w-4" />
                  <span>{user ? user.fullName || 'Customer Dashboard' : 'Customer Sign In'}</span>
                </Link>
              </div>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* Professional Footer */}
      <footer className="border-t border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 font-display text-lg font-bold text-[#172554] dark:text-white">
                {settings.logoUrl && !logoFailed ? (
                  <img
                    src={resolveAssetUrl(settings.logoUrl)}
                    alt={settings.siteName}
                    referrerPolicy="no-referrer"
                    onError={() => setLogoFailed(true)}
                    className="h-7 w-7 rounded-md object-contain"
                  />
                ) : (
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold text-white"
                    style={{
                      background: `linear-gradient(135deg, ${settings.primaryColor} 0%, ${settings.secondaryColor} 100%)`,
                    }}
                  >
                    AX
                  </span>
                )}
                <span>{settings.siteName}</span>
              </div>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {settings.footerDescription}
              </p>
              <a
                href={supportWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
              >
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp Support ({settings.contactPhone})</span>
              </a>
            </div>

            <div>
              <h4 className="font-display text-sm font-semibold text-[#172554] dark:text-white">
                Digital Catalog
              </h4>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <Link
                    to="/products"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    All Products
                  </Link>
                </li>
                <li>
                  <Link
                    to="/n8n-workflows"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    n8n Automation Workflows
                  </Link>
                </li>
                <li>
                  <Link
                    to="/website-development"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Website Development
                  </Link>
                </li>
                <li>
                  <Link
                    to="/applications"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Android & Web Applications
                  </Link>
                </li>
                <li>
                  <Link
                    to="/presentations"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Professional Presentations (PPT)
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-display text-sm font-semibold text-[#172554] dark:text-white">
                Customer Portal
              </h4>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <Link
                    to="/order"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Place an Order
                  </Link>
                </li>
                <li>
                  <Link
                    to="/my-orders"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    My Orders
                  </Link>
                </li>
                <li>
                  <Link
                    to="/dashboard"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Customer Dashboard
                  </Link>
                </li>
                <li>
                  <Link
                    to="/login"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Customer Login
                  </Link>
                </li>
                <li>
                  <Link
                    to="/register"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Create Account
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-display text-sm font-semibold text-[#172554] dark:text-white">
                Company & Support
              </h4>
              <ul className="mt-4 space-y-2.5 text-sm">
                <li>
                  <Link
                    to="/about"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    About Us
                  </Link>
                </li>
                <li>
                  <Link
                    to="/contact"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Contact Us
                  </Link>
                </li>
                <li>
                  <Link
                    to="/privacy-policy"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link
                    to="/terms"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Terms & Conditions
                  </Link>
                </li>
                <li>
                  <Link
                    to="/admin/login"
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Admin Panel
                  </Link>
                </li>
                <li>
                  <Link
                    to={isAdminAuthenticated ? '/admin/dashboard' : '/admin/login'}
                    className="transition-colors hover:text-[#2563EB] dark:hover:text-blue-400"
                  >
                    Admin Dashboard
                  </Link>
                </li>
              </ul>
              <div className="mt-4 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                <p>{settings.contactEmail}</p>
                <p>{settings.contactAddress}</p>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-slate-100 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:flex-row">
            <p>
              © {new Date().getFullYear()} {settings.siteName}. All rights reserved.
            </p>
            <div className="flex items-center gap-4">
              {settings.socialLinks?.linkedin && (
                <a
                  href={settings.socialLinks.linkedin}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#2563EB] dark:hover:text-blue-400"
                >
                  LinkedIn
                </a>
              )}
              {settings.socialLinks?.youtube && (
                <a
                  href={settings.socialLinks.youtube}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#2563EB] dark:hover:text-blue-400"
                >
                  YouTube
                </a>
              )}
              {settings.socialLinks?.github && (
                <a
                  href={settings.socialLinks.github}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#2563EB] dark:hover:text-blue-400"
                >
                  GitHub
                </a>
              )}
              {settings.socialLinks?.instagram && (
                <a
                  href={settings.socialLinks.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#2563EB] dark:hover:text-blue-400"
                >
                  Instagram
                </a>
              )}
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 flex h-14 items-center justify-around border-t border-slate-200 bg-white/95 px-2 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 md:hidden"
      >
        <Link
          to="/"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            path === '/'
              ? 'text-[#2563EB] dark:text-blue-400'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Home className="h-4 w-4" />
          <span>Home</span>
        </Link>
        <Link
          to="/products"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            path.startsWith('/products') ||
            path === '/n8n-workflows' ||
            path === '/website-development' ||
            path === '/applications' ||
            path === '/presentations'
              ? 'text-[#2563EB] dark:text-blue-400'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <LayoutGrid className="h-4 w-4" />
          <span>Products</span>
        </Link>
        <Link
          to="/my-orders"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            path === '/my-orders'
              ? 'text-[#2563EB] dark:text-blue-400'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <PackageCheck className="h-4 w-4" />
          <span>My Orders</span>
        </Link>
        <a
          href={supportWaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
        >
          <MessageCircle className="h-4 w-4" />
          <span>WhatsApp</span>
        </a>
        <Link
          to={user ? '/dashboard' : '/login'}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            path === '/dashboard' || path === '/login'
              ? 'text-[#2563EB] dark:text-blue-400'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <User className="h-4 w-4" />
          <span>Profile</span>
        </Link>
      </nav>

      <ToastOverlay toasts={toasts} dismissToast={dismissToast} />
    </div>
  );
}

function ToastOverlay({
  toasts,
  dismissToast,
}: {
  toasts: Array<{ id: number; message: string; type: 'success' | 'error' | 'info' }>;
  dismissToast: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-16 right-4 z-50 flex max-w-sm flex-col gap-2 md:bottom-5">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm shadow-lg ${
            t.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950 dark:text-red-200'
              : t.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950 dark:text-emerald-200'
                : 'border-blue-200 bg-white text-[#172554] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
          }`}
        >
          {t.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-blue-400" />
          )}
          <span className="flex-1 text-xs font-medium leading-relaxed">{t.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Close notification"
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
