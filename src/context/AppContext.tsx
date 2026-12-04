import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { onIdTokenChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  ensureAdminFirestoreProfile,
  fetchActiveProductsFromFirestore,
  subscribeActiveProductsFromFirestore,
} from '../lib/firestore-products.ts';
import { readJsonSafe, resolveApiUrl } from '../lib/assetUrl.ts';
import type {
  Banner,
  CategoryRecord,
  MonthlyOffer,
  Product,
  UserProfile,
  WebsiteSettings,
} from '../types.ts';

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface AppContextValue {
  loading: boolean;
  error: string | null;
  settings: WebsiteSettings;
  categories: CategoryRecord[];
  banners: Banner[];
  monthlyOffers: MonthlyOffer[];
  products: Product[];
  refreshStorefront: () => Promise<void>;
  user: UserProfile | null;
  customerToken: string | null;
  customerAuthReady: boolean;
  isCustomerAuthenticated: boolean;
  adminToken: string | null;
  adminAuthReady: boolean;
  isAdminAuthenticated: boolean;
  adminMustChangePassword: boolean;
  adminNeedsFirstRunClaim: boolean;
  adminSessionError: string | null;
  refreshAdminSession: () => Promise<void>;
  signInWithGoogle: () => Promise<UserProfile>;
  loginCustomer: (email: string, password: string) => Promise<UserProfile>;
  registerCustomer: (payload: {
    fullName: string;
    email: string;
    password: string;
    mobileNumber: string;
    whatsappNumber: string;
    fullAddress: string;
    city: string;
    state: string;
    pinCode: string;
  }) => Promise<UserProfile>;
  logoutCustomer: () => Promise<void>;
  refreshUserProfile: () => Promise<void>;
  requestCustomerPasswordReset: (email: string) => Promise<string>;
  resetCustomerPasswordWithGoogle: (newPassword: string, email?: string) => Promise<string>;
  resetCustomerPasswordWithToken: (token: string, newPassword: string) => Promise<void>;
  loginAdmin: (email: string, password: string) => Promise<void>;
  claimAdmin: (email: string, password: string) => Promise<void>;
  changeAdminPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  resetAdminPasswordWithGoogle: (newPassword: string) => Promise<void>;
  logoutAdmin: () => Promise<void>;
  authFetch: (url: string, init?: RequestInit, useAdmin?: boolean) => Promise<Response>;
  toasts: ToastItem[];
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: number) => void;
  theme: 'light' | 'dark';
  setTheme: (next: 'light' | 'dark') => void;
  toggleTheme: () => void;
}

const DEFAULT_SETTINGS: WebsiteSettings = {
  id: 1,
  siteName: 'AUTONEX AI',
  logoUrl: '',
  primaryColor: '#2563EB',
  secondaryColor: '#7C3AED',
  accentColor: '#06B6D4',
  whatsappNumber: '918908390970',
  contactEmail: 'support@autonexai.com',
  contactPhone: '+91 8908390970',
  contactAddress: 'Bengaluru, Karnataka, India',
  heroHeadline: 'Automate Your Future With AUTONEX AI',
  heroSubtitle:
    'Discover Premium n8n Workflows, Websites, Applications and Professional Presentations.',
  heroVideoUrl: '',
  heroVideoFileName: '',
  heroVideoSize: 0,
  heroMobileVideoUrl: '',
  heroMobileVideoFileName: '',
  heroMobileVideoSize: 0,
  heroPosterUrl: '/src/assets/images/hero_automation_banner_1796212537207.jpg',
  heroVideoAutoplay: true,
  heroVideoLoop: true,
  heroVideoMuted: true,
  showPromoBanner: true,
  showVideoBanner: true,
  showFeaturedSection: true,
  showMonthlyOffersSection: true,
  showTestimonialsSection: true,
  footerDescription:
    'AUTONEX AI delivers production-grade n8n automation workflows, modern websites, mobile & web applications, and executive presentation decks.',
  socialLinks: {},
  usdToInrRate: 85,
  exchangeRateSource: 'auto',
  exchangeRateUpdatedAt: null,
};

const DEFAULT_CATEGORIES: CategoryRecord[] = [
  {
    id: 1,
    slug: 'n8n_workflows',
    name: 'n8n Automation Workflows',
    description: 'Production-ready n8n automation workflows for marketing, CRM, support, and operations.',
    imageUrl: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
    displayOrder: 1,
    isActive: true,
  },
  {
    id: 2,
    slug: 'website_development',
    name: 'Website Development',
    description: 'Modern conversion-focused business websites, SaaS landing pages, and e-commerce builds.',
    imageUrl: '/src/assets/images/cat_websites_1796212536560.jpg',
    displayOrder: 2,
    isActive: true,
  },
  {
    id: 3,
    slug: 'applications',
    name: 'Android & Web Applications',
    description: 'Full-stack web dashboards, portals, and mobile-ready business applications.',
    imageUrl: '/src/assets/images/cat_applications_1796212537239.jpg',
    displayOrder: 3,
    isActive: true,
  },
  {
    id: 4,
    slug: 'presentations',
    name: 'Professional Presentations (PPT)',
    description: 'Investor pitch decks, executive strategy decks, and editable high-impact presentation suites.',
    imageUrl: '/src/assets/images/cat_presentations_1796212536619.jpg',
    displayOrder: 4,
    isActive: true,
  },
];

function buildFirebaseFallbackUserProfile(fbUser: FirebaseUser): UserProfile {
  const email = (fbUser.email || '').trim();
  const isVerifiedAdmin =
    Boolean(fbUser.emailVerified) && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
  return {
    id: 0,
    uid: fbUser.uid,
    email,
    fullName: fbUser.displayName || (isVerifiedAdmin ? 'AUTONEX AI Admin' : 'AUTONEX AI User'),
    mobileNumber: '',
    whatsappNumber: '',
    fullAddress: '',
    city: '',
    state: '',
    pinCode: '',
    role: isVerifiedAdmin ? 'admin' : 'customer',
    isBlocked: false,
  };
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<WebsiteSettings>(DEFAULT_SETTINGS);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [monthlyOffers, setMonthlyOffers] = useState<MonthlyOffer[]>([]);
  const [backendProducts, setBackendProducts] = useState<Product[]>([]);
  const [firestoreProducts, setFirestoreProducts] = useState<Product[]>([]);

  const products = useMemo(() => {
    if (firestoreProducts.length === 0) return backendProducts;
    if (backendProducts.length === 0) return firestoreProducts;
    const bySlug = new Map<string, Product>();
    for (const p of backendProducts) {
      bySlug.set(p.slug, p);
    }
    for (const p of firestoreProducts) {
      bySlug.set(p.slug, p);
    }
    return Array.from(bySlug.values());
  }, [backendProducts, firestoreProducts]);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customerCookieAuthenticated, setCustomerCookieAuthenticated] = useState(false);
  const [customerAuthReady, setCustomerAuthReady] = useState(false);
  const [firebaseToken, setFirebaseToken] = useState<string | null>(null);

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminCookieAuthenticated, setAdminCookieAuthenticated] = useState(false);
  const [adminMustChangePassword, setAdminMustChangePassword] = useState(false);
  const [adminNeedsFirstRunClaim, setAdminNeedsFirstRunClaim] = useState(false);
  const [adminSessionError, setAdminSessionError] = useState<string | null>(null);
  const [adminAuthReady, setAdminAuthReady] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('autonex_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // Ignore storage access errors
    }
    return 'light';
  });

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('autonex_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const setTheme = useCallback((next: 'light' | 'dark') => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshStorefront = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch(resolveApiUrl('/api/storefront'));
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        const body = contentType.includes('application/json')
          ? await res.json().catch(() => ({}))
          : {};
        throw new Error(body.error || 'Unable to load storefront catalog.');
      }
      if (!contentType.includes('application/json')) {
        throw new Error('Backend catalog API is unreachable from this static host.');
      }
      const data = await res.json();
      if (data.settings) {
        setSettings({
          ...DEFAULT_SETTINGS,
          ...data.settings,
          whatsappNumber: data.settings.whatsappNumber || DEFAULT_SETTINGS.whatsappNumber,
          siteName: data.settings.siteName || DEFAULT_SETTINGS.siteName,
        });
      }
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      setBanners(Array.isArray(data.banners) ? data.banners : []);
      setMonthlyOffers(Array.isArray(data.monthlyOffers) ? data.monthlyOffers : []);
      setBackendProducts(Array.isArray(data.products) ? data.products : []);
    } catch (err: unknown) {
      try {
        const fsItems = await fetchActiveProductsFromFirestore(DEFAULT_SETTINGS.usdToInrRate);
        setFirestoreProducts(fsItems);
        setCategories((prev) => (prev.length > 0 ? prev : DEFAULT_CATEGORIES));
        setError(null);
      } catch {
        setError(err instanceof Error ? err.message : 'Unable to connect to store server.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshStorefront();
  }, [refreshStorefront]);

  // Live subscription to active Cloud Firestore products
  useEffect(() => {
    const unsub = subscribeActiveProductsFromFirestore(
      (fsItems) => {
        setFirestoreProducts(fsItems);
        setCategories((prev) => (prev.length > 0 ? prev : DEFAULT_CATEGORIES));
        setLoading(false);
      },
      undefined,
      settings.usdToInrRate > 0 ? settings.usdToInrRate : DEFAULT_SETTINGS.usdToInrRate
    );
    return () => unsub();
  }, [settings.usdToInrRate]);

  // Apply dynamic theme colors from websiteSettings
  useEffect(() => {
    const root = document.documentElement;
    if (settings.primaryColor) root.style.setProperty('--brand-primary', settings.primaryColor);
    if (settings.secondaryColor)
      root.style.setProperty('--brand-secondary', settings.secondaryColor);
    if (settings.accentColor) root.style.setProperty('--brand-accent', settings.accentColor);
    if (settings.siteName) {
      document.title = `${settings.siteName} — Digital Automation Workflows, Websites, Apps & Presentations`;
    }
  }, [settings]);

  // Hydrate persisted PostgreSQL HttpOnly cookie customer session on load/refresh
  useEffect(() => {
    fetch(resolveApiUrl('/api/auth/session'), { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await readJsonSafe<{ authenticated?: boolean; user?: UserProfile | null }>(res);
        if (data?.authenticated && data.user) {
          setCustomerCookieAuthenticated(true);
          setUser(data.user);
        } else {
          setCustomerCookieAuthenticated(false);
        }
      })
      .catch(() => {
        // Keep existing state on transient network failure
      })
      .finally(() => setCustomerAuthReady(true));
  }, []);

  // Synchronize Firebase Auth session in memory & bind persisted PostgreSQL / Firestore profile
  useEffect(() => {
    if (!auth) return;
    const unsub = onIdTokenChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setFirebaseToken(null);
        return;
      }
      try {
        const token = await fbUser.getIdToken();
        setFirebaseToken(token);

        const email = (fbUser.email || '').toLowerCase().trim();
        if (fbUser.emailVerified && email === BOOTSTRAPPED_ADMIN_EMAIL) {
          ensureAdminFirestoreProfile().catch(() => false);
        }

        const res = await fetch(resolveApiUrl('/api/auth/firebase-sync'), {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
          credentials: 'include',
        });
        if (res.ok) {
          const data = await readJsonSafe<{
            user?: UserProfile;
            token?: string;
          }>(res);
          if (data.user) {
            setUser(data.user);
            if (data.user.role === 'admin') {
              if (data.token) setAdminToken(data.token);
              setAdminCookieAuthenticated(true);
              setAdminMustChangePassword(Boolean(data.user.mustChangePassword));
              setAdminSessionError(null);
            } else {
              if (data.token) setCustomerToken(data.token);
              setCustomerCookieAuthenticated(true);
            }
          }
        } else if (res.status >= 500 && fbUser.emailVerified) {
          const fallbackUser = buildFirebaseFallbackUserProfile(fbUser);
          setUser((prev) => prev || fallbackUser);
          if (fallbackUser.role === 'admin') {
            setAdminSessionError(null);
          }
        }
      } catch {
        if (fbUser.emailVerified) {
          const fallbackUser = buildFirebaseFallbackUserProfile(fbUser);
          setUser((prev) => prev || fallbackUser);
          if (fallbackUser.role === 'admin') {
            setAdminSessionError(null);
          }
        }
      }
    });
    return () => unsub();
  }, []);

  const refreshAdminSession = useCallback(async () => {
    const currentFb = auth?.currentUser;
    const hasVerifiedFirebaseAdmin = Boolean(
      currentFb?.emailVerified &&
        (currentFb.email || '').toLowerCase().trim() === BOOTSTRAPPED_ADMIN_EMAIL
    );
    try {
      const headers = new Headers();
      if (adminToken) {
        headers.set('Authorization', `Bearer ${adminToken}`);
      }
      const res = await fetch(resolveApiUrl('/api/admin/session'), {
        headers,
        credentials: 'include',
      });
      const data = await readJsonSafe<{
        authenticated?: boolean;
        mustChangePassword?: boolean;
        needsFirstRunClaim?: boolean;
        error?: string;
      }>(res);
      if (!res.ok) {
        if (hasVerifiedFirebaseAdmin && currentFb) {
          setUser((prev) => prev || buildFirebaseFallbackUserProfile(currentFb));
          setAdminSessionError(null);
          return;
        }
        const errMsg = typeof data?.error === 'string' ? data.error.trim() : '';
        setAdminSessionError(errMsg || 'Database temporarily unavailable. Please try again.');
        return;
      }
      setAdminSessionError(null);
      setAdminCookieAuthenticated(Boolean(data?.authenticated));
      setAdminMustChangePassword(Boolean(data?.mustChangePassword));
      setAdminNeedsFirstRunClaim(Boolean(data?.needsFirstRunClaim));
    } catch {
      if (hasVerifiedFirebaseAdmin && currentFb) {
        setUser((prev) => prev || buildFirebaseFallbackUserProfile(currentFb));
        setAdminSessionError(null);
      } else {
        setAdminSessionError('Network error while checking administrator session.');
      }
    } finally {
      setAdminAuthReady(true);
    }
  }, [adminToken]);

  // Hydrate persisted PostgreSQL HttpOnly cookie admin session on load/refresh
  useEffect(() => {
    refreshAdminSession();
  }, [refreshAdminSession]);

  const activeCustomerToken = customerToken || firebaseToken;
  const isCustomerAuthenticated = Boolean(
    user && user.role !== 'admin' && (activeCustomerToken || customerCookieAuthenticated)
  );
  const isAdminAuthenticated = Boolean(
    adminToken || adminCookieAuthenticated || (user && user.role === 'admin' && activeCustomerToken)
  );

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}, useAdmin = false) => {
      const token = useAdmin
        ? adminToken || (user?.role === 'admin' ? activeCustomerToken : null)
        : activeCustomerToken;

      const headers = new Headers(init.headers);
      headers.set('X-Requested-With', 'XMLHttpRequest');
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(resolveApiUrl(url), { ...init, headers, credentials: 'include' });
      if (res.status === 401) {
        if (useAdmin) {
          setAdminToken(null);
          setAdminCookieAuthenticated(false);
          setAdminMustChangePassword(false);
        } else {
          setCustomerToken(null);
          setCustomerCookieAuthenticated(false);
          setUser((prev) => (prev && prev.role !== 'admin' ? null : prev));
        }
      }
      return res;
    },
    [adminToken, activeCustomerToken, user]
  );

  const signInWithGoogle = useCallback(async () => {
    if (!auth || !googleAuthProvider) {
      throw new Error('Google Sign-In is not configured for this environment.');
    }
    const cred = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await cred.user.getIdToken();
    setFirebaseToken(idToken);

    const fbEmail = (cred.user.email || '').toLowerCase().trim();
    if (cred.user.emailVerified && fbEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
      await ensureAdminFirestoreProfile().catch(() => false);
    }

    try {
      const res = await fetch(resolveApiUrl('/api/auth/firebase-sync'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
      });
      const data = await readJsonSafe<{ user?: UserProfile; token?: string; error?: string }>(res);
      if (res.ok && data.user) {
        setUser(data.user);
        if (data.user.role === 'admin') {
          if (data.token) setAdminToken(data.token);
          setAdminCookieAuthenticated(true);
          setAdminMustChangePassword(Boolean(data.user.mustChangePassword));
          setAdminSessionError(null);
        } else {
          if (data.token) setCustomerToken(data.token);
          setCustomerCookieAuthenticated(true);
        }
        notify(`Signed in as ${data.user.fullName || data.user.email}`, 'success');
        return data.user as UserProfile;
      }

      if (res.status === 401 || res.status === 403 || !cred.user.emailVerified) {
        throw new Error(data.error || 'Google Sign-In failed.');
      }
    } catch (syncErr) {
      if (!cred.user.emailVerified) {
        throw syncErr instanceof Error ? syncErr : new Error('Google Sign-In failed.');
      }
    }

    const fallbackUser = buildFirebaseFallbackUserProfile(cred.user);
    setUser(fallbackUser);
    if (fallbackUser.role === 'admin') {
      setAdminSessionError(null);
      notify(`Signed in as ${fallbackUser.fullName || fallbackUser.email} (Firebase Admin)`, 'success');
    } else {
      notify(`Signed in as ${fallbackUser.fullName || fallbackUser.email}`, 'success');
    }
    return fallbackUser;
  }, [notify]);

  const loginCustomer = useCallback(
    async (email: string, password: string) => {
      const res = await fetch(resolveApiUrl('/api/auth/login'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const data = await readJsonSafe<{ token?: string; user?: UserProfile; error?: string }>(res);
      if (!res.ok || !data.user || !data.token) {
        throw new Error(data.error || 'Login failed.');
      }
      setCustomerToken(data.token);
      setCustomerCookieAuthenticated(true);
      setUser(data.user);
      notify(`Welcome back, ${data.user.fullName || data.user.email}`, 'success');
      return data.user as UserProfile;
    },
    [notify]
  );

  const registerCustomer = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      mobileNumber: string;
      whatsappNumber: string;
      fullAddress: string;
      city: string;
      state: string;
      pinCode: string;
    }) => {
      const res = await fetch(resolveApiUrl('/api/auth/register'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await readJsonSafe<{ token?: string; user?: UserProfile; error?: string }>(res);
      if (!res.ok || !data.user || !data.token) {
        throw new Error(data.error || 'Registration failed.');
      }
      setCustomerToken(data.token);
      setCustomerCookieAuthenticated(true);
      setUser(data.user);
      notify('Account created successfully.', 'success');
      return data.user as UserProfile;
    },
    [notify]
  );

  const logoutCustomer = useCallback(async () => {
    const token = customerToken;
    setCustomerToken(null);
    setCustomerCookieAuthenticated(false);
    setFirebaseToken(null);
    setUser(null);
    await fetch(resolveApiUrl('/api/auth/logout'), {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: 'include',
    }).catch(() => {});
    try {
      if (auth?.currentUser) {
        await signOut(auth);
      }
    } catch {
      // Ignore signOut errors
    }
    notify('You have been signed out.', 'info');
  }, [customerToken, notify]);

  const refreshUserProfile = useCallback(async () => {
    const res = await authFetch('/api/auth/me');
    if (res.ok) {
      const data = await res.json();
      if (data.user) setUser(data.user);
    }
  }, [authFetch]);

  const requestCustomerPasswordReset = useCallback(async (email: string) => {
    const res = await fetch(resolveApiUrl('/api/auth/forgot-password'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'include',
      body: JSON.stringify({ email }),
    });
    const data = await readJsonSafe<{ message?: string; error?: string }>(res);
    if (!res.ok) {
      throw new Error(data.error || 'Unable to submit password reset request.');
    }
    return String(
      data.message ||
        'If an account exists for this email, verify ownership with Google Sign-In to set a new password.'
    );
  }, []);

  const resetCustomerPasswordWithGoogle = useCallback(
    async (newPassword: string, email?: string) => {
      if (!auth || !googleAuthProvider) {
        throw new Error('Google Sign-In is not configured for this environment.');
      }
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const firebaseIdToken = await cred.user.getIdToken();
      const res = await fetch(resolveApiUrl('/api/auth/forgot-password'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ firebaseIdToken, newPassword, email }),
      });
      const data = await readJsonSafe<{ message?: string; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Unable to reset customer password.');
      }
      const msg = String(
        data.message || 'If a matching customer account exists, its password has been updated.'
      );
      notify(msg, 'success');
      return msg;
    },
    [notify]
  );

  const resetCustomerPasswordWithToken = useCallback(
    async (token: string, newPassword: string) => {
      const res = await fetch(resolveApiUrl('/api/auth/reset-password'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ token, newPassword }),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Invalid or expired password reset token.');
      }
      notify('Your password has been reset. You can now sign in.', 'success');
    },
    [notify]
  );

  const loginAdmin = useCallback(
    async (email: string, password: string) => {
      const res = await fetch(resolveApiUrl('/api/admin/login'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const data = await readJsonSafe<{ token?: string; user?: { mustChangePassword?: boolean }; error?: string }>(res);
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Admin login failed.');
      }
      setAdminToken(data.token);
      setAdminCookieAuthenticated(true);
      setAdminSessionError(null);
      setAdminMustChangePassword(Boolean(data.user?.mustChangePassword));
      notify('Signed in to Admin Console.', 'success');
    },
    [notify]
  );

  const claimAdmin = useCallback(
    async (email: string, password: string) => {
      const res = await fetch(resolveApiUrl('/api/admin/claim'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      });
      const data = await readJsonSafe<{ token?: string; error?: string }>(res);
      if (!res.ok || !data.token) {
        throw new Error(data.error || 'Failed to claim admin password.');
      }
      setAdminToken(data.token);
      setAdminCookieAuthenticated(true);
      setAdminSessionError(null);
      setAdminNeedsFirstRunClaim(false);
      setAdminMustChangePassword(false);
      notify('Admin credentials configured and signed in.', 'success');
    },
    [notify]
  );

  const changeAdminPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const res = await authFetch(
        '/api/admin/change-password',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ currentPassword, newPassword }),
        },
        true
      );
      const data = await readJsonSafe<{ token?: string; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update admin password.');
      }
      if (data.token) setAdminToken(data.token);
      setAdminCookieAuthenticated(true);
      setAdminMustChangePassword(false);
      notify('Administrator password updated.', 'success');
    },
    [authFetch, notify]
  );

  const resetAdminPasswordWithGoogle = useCallback(
    async (newPassword: string) => {
      if (!auth || !googleAuthProvider) {
        throw new Error('Google Sign-In is not configured for this environment.');
      }
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const firebaseIdToken = await cred.user.getIdToken();
      const res = await fetch(resolveApiUrl('/api/admin/forgot-password'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ firebaseIdToken, newPassword }),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Unable to reset admin password.');
      }
      notify('Admin password has been updated. You can now sign in.', 'success');
    },
    [notify]
  );

  const logoutAdmin = useCallback(async () => {
    const token = adminToken;
    setAdminToken(null);
    setAdminCookieAuthenticated(false);
    setAdminMustChangePassword(false);
    await fetch(resolveApiUrl('/api/admin/logout'), {
      method: 'POST',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: 'include',
    }).catch(() => {});
    if (user?.role === 'admin') {
      await logoutCustomer();
    } else {
      notify('Signed out of Admin Console.', 'info');
    }
  }, [adminToken, user, logoutCustomer, notify]);

  const value = useMemo<AppContextValue>(
    () => ({
      loading,
      error,
      settings,
      categories,
      banners,
      monthlyOffers,
      products,
      refreshStorefront,
      user,
      customerToken: activeCustomerToken,
      customerAuthReady,
      isCustomerAuthenticated,
      adminToken,
      adminAuthReady,
      isAdminAuthenticated,
      adminMustChangePassword,
      adminNeedsFirstRunClaim,
      adminSessionError,
      refreshAdminSession,
      signInWithGoogle,
      loginCustomer,
      registerCustomer,
      logoutCustomer,
      refreshUserProfile,
      requestCustomerPasswordReset,
      resetCustomerPasswordWithGoogle,
      resetCustomerPasswordWithToken,
      loginAdmin,
      claimAdmin,
      changeAdminPassword,
      resetAdminPasswordWithGoogle,
      logoutAdmin,
      authFetch,
      toasts,
      notify,
      dismissToast,
      theme,
      setTheme,
      toggleTheme,
    }),
    [
      loading,
      error,
      settings,
      categories,
      banners,
      monthlyOffers,
      products,
      refreshStorefront,
      user,
      activeCustomerToken,
      customerAuthReady,
      isCustomerAuthenticated,
      adminToken,
      adminAuthReady,
      isAdminAuthenticated,
      adminMustChangePassword,
      adminNeedsFirstRunClaim,
      adminSessionError,
      refreshAdminSession,
      signInWithGoogle,
      loginCustomer,
      registerCustomer,
      logoutCustomer,
      refreshUserProfile,
      requestCustomerPasswordReset,
      resetCustomerPasswordWithGoogle,
      resetCustomerPasswordWithToken,
      loginAdmin,
      claimAdmin,
      changeAdminPassword,
      resetAdminPasswordWithGoogle,
      logoutAdmin,
      authFetch,
      toasts,
      notify,
      dismissToast,
      theme,
      setTheme,
      toggleTheme,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
