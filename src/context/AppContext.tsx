import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  ensureAdminFirestoreProfile,
  subscribeActiveProductsFromFirestore,
} from '../lib/firestore-products.ts';
import {
  DEFAULT_SEED_CATEGORIES,
  DEFAULT_WEBSITE_SETTINGS,
  applyEffectiveOffersToProducts,
  bootstrapInitialStorefrontToFirestore,
  fetchAdminProfileFromFirestore,
  fetchStorefrontFromFirestore,
  getOrCreateCustomerProfileFromFirebaseUser,
  updateCustomerProfileInFirestore,
} from '../lib/firebase-store.ts';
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
  customerAuthReady: boolean;
  isCustomerAuthenticated: boolean;
  adminAuthReady: boolean;
  isAdminAuthenticated: boolean;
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
  loginAdmin: (email: string, password: string) => Promise<void>;
  requestAdminPasswordReset: (email: string) => Promise<string>;
  changeAdminPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  logoutAdmin: () => Promise<void>;
  toasts: ToastItem[];
  notify: (message: string, type?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: number) => void;
  theme: 'light' | 'dark';
  setTheme: (next: 'light' | 'dark') => void;
  toggleTheme: () => void;
}

function formatFirebaseAuthError(err: unknown, fallback: string): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet in Firebase Authentication. Use Continue with Google or enable Email/Password in Firebase Console.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Browser blocked the Google sign-in popup. Allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This host domain is not authorized in Firebase Authentication Settings.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign in again before changing your password.';
    default:
      return err instanceof Error && err.message ? err.message : fallback;
  }
}

function buildAdminUserProfile(fbUser: FirebaseUser, storedFullName?: string): UserProfile {
  return {
    id: 1,
    uid: fbUser.uid,
    email: (fbUser.email || BOOTSTRAPPED_ADMIN_EMAIL).trim(),
    fullName: storedFullName || fbUser.displayName || 'AUTONEX AI Administrator',
    mobileNumber: '',
    whatsappNumber: '',
    fullAddress: '',
    city: '',
    state: '',
    pinCode: '',
    role: 'admin',
    isBlocked: false,
  };
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<WebsiteSettings>(DEFAULT_WEBSITE_SETTINGS);
  const [categories, setCategories] = useState<CategoryRecord[]>(DEFAULT_SEED_CATEGORIES);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [monthlyOffers, setMonthlyOffers] = useState<MonthlyOffer[]>([]);
  const [rawProducts, setRawProducts] = useState<Product[]>([]);
  const [hasFirestoreCatalog, setHasFirestoreCatalog] = useState(false);

  const products = useMemo(
    () => applyEffectiveOffersToProducts(rawProducts, monthlyOffers, settings.usdToInrRate),
    [rawProducts, monthlyOffers, settings.usdToInrRate]
  );

  const [user, setUser] = useState<UserProfile | null>(null);
  const [customerAuthReady, setCustomerAuthReady] = useState(false);
  const [adminAuthReady, setAdminAuthReady] = useState(false);
  const [adminSessionError, setAdminSessionError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const bootstrappedAdminRef = useRef(false);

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
      const data = await fetchStorefrontFromFirestore();
      setSettings(data.settings);
      setCategories(data.categories);
      setBanners(data.banners);
      setMonthlyOffers(data.monthlyOffers);
      setRawProducts(data.products);
      setHasFirestoreCatalog(data.fromFirestore);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load storefront catalog.');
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
        if (fsItems.length > 0) {
          setHasFirestoreCatalog(true);
          setRawProducts(fsItems);
          setLoading(false);
        } else if (hasFirestoreCatalog) {
          setRawProducts([]);
        }
      },
      undefined,
      settings.usdToInrRate > 0 ? settings.usdToInrRate : DEFAULT_WEBSITE_SETTINGS.usdToInrRate
    );
    return () => unsub();
  }, [settings.usdToInrRate, hasFirestoreCatalog]);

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

  const hydrateFromFirebaseUser = useCallback(
    async (fbUser: FirebaseUser | null): Promise<UserProfile | null> => {
      if (!fbUser) {
        setUser(null);
        setAdminSessionError(null);
        return null;
      }

      const email = (fbUser.email || '').trim().toLowerCase();
      const isVerifiedAdmin = Boolean(fbUser.emailVerified) && email === BOOTSTRAPPED_ADMIN_EMAIL;

      if (isVerifiedAdmin) {
        await ensureAdminFirestoreProfile().catch(() => false);
        const adminProfileDoc = await fetchAdminProfileFromFirestore(fbUser.uid).catch(() => null);
        const adminProfile = buildAdminUserProfile(fbUser, adminProfileDoc?.fullName);
        setUser(adminProfile);
        setAdminSessionError(null);

        if (!bootstrappedAdminRef.current) {
          bootstrappedAdminRef.current = true;
          bootstrapInitialStorefrontToFirestore()
            .then(() => refreshStorefront())
            .catch(() => {
              bootstrappedAdminRef.current = false;
            });
        }
        return adminProfile;
      }

      const customerProfile = await getOrCreateCustomerProfileFromFirebaseUser({
        uid: fbUser.uid,
        email: fbUser.email || '',
        displayName: fbUser.displayName,
      });

      if (customerProfile.isBlocked) {
        if (auth) await signOut(auth).catch(() => {});
        setUser(null);
        notify('Your customer account has been blocked by the administrator.', 'error');
        return null;
      }

      setUser(customerProfile);
      setAdminSessionError(null);
      return customerProfile;
    },
    [notify, refreshStorefront]
  );

  // Synchronize Firebase Auth session in real time
  useEffect(() => {
    if (!auth) {
      setCustomerAuthReady(true);
      setAdminAuthReady(true);
      return;
    }
    const unsub = onIdTokenChanged(auth, async (fbUser) => {
      try {
        await hydrateFromFirebaseUser(fbUser);
      } catch (err) {
        setAdminSessionError(
          err instanceof Error ? err.message : 'Unable to verify Firebase session.'
        );
      } finally {
        setCustomerAuthReady(true);
        setAdminAuthReady(true);
      }
    });
    return () => unsub();
  }, [hydrateFromFirebaseUser]);

  const refreshAdminSession = useCallback(async () => {
    if (!auth) {
      setAdminSessionError('Firebase Authentication is not initialized.');
      setAdminAuthReady(true);
      return;
    }
    try {
      await hydrateFromFirebaseUser(auth.currentUser);
    } catch (err) {
      setAdminSessionError(
        err instanceof Error ? err.message : 'Unable to refresh administrator session.'
      );
    } finally {
      setAdminAuthReady(true);
    }
  }, [hydrateFromFirebaseUser]);

  const isCustomerAuthenticated = Boolean(user && user.role !== 'admin');
  const isAdminAuthenticated = Boolean(user && user.role === 'admin');

  const signInWithGoogle = useCallback(async (): Promise<UserProfile> => {
    if (!auth || !googleAuthProvider) {
      throw new Error('Google Sign-In is not configured for this environment.');
    }
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const profile = await hydrateFromFirebaseUser(cred.user);
      if (!profile) {
        throw new Error('Unable to load user profile for this Google account.');
      }
      notify(
        profile.role === 'admin'
          ? `Signed in as ${profile.fullName || profile.email} (Admin)`
          : `Signed in as ${profile.fullName || profile.email}`,
        'success'
      );
      return profile;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err, 'Google Sign-In failed.'));
    }
  }, [hydrateFromFirebaseUser, notify]);

  const loginCustomer = useCallback(
    async (email: string, password: string): Promise<UserProfile> => {
      if (!auth) throw new Error('Firebase Authentication is not initialized.');
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const profile = await hydrateFromFirebaseUser(cred.user);
        if (!profile) {
          throw new Error('Your account could not be accessed.');
        }
        notify(`Welcome back, ${profile.fullName || profile.email}`, 'success');
        return profile;
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err, 'Sign in failed.'));
      }
    },
    [hydrateFromFirebaseUser, notify]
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
    }): Promise<UserProfile> => {
      if (!auth) throw new Error('Firebase Authentication is not initialized.');
      try {
        const cred = await createUserWithEmailAndPassword(
          auth,
          payload.email.trim(),
          payload.password
        );
        if (payload.fullName.trim()) {
          await updateProfile(cred.user, { displayName: payload.fullName.trim() }).catch(() => {});
        }
        await getOrCreateCustomerProfileFromFirebaseUser({
          uid: cred.user.uid,
          email: cred.user.email || payload.email.trim(),
          displayName: payload.fullName.trim(),
        });
        const saved = await updateCustomerProfileInFirestore(cred.user.uid, {
          fullName: payload.fullName.trim(),
          mobileNumber: payload.mobileNumber.trim(),
          whatsappNumber: (payload.whatsappNumber || payload.mobileNumber).trim(),
          fullAddress: payload.fullAddress.trim(),
          city: payload.city.trim(),
          state: payload.state.trim(),
          pinCode: payload.pinCode.trim(),
        });
        setUser(saved);
        notify('Account created successfully.', 'success');
        return saved;
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err, 'Registration failed.'));
      }
    },
    [notify]
  );

  const logoutCustomer = useCallback(async () => {
    setUser(null);
    setAdminSessionError(null);
    try {
      if (auth?.currentUser) {
        await signOut(auth);
      }
    } catch {
      // Ignore signOut errors
    }
    notify('You have been signed out.', 'info');
  }, [notify]);

  const refreshUserProfile = useCallback(async () => {
    if (!auth?.currentUser) return;
    await hydrateFromFirebaseUser(auth.currentUser);
  }, [hydrateFromFirebaseUser]);

  const requestCustomerPasswordReset = useCallback(async (email: string): Promise<string> => {
    if (!auth) throw new Error('Firebase Authentication is not initialized.');
    const cleanEmail = email.trim();
    if (!cleanEmail) throw new Error('Please enter your email address.');
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return `Password reset email sent to ${cleanEmail}. Check your inbox (and spam folder) to set a new password.`;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err, 'Unable to send password reset email.'));
    }
  }, []);

  const loginAdmin = useCallback(
    async (email: string, password: string) => {
      if (!auth) throw new Error('Firebase Authentication is not initialized.');
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail !== BOOTSTRAPPED_ADMIN_EMAIL) {
        throw new Error('Only the authorized administrator email can sign in to the Admin Panel.');
      }
      try {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        if (!cred.user.emailVerified) {
          await signOut(auth);
          throw new Error(
            'Administrator email is not verified. Use "Login with Authorized Admin Google Account" or verify your email first.'
          );
        }
        await hydrateFromFirebaseUser(cred.user);
        notify('Signed in to Admin Console.', 'success');
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err, 'Admin login failed.'));
      }
    },
    [hydrateFromFirebaseUser, notify]
  );

  const requestAdminPasswordReset = useCallback(async (email: string): Promise<string> => {
    if (!auth) throw new Error('Firebase Authentication is not initialized.');
    const cleanEmail = email.trim().toLowerCase() || BOOTSTRAPPED_ADMIN_EMAIL;
    if (cleanEmail !== BOOTSTRAPPED_ADMIN_EMAIL) {
      throw new Error('Enter the authorized administrator email address.');
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return `Password reset link sent to ${cleanEmail}. Open the email link to set or reset your password.`;
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err, 'Unable to send administrator password reset email.'));
    }
  }, []);

  const changeAdminPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!auth?.currentUser) {
        throw new Error('Please sign in first.');
      }
      const current = auth.currentUser;
      const hasPasswordProvider = current.providerData.some((p) => p.providerId === 'password');
      try {
        if (hasPasswordProvider && current.email && currentPassword) {
          const cred = EmailAuthProvider.credential(current.email, currentPassword);
          await reauthenticateWithCredential(current, cred);
        }
        await updatePassword(current, newPassword);
        notify('Administrator password updated.', 'success');
      } catch (err) {
        throw new Error(formatFirebaseAuthError(err, 'Failed to update administrator password.'));
      }
    },
    [notify]
  );

  const logoutAdmin = useCallback(async () => {
    await logoutCustomer();
  }, [logoutCustomer]);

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
      customerAuthReady,
      isCustomerAuthenticated,
      adminAuthReady,
      isAdminAuthenticated,
      adminSessionError,
      refreshAdminSession,
      signInWithGoogle,
      loginCustomer,
      registerCustomer,
      logoutCustomer,
      refreshUserProfile,
      requestCustomerPasswordReset,
      loginAdmin,
      requestAdminPasswordReset,
      changeAdminPassword,
      logoutAdmin,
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
      customerAuthReady,
      isCustomerAuthenticated,
      adminAuthReady,
      isAdminAuthenticated,
      adminSessionError,
      refreshAdminSession,
      signInWithGoogle,
      loginCustomer,
      registerCustomer,
      logoutCustomer,
      refreshUserProfile,
      requestCustomerPasswordReset,
      loginAdmin,
      requestAdminPasswordReset,
      changeAdminPassword,
      logoutAdmin,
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
