import 'dotenv/config';
import express from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DatabaseUnavailableError,
  consumePasswordResetToken,
  createBanner,
  createCategory,
  createContactMessage,
  createCustomOrder,
  createCustomerAccount,
  createDbSession,
  createMonthlyOffer,
  createOrder,
  createPasswordResetToken,
  createProduct,
  deleteBanner,
  deleteCategory,
  deleteDbSessionByTokenHash,
  deleteMonthlyOffer,
  deleteOrderAdmin,
  deleteProduct,
  deleteUserSessions,
  ensureAdminAccountBootstrapped,
  ensureInitialCatalog,
  getActiveBanners,
  getActiveCategories,
  getActiveProducts,
  getAdminDashboardStats,
  getAdminUserByEmail,
  getAllBannersAdmin,
  getBannerById,
  getAllCategoriesAdmin,
  getAllMonthlyOffers,
  getAllProductsAdmin,
  getContactMessagesAdmin,
  getCustomersAdmin,
  getOrCreateWebsiteSettings,
  getOrdersAdmin,
  getOrdersByUserId,
  getProductById,
  getProductBySlug,
  getUserByEmail,
  getUserById,
  isUploadUrlReferenced,
  toggleCustomerBlocked,
  updateBanner,
  updateCategory,
  updateCustomerProfile,
  updateDbSessionExpiry,
  updateMonthlyOffer,
  updateOrderAdmin,
  updateProduct,
  updateUserPassword,
  updateWebsiteSettings,
} from './src/db/queries.ts';
import {
  generateOpaqueToken,
  hashPassword,
  hashTokenSha256,
  verifyPassword,
} from './src/lib/auth-crypto.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { ensureSchemaInitialized } from './src/db/bootstrap.ts';
import { formatSafeDbError, getSafeDbConnectionMeta, pool } from './src/db/index.ts';
import {
  ADMIN_COOKIE_NAME,
  CUSTOMER_COOKIE_NAME,
  SessionBackendUnavailableError,
  clearSessionCookie,
  isAllowedCorsOrigin,
  optionalAuth,
  parseCookies,
  requireAdmin,
  requireAuth,
  resolveTokenWithMeta,
  setSessionCookie,
  verifyCsrfForCookieMutation,
  type AuthRequest,
  type DbSessionRecord,
} from './src/middleware/auth.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
app.use(
  '/uploads',
  (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  },
  express.static(UPLOAD_DIR),
  (_req, res) => {
    res.status(404).json({ error: 'Uploaded media file not found.' });
  }
);

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many order submissions. Please wait a few minutes before trying again.' },
});

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && isAllowedCorsOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (error: unknown) {
    const diag = formatSafeDbError(error);
    console.error(`[/api/health] Database check failed [${diag.code}]: ${diag.reason}`);
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
    });
  }
});

function respondWithSafeRouteError(
  res: express.Response,
  error: unknown,
  fallbackMessage: string,
  logContext?: string
) {
  const diag = formatSafeDbError(error);
  if (logContext) {
    console.error(`[${logContext}] [${diag.code}] ${diag.reason}`);
  }
  if (
    error instanceof DatabaseUnavailableError ||
    error instanceof SessionBackendUnavailableError ||
    diag.isConnectivityError
  ) {
    res.status(503).json({ error: 'Database temporarily unavailable. Please try again.' });
    return;
  }
  const rawMessage = error instanceof Error ? error.message.trim() : '';
  res.status(500).json({ error: rawMessage || fallbackMessage });
}

app.use('/api', apiLimiter);

const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.svg']);
const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/svg+xml',
]);
const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4']);
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4']);

const ALLOWED_EXTENSIONS = new Set([...ALLOWED_IMAGE_EXTENSIONS, ...ALLOWED_VIDEO_EXTENSIONS]);
const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024;

function resolveUploadFilePath(url: string): string | null {
  const trimmed = String(url || '').trim();
  if (!trimmed.startsWith('/uploads/')) return null;
  const filename = path.basename(trimmed.slice('/uploads/'.length));
  if (!filename || filename === '.' || filename === '..') return null;
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

async function unlinkIfExists(filePath: string | null) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // Ignore missing file errors
  }
}

async function safeDeleteUnusedUpload(url: string | null | undefined) {
  if (!url || !url.startsWith('/uploads/')) return;
  const resolved = resolveUploadFilePath(url);
  if (!resolved) return;
  const stillUsed = await isUploadUrlReferenced(url);
  if (!stillUsed) {
    await unlinkIfExists(resolved);
  }
}

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: MAX_VIDEO_SIZE_BYTES },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const kind = typeof req.query.kind === 'string' ? req.query.kind : 'any';

    if (kind === 'video') {
      if (!ALLOWED_VIDEO_EXTENSIONS.has(ext) || !ALLOWED_VIDEO_MIMES.has(file.mimetype)) {
        cb(new Error('Invalid video format. Only MP4 videos (video/mp4) are accepted.'));
        return;
      }
      cb(null, true);
      return;
    }

    if (kind === 'image') {
      if (!ALLOWED_IMAGE_EXTENSIONS.has(ext) || !ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
        cb(new Error('Unsupported image format. Allowed: WebP, AVIF, JPEG, PNG, SVG.'));
        return;
      }
      cb(null, true);
      return;
    }

    const validImage = ALLOWED_IMAGE_EXTENSIONS.has(ext) && ALLOWED_IMAGE_MIMES.has(file.mimetype);
    const validVideo = ALLOWED_VIDEO_EXTENSIONS.has(ext) && ALLOWED_VIDEO_MIMES.has(file.mimetype);
    if (!validImage && !validVideo) {
      cb(new Error('Unsupported file format. Allowed: WebP, AVIF, JPEG, PNG, SVG, and MP4.'));
      return;
    }
    cb(null, true);
  },
});

function sanitizeUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function parseOfferTimestamp(dateStr: string, timeStr: string, fallbackTime: string): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const t = timeStr && /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : fallbackTime;
  const dt = new Date(`${dateStr}T${t}:00`);
  const ms = dt.getTime();
  return Number.isNaN(ms) ? null : ms;
}

function isWindowActive(
  startDate: string,
  endDate: string,
  startTime = '00:00',
  endTime = '23:59',
  nowMs = Date.now()
): { active: boolean; scheduled: boolean; endsAt: string | null } {
  if (!startDate && !endDate) {
    return { active: true, scheduled: false, endsAt: null };
  }
  const startMs = startDate ? parseOfferTimestamp(startDate, startTime, '00:00') : null;
  const endMs = endDate ? parseOfferTimestamp(endDate, endTime, '23:59') : null;
  if (startMs && nowMs < startMs) {
    return { active: false, scheduled: true, endsAt: null };
  }
  if (endMs && nowMs > endMs) {
    return { active: false, scheduled: true, endsAt: null };
  }
  return {
    active: true,
    scheduled: true,
    endsAt: endMs ? new Date(endMs).toISOString() : null,
  };
}

const CATEGORY_LABELS: Record<string, string> = {
  n8n_workflows: 'n8n Automation Workflows',
  website_development: 'Website Development',
  applications: 'Android & Web Applications',
  presentations: 'Professional Presentations (PPT)',
};

const EXCHANGE_RATE_TTL_MS = 6 * 60 * 60 * 1000;
let exchangeRateFetchPromise: Promise<number | null> | null = null;
let lastExchangeRateAttemptMs = 0;

function roundUsdServer(amount: number): number {
  const n = Number(amount);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

async function fetchLiveUsdToInrRate(): Promise<number | null> {
  if (exchangeRateFetchPromise) return exchangeRateFetchPromise;
  exchangeRateFetchPromise = (async () => {
    const endpoints = [
      'https://open.er-api.com/v6/latest/USD',
      'https://api.frankfurter.app/latest?from=USD&to=INR',
    ];
    for (const url of endpoints) {
      try {
        const response = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(4500),
        });
        if (!response.ok) continue;
        const data = (await response.json()) as { rates?: { INR?: unknown } };
        const rate = Number(data?.rates?.INR);
        if (Number.isFinite(rate) && rate >= 10 && rate <= 500) {
          return Math.round(rate * 10000) / 10000;
        }
      } catch {
        // Fall through to next allowlisted endpoint or saved DB fallback
      }
    }
    return null;
  })();

  try {
    return await exchangeRateFetchPromise;
  } finally {
    exchangeRateFetchPromise = null;
  }
}

async function ensureExchangeRateFresh(
  settings: Awaited<ReturnType<typeof getOrCreateWebsiteSettings>>
) {
  const source = settings.exchangeRateSource || 'auto';
  const currentRate =
    Number.isFinite(settings.usdToInrRate) && settings.usdToInrRate > 0
      ? settings.usdToInrRate
      : 85;
  if (source !== 'auto') {
    return settings;
  }
  const updatedMs = settings.exchangeRateUpdatedAt
    ? new Date(settings.exchangeRateUpdatedAt).getTime()
    : 0;
  const now = Date.now();
  const isStale = !updatedMs || now - updatedMs > EXCHANGE_RATE_TTL_MS;
  if (!isStale || now - lastExchangeRateAttemptMs < 5 * 60 * 1000) {
    return settings;
  }
  lastExchangeRateAttemptMs = now;
  const liveRate = await fetchLiveUsdToInrRate();
  if (liveRate && liveRate > 0) {
    return await updateWebsiteSettings({
      usdToInrRate: liveRate,
      exchangeRateSource: 'auto',
      exchangeRateUpdatedAt: new Date(),
    });
  }
  if (!settings.usdToInrRate || settings.usdToInrRate <= 0) {
    return await updateWebsiteSettings({
      usdToInrRate: currentRate,
      exchangeRateSource: 'auto',
      exchangeRateUpdatedAt: new Date(),
    });
  }
  return settings;
}

function enrichProduct<
  T extends {
    id: number;
    category: string;
    baseCurrency?: string;
    originalPrice: number;
    discountedPrice: number;
    originalPriceUsd?: number;
    discountedPriceUsd?: number;
    discountPercentage: number;
    offerStartDate: string;
    offerEndDate: string;
    offerStartTime: string;
    offerEndTime: string;
  },
>(
  product: T,
  activeOffers: Array<{
    id: number;
    title: string;
    discountPercentage: number;
    targetCategory: string;
    endsAt: string | null;
  }>,
  nowMs = Date.now(),
  usdToInrRate = 85
) {
  const rate = Number.isFinite(usdToInrRate) && usdToInrRate > 0 ? usdToInrRate : 85;
  const baseCurrency = product.baseCurrency === 'USD' ? 'USD' : 'INR';

  let origInr = Math.max(0, Math.round(product.originalPrice));
  let discInr = Math.max(0, Math.round(product.discountedPrice));
  let origUsd =
    typeof product.originalPriceUsd === 'number' && product.originalPriceUsd > 0
      ? roundUsdServer(product.originalPriceUsd)
      : roundUsdServer(origInr / rate);
  let discUsd =
    typeof product.discountedPriceUsd === 'number' && product.discountedPriceUsd > 0
      ? roundUsdServer(product.discountedPriceUsd)
      : roundUsdServer(discInr / rate);

  if (baseCurrency === 'USD') {
    origInr = Math.round(origUsd * rate);
    discInr = Math.round(discUsd * rate);
  } else {
    origUsd = roundUsdServer(origInr / rate);
    discUsd = roundUsdServer(discInr / rate);
  }

  const prodWindow = isWindowActive(
    product.offerStartDate,
    product.offerEndDate,
    product.offerStartTime,
    product.offerEndTime,
    nowMs
  );

  let effectivePrice = origInr;
  let effectivePriceUsd = origUsd;
  let effectiveDiscount = 0;
  let offerEndsAt: string | null = null;
  let activeOfferTitle: string | null = null;

  if (prodWindow.active && discInr < origInr) {
    effectivePrice = discInr;
    effectivePriceUsd = discUsd;
    effectiveDiscount =
      product.discountPercentage > 0
        ? product.discountPercentage
        : origInr > 0
          ? Math.round(((origInr - discInr) / origInr) * 100)
          : 0;
    offerEndsAt = prodWindow.endsAt;
  }

  for (const offer of activeOffers) {
    if (offer.targetCategory === 'all' || offer.targetCategory === product.category) {
      const offerPriceInr = Math.max(0, Math.round(origInr * (1 - offer.discountPercentage / 100)));
      const offerPriceUsd = Math.max(
        0,
        roundUsdServer(origUsd * (1 - offer.discountPercentage / 100))
      );
      if (
        offerPriceInr < effectivePrice ||
        (offerPriceInr === effectivePrice && !offerEndsAt && offer.endsAt)
      ) {
        effectivePrice = offerPriceInr;
        effectivePriceUsd = offerPriceUsd;
        effectiveDiscount = offer.discountPercentage;
        offerEndsAt = offer.endsAt;
        activeOfferTitle = offer.title;
      }
    }
  }

  return {
    ...product,
    baseCurrency,
    originalPrice: origInr,
    discountedPrice: discInr,
    originalPriceInr: origInr,
    originalPriceUsd: origUsd,
    discountedPriceUsd: discUsd,
    categoryLabel: CATEGORY_LABELS[product.category] || product.category,
    effectivePrice,
    effectivePriceInr: effectivePrice,
    effectivePriceUsd,
    exchangeRate: rate,
    effectiveDiscount,
    offerEndsAt,
    activeOfferTitle,
  };
}

function stripSettingsSecrets(settings: Awaited<ReturnType<typeof getOrCreateWebsiteSettings>>) {
  const { adminPasswordHash: _hash, adminEmail: _email, adminName: _name, ...publicSettings } =
    settings;
  return publicSettings;
}

function formatMobileDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

function normalizeWhatsAppNumber(raw: string): string {
  const digits = formatMobileDigits(raw);
  if (digits.length === 10) return `91${digits}`;
  return digits || '918908390970';
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
}

// Track recent order submissions to prevent accidental duplicate clicks
const recentOrderFingerprints = new Map<string, number>();

// ==================== PUBLIC STOREFRONT ROUTES ====================

app.get('/api/storefront', async (_req, res) => {
  try {
    await ensureInitialCatalog();
    const nowMs = Date.now();
    const [rawSettings, allActiveProducts, allActiveBanners, allOffers, activeCategories] =
      await Promise.all([
        getOrCreateWebsiteSettings(),
        getActiveProducts(),
        getActiveBanners(),
        getAllMonthlyOffers(),
        getActiveCategories(),
      ]);

    const settings = await ensureExchangeRateFresh(rawSettings);
    const rate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;

    const activeBanners = allActiveBanners.filter((b) => {
      const w = isWindowActive(b.startDate, b.endDate, '00:00', '23:59', nowMs);
      return w.active;
    });

    const activeMonthlyOffers = allOffers
      .filter((o) => o.isActive)
      .map((o) => {
        const w = isWindowActive(o.startDate, o.endDate, o.startTime, o.endTime, nowMs);
        return { ...o, windowActive: w.active, endsAt: w.endsAt };
      })
      .filter((o) => o.windowActive);

    const enrichedProducts = allActiveProducts.map((p) =>
      enrichProduct(p, activeMonthlyOffers, nowMs, rate)
    );

    res.json({
      settings: stripSettingsSecrets(settings),
      categories: activeCategories,
      banners: activeBanners,
      monthlyOffers: activeMonthlyOffers,
      products: enrichedProducts,
    });
  } catch (error: unknown) {
    respondWithSafeRouteError(res, error, 'Failed to load storefront data', '/api/storefront');
  }
});

app.get('/api/products', async (req, res) => {
  try {
    await ensureInitialCatalog();
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    const nowMs = Date.now();
    const [rawSettings, items, allOffers] = await Promise.all([
      getOrCreateWebsiteSettings(),
      getActiveProducts(category),
      getAllMonthlyOffers(),
    ]);
    const settings = await ensureExchangeRateFresh(rawSettings);
    const rate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;

    const activeMonthlyOffers = allOffers
      .filter((o) => o.isActive)
      .map((o) => {
        const w = isWindowActive(o.startDate, o.endDate, o.startTime, o.endTime, nowMs);
        return { ...o, windowActive: w.active, endsAt: w.endsAt };
      })
      .filter((o) => o.windowActive);

    res.json(items.map((p) => enrichProduct(p, activeMonthlyOffers, nowMs, rate)));
  } catch (error: unknown) {
    respondWithSafeRouteError(res, error, 'Failed to load products', '/api/products');
  }
});

app.get('/api/products/:slug', async (req, res) => {
  try {
    await ensureInitialCatalog();
    const product = await getProductBySlug(req.params.slug);
    if (!product || !product.isActive) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const nowMs = Date.now();
    const [rawSettings, allOffers] = await Promise.all([
      getOrCreateWebsiteSettings(),
      getAllMonthlyOffers(),
    ]);
    const settings = await ensureExchangeRateFresh(rawSettings);
    const rate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;

    const activeMonthlyOffers = allOffers
      .filter((o) => o.isActive)
      .map((o) => {
        const w = isWindowActive(o.startDate, o.endDate, o.startTime, o.endTime, nowMs);
        return { ...o, windowActive: w.active, endsAt: w.endsAt };
      })
      .filter((o) => o.windowActive);

    res.json(enrichProduct(product, activeMonthlyOffers, nowMs, rate));
  } catch (error: unknown) {
    respondWithSafeRouteError(res, error, 'Failed to load product', '/api/products/:slug');
  }
});

app.post('/api/orders', orderLimiter, optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureInitialCatalog();
    const body = req.body ?? {};
    const fullName = String(body.fullName || '').trim();
    const mobileNumber = formatMobileDigits(String(body.mobileNumber || ''));
    const whatsappNumber = formatMobileDigits(String(body.whatsappNumber || ''));
    const email = String(body.email || '').trim().toLowerCase();
    const productId = Number(body.productId);

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (minimum 2 characters).' });
      return;
    }
    if (mobileNumber.length < 10 || mobileNumber.length > 15) {
      res.status(400).json({ error: 'Please enter a valid 10 to 15 digit mobile number.' });
      return;
    }
    if (whatsappNumber.length < 10 || whatsappNumber.length > 15) {
      res.status(400).json({ error: 'Please enter a valid 10 to 15 digit WhatsApp number.' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Invalid product selected.' });
      return;
    }

    const fingerprint = `${mobileNumber}:${productId}:${fullName.toLowerCase()}:${email}`;
    const lastSub = recentOrderFingerprints.get(fingerprint);
    if (lastSub && Date.now() - lastSub < 20000) {
      res.status(429).json({
        error: 'Duplicate submission detected. Your previous order was already recorded.',
      });
      return;
    }

    const product = await getProductById(productId);
    if (!product || !product.isActive) {
      res.status(404).json({ error: 'Selected product is unavailable.' });
      return;
    }

    const nowMs = Date.now();
    const [rawSettings, allOffers] = await Promise.all([
      getOrCreateWebsiteSettings(),
      getAllMonthlyOffers(),
    ]);
    const settings = await ensureExchangeRateFresh(rawSettings);
    const rate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;

    const activeMonthlyOffers = allOffers
      .filter((o) => o.isActive)
      .map((o) => {
        const w = isWindowActive(o.startDate, o.endDate, o.startTime, o.endTime, nowMs);
        return { ...o, windowActive: w.active, endsAt: w.endsAt };
      })
      .filter((o) => o.windowActive);

    const enriched = enrichProduct(product, activeMonthlyOffers, nowMs, rate);
    const dateCode = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = crypto.randomInt(10000, 99999);
    const orderNumber = `ANX-${dateCode}-${randomSuffix}`;

    const created = await createOrder({
      orderNumber,
      userId: req.authUser?.id ?? null,
      productId: product.id,
      productTitle: product.title,
      productCategory: CATEGORY_LABELS[product.category] || product.category,
      productPrice: enriched.effectivePrice,
      productPriceInr: enriched.effectivePrice,
      productPriceUsd: enriched.effectivePriceUsd,
      exchangeRateUsed: rate,
      paidAmount: 0,
      fullName,
      mobileNumber,
      whatsappNumber,
      email,
      fullAddress: '',
      city: '',
      state: '',
      pinCode: '',
      additionalRequirements: '',
      status: 'Pending',
      adminNotes: '',
    });

    recentOrderFingerprints.set(fingerprint, Date.now());
    if (recentOrderFingerprints.size > 500) {
      const oldestKey = recentOrderFingerprints.keys().next().value;
      if (oldestKey) recentOrderFingerprints.delete(oldestKey);
    }

    const ownerWa = normalizeWhatsAppNumber(settings.whatsappNumber);
    const formattedUsd = `$${created.productPriceUsd.toFixed(2)}`;
    const formattedInr = `₹${created.productPriceInr.toLocaleString('en-IN')}`;
    const whatsappMessage = [
      'NEW PRODUCT ORDER - AUTONEX AI',
      `Order ID: ${created.orderNumber}`,
      `Product Name: ${created.productTitle}`,
      `Product ID: #${product.id}`,
      `Category: ${created.productCategory}`,
      `Price (USD): ${formattedUsd}`,
      `Price (INR): ${formattedInr}`,
      `Customer Name: ${created.fullName}`,
      `Mobile Number: ${created.mobileNumber}`,
      `WhatsApp Number: ${created.whatsappNumber}`,
      `Email Address: ${created.email}`,
      'Please confirm this order.',
    ].join('\n');

    const whatsappUrl = `https://wa.me/${ownerWa}?text=${encodeURIComponent(whatsappMessage)}`;

    res.status(201).json({
      order: created,
      whatsappUrl,
      whatsappMessage,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to place order';
    res.status(500).json({ error: message });
  }
});

app.post('/api/contact', orderLimiter, async (req, res) => {
  try {
    const body = req.body ?? {};
    const name = String(body.name || '').trim();
    const email = String(body.email || '').trim();
    const mobile = formatMobileDigits(String(body.mobile || ''));
    const subject = String(body.subject || '').trim();
    const message = String(body.message || '').trim();

    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 5) {
      res.status(400).json({ error: 'Please fill in your name, valid email, and message.' });
      return;
    }

    const saved = await createContactMessage({
      name,
      email,
      mobile,
      subject: subject || 'General Inquiry',
      message,
    });

    res.status(201).json({ message: saved });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to submit contact form';
    res.status(500).json({ error: message });
  }
});

const ALLOWED_CUSTOM_ORDER_CATEGORIES = new Set([
  'n8n Workflow',
  'Website Development',
  'Apps Development',
  'Presentation / PPT',
]);

app.post('/api/custom-orders', orderLimiter, async (req, res) => {
  try {
    const body = req.body ?? {};
    const category = String(body.category || '').trim();
    const companyName = String(body.companyName || '').trim();
    const projectRequirements = String(body.projectRequirements || '').trim();
    const neededFeatures = String(body.neededFeatures || '').trim();
    const budget = String(body.budget || '').trim();
    const mobileNumber = formatMobileDigits(String(body.mobileNumber || ''));
    const whatsappNumber = formatMobileDigits(String(body.whatsappNumber || ''));
    const email = String(body.email || '').toLowerCase().trim();

    if (!ALLOWED_CUSTOM_ORDER_CATEGORIES.has(category)) {
      res.status(400).json({ error: 'Please select a valid service category.' });
      return;
    }
    if (projectRequirements.length < 5) {
      res.status(400).json({
        error: 'Please enter Your Query (minimum 5 characters).',
      });
      return;
    }
    if (budget.length < 1) {
      res.status(400).json({ error: 'Please enter Your Budget.' });
      return;
    }
    if (neededFeatures.length < 3) {
      res.status(400).json({ error: 'Please describe Required Features.' });
      return;
    }
    if (companyName.length < 2) {
      res.status(400).json({ error: 'Please enter Company Name.' });
      return;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid Email ID.' });
      return;
    }
    if (mobileNumber.length < 10 || mobileNumber.length > 15) {
      res.status(400).json({ error: 'Please enter a valid 10 to 15 digit Mobile Number.' });
      return;
    }
    if (whatsappNumber.length < 10 || whatsappNumber.length > 15) {
      res.status(400).json({ error: 'Please enter a valid 10 to 15 digit WhatsApp Number.' });
      return;
    }

    const dateCode = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const randomDigits = crypto.randomInt(1000, 9999);
    const orderNumber = `ANX-CO-${dateCode}-${randomDigits}${suffix}`;

    const saved = await createCustomOrder({
      orderNumber,
      category,
      companyName,
      projectRequirements,
      neededFeatures,
      budget,
      mobileNumber,
      whatsappNumber,
      email,
    });

    const targetWa = '918908390970';
    const whatsappMessage = [
      'NEW CUSTOM SERVICE ENQUIRY - AUTONEX AI',
      `Order ID: ${saved.orderNumber}`,
      `Service Category: ${saved.category}`,
      `Company Name: ${saved.companyName}`,
      `Your Query: ${saved.projectRequirements}`,
      `Required Features: ${saved.neededFeatures}`,
      `Your Budget: ${saved.budget}`,
      `Email ID: ${saved.email}`,
      `Mobile Number: ${saved.mobileNumber}`,
      `WhatsApp Number: ${saved.whatsappNumber}`,
    ].join('\n');

    const whatsappUrl = `https://wa.me/${targetWa}?text=${encodeURIComponent(whatsappMessage)}`;

    res.status(201).json({ order: saved, whatsappUrl, whatsappMessage });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to place custom order';
    res.status(500).json({ error: message });
  }
});

// ==================== CUSTOMER AUTH & PANEL ROUTES ====================

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const MAX_SESSION_LIFETIME_SECONDS = 60 * 60 * 24 * 30; // 30 days hard cap from creation
const SESSION_RENEWAL_THRESHOLD_MS = 60 * 60 * 24 * 3 * 1000; // Renew when < 3 days remain

let dbBootstrapPromise: Promise<void> | null = null;
let dbBootstrapReady = false;

async function ensureDbReady(): Promise<void> {
  if (dbBootstrapReady) return;
  if (!dbBootstrapPromise) {
    dbBootstrapPromise = (async () => {
      await ensureSchemaInitialized();
      await ensureAdminAccountBootstrapped(hashPassword);
      dbBootstrapReady = true;
    })().catch((err) => {
      dbBootstrapPromise = null;
      throw err;
    });
  }
  await dbBootstrapPromise;
}

async function issuePersistedSession(params: {
  req: express.Request;
  res: express.Response;
  cookieName: string;
  userId: number | null;
  role: 'customer' | 'admin';
  email: string;
}) {
  // Revoke any existing session cookie in the same browser to prevent duplicate/conflicting rows
  const existingCookies = parseCookies(params.req.headers.cookie);
  const previousToken = existingCookies[params.cookieName];
  if (previousToken) {
    await deleteDbSessionByTokenHash(hashTokenSha256(previousToken)).catch(() => {});
  }

  const rawToken = generateOpaqueToken();
  const tokenHash = hashTokenSha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await createDbSession({
    tokenHash,
    userId: params.userId,
    role: params.role,
    email: params.email,
    expiresAt,
  });
  setSessionCookie(params.req, params.res, params.cookieName, rawToken, SESSION_TTL_SECONDS);
  return rawToken;
}

async function maybeRenewDbSession(params: {
  dbSession?: DbSessionRecord;
  req: express.Request;
  res: express.Response;
  cookieName: string;
  rawToken: string;
  sendCookie: boolean;
}): Promise<void> {
  const { dbSession, req, res, cookieName, rawToken, sendCookie } = params;
  if (!dbSession) return;
  const nowMs = Date.now();
  const expiresMs = new Date(dbSession.expiresAt).getTime();
  const createdMs = new Date(dbSession.createdAt).getTime();
  const maxAllowedMs = createdMs + MAX_SESSION_LIFETIME_SECONDS * 1000;
  const remainingMs = expiresMs - nowMs;

  if (remainingMs <= 0 || remainingMs >= SESSION_RENEWAL_THRESHOLD_MS || expiresMs >= maxAllowedMs) {
    return;
  }

  const nextExpiryMs = Math.min(nowMs + SESSION_TTL_SECONDS * 1000, maxAllowedMs);
  if (nextExpiryMs - expiresMs <= 60_000) {
    return;
  }

  await updateDbSessionExpiry(dbSession.id, new Date(nextExpiryMs)).catch(() => {});
  if (sendCookie) {
    const remainingSec = Math.max(60, Math.floor((nextExpiryMs - nowMs) / 1000));
    setSessionCookie(req, res, cookieName, rawToken, remainingSec);
  }
}

app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    await ensureDbReady();
    const body = req.body ?? {};
    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').toLowerCase().trim();
    const password = String(body.password || '');
    const mobileNumber = formatMobileDigits(String(body.mobileNumber || ''));
    const whatsappNumber = formatMobileDigits(String(body.whatsappNumber || mobileNumber));
    const fullAddress = String(body.fullAddress || '').trim();
    const city = String(body.city || '').trim();
    const state = String(body.state || '').trim();
    const pinCode = formatMobileDigits(String(body.pinCode || ''));

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'A valid email address is required.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }
    if (mobileNumber.length < 10) {
      res.status(400).json({ error: 'A valid 10-digit mobile number is required.' });
      return;
    }

    const existing = await getUserByEmail(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
      return;
    }

    const user = await createCustomerAccount({
      uid: `cust_${crypto.randomUUID()}`,
      email,
      passwordHash: hashPassword(password),
      fullName,
      mobileNumber,
      whatsappNumber: whatsappNumber || mobileNumber,
      fullAddress,
      city,
      state,
      pinCode,
    });

    const token = await issuePersistedSession({
      req,
      res,
      cookieName: CUSTOMER_COOKIE_NAME,
      userId: user.id,
      role: 'customer',
      email: user.email,
    });

    const { passwordHash: _ph, ...safeUser } = user;
    res.status(201).json({ token, user: safeUser });
  } catch (error: unknown) {
    respondWithSafeRouteError(res, error, 'Registration failed', '/api/auth/register');
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    await ensureDbReady();
    const body = req.body ?? {};
    const email = String(body.email || '').toLowerCase().trim();
    const password = String(body.password || '');

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const user = await getUserByEmail(email);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.isBlocked) {
      res.status(403).json({ error: 'Your account is currently suspended. Contact support.' });
      return;
    }

    if (user.role === 'admin') {
      res.status(403).json({
        error: 'Administrator accounts must sign in through the Admin Panel (/admin/login).',
      });
      return;
    }

    const token = await issuePersistedSession({
      req,
      res,
      cookieName: CUSTOMER_COOKIE_NAME,
      userId: user.id,
      role: 'customer',
      email: user.email,
    });

    const { passwordHash: _ph, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (error: unknown) {
    respondWithSafeRouteError(res, error, 'Login failed', '/api/auth/login');
  }
});

app.get('/api/auth/session', async (req, res) => {
  try {
    await ensureDbReady();
    const authHeader = req.headers.authorization;
    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice('Bearer '.length).trim();
    } else {
      const cookies = parseCookies(req.headers.cookie);
      token = cookies[CUSTOMER_COOKIE_NAME] || '';
    }
    if (!token) {
      res.json({ authenticated: false, user: null });
      return;
    }
    const resolved = await resolveTokenWithMeta(token);
    if (!resolved || resolved.user.isBlocked || resolved.user.role === 'admin' || !resolved.user.id) {
      if (!authHeader) clearSessionCookie(req, res, CUSTOMER_COOKIE_NAME);
      res.json({ authenticated: false, user: null });
      return;
    }
    const dbUser = await getUserById(resolved.user.id);
    if (!dbUser || dbUser.isBlocked) {
      if (!authHeader) clearSessionCookie(req, res, CUSTOMER_COOKIE_NAME);
      res.json({ authenticated: false, user: null });
      return;
    }
    if (resolved.dbSession) {
      await maybeRenewDbSession({
        dbSession: resolved.dbSession,
        req,
        res,
        cookieName: CUSTOMER_COOKIE_NAME,
        rawToken: token,
        sendCookie: !authHeader,
      });
    }
    const { passwordHash: _ph, ...safeUser } = dbUser;
    res.json({ authenticated: true, user: safeUser });
  } catch (err) {
    const diag = formatSafeDbError(err);
    console.error(`[/api/auth/session] [${diag.code}] ${diag.reason}`);
    res.status(503).json({ error: 'Database temporarily unavailable. Please try again.' });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const cookies = parseCookies(req.headers.cookie);
    const hasCookie = Boolean(cookies[CUSTOMER_COOKIE_NAME]);
    if (hasCookie && !authHeader && !verifyCsrfForCookieMutation(req)) {
      res.status(403).json({ error: 'CSRF validation failed.' });
      return;
    }
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : cookies[CUSTOMER_COOKIE_NAME] || '';
    if (token) {
      await deleteDbSessionByTokenHash(hashTokenSha256(token)).catch(() => {});
    }
    clearSessionCookie(req, res, CUSTOMER_COOKIE_NAME);
    res.json({ loggedOut: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Logout failed';
    res.status(500).json({ error: message });
  }
});

app.post('/api/auth/forgot-password', authLimiter, async (req, res) => {
  try {
    const body = req.body ?? {};
    const firebaseIdToken = String(body.firebaseIdToken || '').trim();
    const newPassword = String(body.newPassword || '');
    const emailInput = String(body.email || '').toLowerCase().trim();

    // Path 1: Ownership verified via Firebase Google Sign-In
    if (firebaseIdToken) {
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters long.' });
        return;
      }
      const decoded = await adminAuth.verifyIdToken(firebaseIdToken);
      const verifiedEmail = (decoded.email || '').toLowerCase().trim();
      if (!verifiedEmail || decoded.email_verified === false) {
        res.status(403).json({ error: 'Verified Google email ownership is required.' });
        return;
      }
      if (emailInput && emailInput !== verifiedEmail) {
        res.status(403).json({ error: 'Verified email does not match the requested account.' });
        return;
      }
      const user = await getUserByEmail(verifiedEmail);
      if (user && user.role === 'customer' && !user.isBlocked) {
        await updateUserPassword(user.id, hashPassword(newPassword), false);
        await deleteUserSessions(user.id);
      }
      // Never disclose whether an arbitrary email had a pre-existing password account
      res.json({
        reset: true,
        message: 'If a matching customer account exists, its password has been updated.',
      });
      return;
    }

    // Path 2: Token request without exposing account existence
    if (!emailInput || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const existing = await getUserByEmail(emailInput);
    if (existing && existing.role === 'customer' && !existing.isBlocked) {
      const rawToken = generateOpaqueToken();
      await createPasswordResetToken({
        email: existing.email,
        tokenHash: hashTokenSha256(rawToken),
        scope: 'customer',
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
    }
    res.json({
      requested: true,
      message:
        'If an account exists for this email, verify ownership using Google Sign-In below or submit your reset token to set a new password.',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to process password reset.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token || newPassword.length < 6) {
      res.status(400).json({
        error: 'Valid reset token and a new password (min 6 characters) are required.',
      });
      return;
    }
    const consumed = await consumePasswordResetToken({
      tokenHash: hashTokenSha256(token),
      scope: 'customer',
    });
    if (!consumed) {
      res.status(400).json({ error: 'Invalid or expired password reset token.' });
      return;
    }
    const user = await getUserByEmail(consumed.email);
    if (!user || user.role !== 'customer' || user.isBlocked) {
      res.status(400).json({ error: 'Invalid or expired password reset token.' });
      return;
    }
    await updateUserPassword(user.id, hashPassword(newPassword), false);
    await deleteUserSessions(user.id);
    res.json({ reset: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Password reset failed.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/auth/firebase-sync', authLimiter, requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureDbReady();
    if (!req.authUser?.id) {
      res.status(400).json({ error: 'Invalid user session.' });
      return;
    }
    const dbUser = await getUserById(req.authUser.id);
    if (!dbUser) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }

    const cookieName = dbUser.role === 'admin' ? ADMIN_COOKIE_NAME : CUSTOMER_COOKIE_NAME;
    const cookies = parseCookies(req.headers.cookie);
    const existingCookieToken = cookies[cookieName] || '';
    let existingValid = false;
    if (existingCookieToken) {
      const existingResolved = await resolveTokenWithMeta(existingCookieToken).catch(() => null);
      if (
        existingResolved &&
        existingResolved.user.id === dbUser.id &&
        existingResolved.user.role === dbUser.role
      ) {
        existingValid = true;
      }
    }

    const sessionToken = existingValid
      ? undefined
      : await issuePersistedSession({
          req,
          res,
          cookieName,
          userId: dbUser.id,
          role: dbUser.role === 'admin' ? 'admin' : 'customer',
          email: dbUser.email,
        });

    const { passwordHash: _ph, ...safeUser } = dbUser;
    res.json({
      user: safeUser,
      ...(sessionToken ? { token: sessionToken } : {}),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to synchronize account';
    res.status(500).json({ error: message });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.authUser) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    if (req.authUser.uid === 'admin-console') {
      res.json({
        user: {
          id: 0,
          uid: 'admin-console',
          email: req.authUser.email,
          fullName: 'AUTONEX AI Administrator',
          role: 'admin',
          isBlocked: false,
          mustChangePassword: req.authUser.mustChangePassword,
        },
      });
      return;
    }
    if (!req.authUser.id) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const dbUser = await getUserById(req.authUser.id);
    if (!dbUser) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const { passwordHash: _ph, ...safeUser } = dbUser;
    res.json({ user: safeUser });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load profile';
    res.status(500).json({ error: message });
  }
});

app.put('/api/customer/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.authUser?.id || req.authUser.role === 'admin') {
      res.status(403).json({ error: 'Customer profile updates require a customer account.' });
      return;
    }
    const body = req.body ?? {};
    const fullName = String(body.fullName || '').trim();
    const mobileNumber = formatMobileDigits(String(body.mobileNumber || ''));
    const whatsappNumber = formatMobileDigits(String(body.whatsappNumber || ''));
    const fullAddress = String(body.fullAddress || '').trim();
    const city = String(body.city || '').trim();
    const state = String(body.state || '').trim();
    const pinCode = formatMobileDigits(String(body.pinCode || ''));

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    const updated = await updateCustomerProfile(req.authUser.id, {
      fullName,
      mobileNumber,
      whatsappNumber,
      fullAddress,
      city,
      state,
      pinCode,
    });

    const { passwordHash: _ph, ...safeUser } = updated;
    res.json({ user: safeUser });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update profile';
    res.status(500).json({ error: message });
  }
});

app.get('/api/customer/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.authUser?.id) {
      res.json([]);
      return;
    }
    const customerOrders = await getOrdersByUserId(req.authUser.id);
    res.json(customerOrders);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch orders';
    res.status(500).json({ error: message });
  }
});

// ==================== ADMIN AUTH & CONSOLE ROUTES ====================

async function buildAdminSessionResponse(req: express.Request, res: express.Response) {
  await ensureDbReady();
  const adminUser = await ensureAdminAccountBootstrapped(hashPassword);
  const settings = await getOrCreateWebsiteSettings();
  const envPasscodeSet = Boolean(
    (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim()) ||
      (process.env.ADMIN_INITIAL_PASSWORD && process.env.ADMIN_INITIAL_PASSWORD.trim())
  );
  const dbClaimed = Boolean(
    (adminUser?.passwordHash && adminUser.passwordHash.length > 0) ||
      (settings.adminPasswordHash && settings.adminPasswordHash.length > 0)
  );

  const authHeader = req.headers.authorization;
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[ADMIN_COOKIE_NAME] || '';
  }

  let authenticated = false;
  let mustChangePassword = false;
  let sessionUser: {
    id: number;
    uid: string;
    email: string;
    fullName: string;
    role: string;
    mustChangePassword: boolean;
  } | null = null;

  if (token) {
    const resolved = await resolveTokenWithMeta(token);
    if (resolved && !resolved.user.isBlocked && resolved.user.role === 'admin') {
      const envPasscodeActive = Boolean((process.env.ADMIN_PASSCODE || '').trim());
      authenticated = true;
      mustChangePassword = envPasscodeActive ? false : resolved.user.mustChangePassword;
      sessionUser = {
        id: resolved.user.id ?? 0,
        uid: resolved.user.uid,
        email: resolved.user.email,
        fullName: settings.adminName || 'AUTONEX AI Administrator',
        role: 'admin',
        mustChangePassword,
      };
      if (resolved.dbSession) {
        await maybeRenewDbSession({
          dbSession: resolved.dbSession,
          req,
          res,
          cookieName: ADMIN_COOKIE_NAME,
          rawToken: token,
          sendCookie: !authHeader,
        });
      }
    } else if (!authHeader) {
      clearSessionCookie(req, res, ADMIN_COOKIE_NAME);
    }
  }

  return {
    hasPasscodeConfigured: envPasscodeSet || dbClaimed,
    needsFirstRunClaim: !envPasscodeSet && !dbClaimed,
    authenticated,
    mustChangePassword,
    user: sessionUser,
  };
}

app.get('/api/admin/auth-status', async (req, res) => {
  try {
    res.json(await buildAdminSessionResponse(req, res));
  } catch (error: unknown) {
    const diag = formatSafeDbError(error);
    console.error(`[/api/admin/auth-status] [${diag.code}] ${diag.reason}`);
    if (
      error instanceof SessionBackendUnavailableError ||
      error instanceof DatabaseUnavailableError ||
      diag.isConnectivityError
    ) {
      res.status(503).json({ error: 'Database temporarily unavailable. Please try again.' });
      return;
    }
    const rawMsg = error instanceof Error ? error.message.trim() : '';
    res.status(503).json({ error: rawMsg || 'Database temporarily unavailable. Please try again.' });
  }
});

app.get('/api/admin/session', async (req, res) => {
  try {
    res.json(await buildAdminSessionResponse(req, res));
  } catch (error: unknown) {
    const diag = formatSafeDbError(error);
    console.error(`[/api/admin/session] [${diag.code}] ${diag.reason}`);
    if (
      error instanceof SessionBackendUnavailableError ||
      error instanceof DatabaseUnavailableError ||
      diag.isConnectivityError
    ) {
      res.status(503).json({ error: 'Database temporarily unavailable. Please try again.' });
      return;
    }
    const rawMsg = error instanceof Error ? error.message.trim() : '';
    res.status(503).json({ error: rawMsg || 'Database temporarily unavailable. Please try again.' });
  }
});

app.post('/api/admin/claim', authLimiter, async (req, res) => {
  try {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      res.status(403).json({
        error: 'Admin passcode is already configured via environment variables.',
      });
      return;
    }

    await ensureDbReady();
    const adminUser = await ensureAdminAccountBootstrapped(hashPassword);
    const settings = await getOrCreateWebsiteSettings();
    if (
      (adminUser?.passwordHash && adminUser.passwordHash.length > 0) ||
      (settings.adminPasswordHash && settings.adminPasswordHash.length > 0)
    ) {
      res.status(403).json({
        error: 'Admin password has already been initialized. Please use Admin Login.',
      });
      return;
    }

    const emailInput = String(req.body?.email || '').toLowerCase().trim();
    const password = String(req.body?.password || '').trim();
    if (emailInput && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput)) {
      res.status(400).json({ error: 'Please provide a valid admin email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Admin password must be at least 8 characters long.' });
      return;
    }

    const expectedAdminEmail = (
      process.env.ADMIN_EMAIL ||
      settings.adminEmail ||
      'deepakdas2357937738@gmail.com'
    )
      .toLowerCase()
      .trim();

    if (emailInput && emailInput !== expectedAdminEmail) {
      res.status(403).json({
        error: 'Only the configured administrator email can initialize the Admin Panel.',
      });
      return;
    }

    const hashed = hashPassword(password);
    await updateWebsiteSettings({
      adminEmail: expectedAdminEmail,
      adminPasswordHash: hashed,
    });
    if (adminUser) {
      await updateUserPassword(adminUser.id, hashed, false);
    }

    const token = await issuePersistedSession({
      req,
      res,
      cookieName: ADMIN_COOKIE_NAME,
      userId: adminUser?.id ?? null,
      role: 'admin',
      email: expectedAdminEmail,
    });

    res.status(201).json({
      token,
      user: {
        id: adminUser?.id ?? 0,
        uid: adminUser?.uid ?? 'admin-console',
        email: expectedAdminEmail,
        fullName: settings.adminName || 'AUTONEX AI Administrator',
        role: 'admin',
        mustChangePassword: false,
      },
    });
  } catch (error: unknown) {
    respondWithSafeRouteError(res, error, 'Failed to claim admin access', '/api/admin/claim');
  }
});

app.post('/api/admin/login', authLimiter, async (req, res) => {
  try {
    const emailInput = String(req.body?.email || '').toLowerCase().trim();
    const passcode = String(req.body?.password || '');
    if (!emailInput || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput) || !passcode) {
      res.status(400).json({ error: 'Admin email and password are required.' });
      return;
    }

    await ensureDbReady();
    const adminUser = await ensureAdminAccountBootstrapped(hashPassword);
    const settings = await getOrCreateWebsiteSettings();
    const expectedAdminEmail = (
      process.env.ADMIN_EMAIL ||
      settings.adminEmail ||
      'deepakdas2357937738@gmail.com'
    )
      .toLowerCase()
      .trim();

    if (emailInput !== expectedAdminEmail) {
      res.status(401).json({ error: 'Invalid administrator email or password.' });
      return;
    }

    const dbAdmin = (await getAdminUserByEmail(expectedAdminEmail)) || adminUser;
    if (!dbAdmin || dbAdmin.role !== 'admin') {
      res.status(403).json({ error: 'Administrator account privileges are required.' });
      return;
    }
    if (dbAdmin.isBlocked) {
      res.status(403).json({ error: 'Administrator account is suspended.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const storedHash = dbAdmin.passwordHash || settings.adminPasswordHash || '';
    let authorized = false;

    if (envPasscode) {
      const a = Buffer.from(passcode, 'utf8');
      const b = Buffer.from(envPasscode, 'utf8');
      authorized = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (!storedHash) {
      res.status(400).json({
        error: 'Admin password not yet set. Please complete the first-run setup.',
      });
      return;
    } else {
      authorized = verifyPassword(passcode, storedHash);
    }

    if (!authorized) {
      res.status(401).json({ error: 'Invalid administrator email or password.' });
      return;
    }

    const token = await issuePersistedSession({
      req,
      res,
      cookieName: ADMIN_COOKIE_NAME,
      userId: dbAdmin.id,
      role: 'admin',
      email: expectedAdminEmail,
    });

    res.json({
      token,
      user: {
        id: dbAdmin.id,
        uid: dbAdmin.uid,
        email: expectedAdminEmail,
        fullName: settings.adminName || dbAdmin.fullName || 'AUTONEX AI Administrator',
        role: 'admin',
        mustChangePassword: envPasscode ? false : dbAdmin.mustChangePassword,
      },
    });
  } catch (error: unknown) {
    respondWithSafeRouteError(res, error, 'Admin login failed', '/api/admin/login');
  }
});

app.post('/api/admin/logout', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const cookies = parseCookies(req.headers.cookie);
    const hasCookie = Boolean(cookies[ADMIN_COOKIE_NAME]);
    if (hasCookie && !authHeader && !verifyCsrfForCookieMutation(req)) {
      res.status(403).json({ error: 'CSRF validation failed.' });
      return;
    }
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : cookies[ADMIN_COOKIE_NAME] || '';
    if (token) {
      await deleteDbSessionByTokenHash(hashTokenSha256(token)).catch(() => {});
    }
    clearSessionCookie(req, res, ADMIN_COOKIE_NAME);
    res.json({ loggedOut: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Admin logout failed';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/change-password', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '').trim();
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New admin password must be at least 8 characters.' });
      return;
    }

    const settings = await getOrCreateWebsiteSettings();
    const expectedEmail = (
      process.env.ADMIN_EMAIL ||
      settings.adminEmail ||
      'deepakdas2357937738@gmail.com'
    )
      .toLowerCase()
      .trim();
    const dbAdmin = await getAdminUserByEmail(expectedEmail);
    const storedHash = dbAdmin?.passwordHash || settings.adminPasswordHash || '';

    if (storedHash && !verifyPassword(currentPassword, storedHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const nextHash = hashPassword(newPassword);
    await updateWebsiteSettings({ adminPasswordHash: nextHash });
    if (dbAdmin) {
      await updateUserPassword(dbAdmin.id, nextHash, false);
      await deleteUserSessions(dbAdmin.id);
    }

    const token = await issuePersistedSession({
      req,
      res,
      cookieName: ADMIN_COOKIE_NAME,
      userId: dbAdmin?.id ?? null,
      role: 'admin',
      email: expectedEmail,
    });

    res.json({
      changed: true,
      token,
      user: {
        id: dbAdmin?.id ?? 0,
        uid: dbAdmin?.uid ?? 'admin-console',
        email: expectedEmail,
        fullName: settings.adminName || 'AUTONEX AI Administrator',
        role: 'admin',
        mustChangePassword: false,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to change admin password';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/forgot-password', authLimiter, async (req, res) => {
  try {
    const idToken = String(req.body?.firebaseIdToken || '').trim();
    const newPassword = String(req.body?.newPassword || '').trim();

    if (!idToken) {
      res.status(400).json({
        error: 'Verify ownership with your authorized Admin Google account to reset password.',
      });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New admin password must be at least 8 characters.' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const verifiedEmail = (decoded.email || '').toLowerCase().trim();
    if (!verifiedEmail || decoded.email_verified === false) {
      res.status(403).json({ error: 'Verified Google email ownership is required.' });
      return;
    }

    const settings = await getOrCreateWebsiteSettings();
    const expectedAdminEmail = (
      process.env.ADMIN_EMAIL ||
      settings.adminEmail ||
      'deepakdas2357937738@gmail.com'
    )
      .toLowerCase()
      .trim();

    if (verifiedEmail !== expectedAdminEmail) {
      res.status(403).json({
        error: 'Verified Google account does not match the authorized administrator.',
      });
      return;
    }

    if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim()) {
      res.status(400).json({
        error:
          'ADMIN_PASSCODE is managed via environment secrets. Update ADMIN_PASSCODE in Secrets or sign in with your Google Admin account.',
      });
      return;
    }

    const nextHash = hashPassword(newPassword);
    await updateWebsiteSettings({ adminPasswordHash: nextHash });
    const dbAdmin = await getAdminUserByEmail(expectedAdminEmail);
    if (dbAdmin) {
      await updateUserPassword(dbAdmin.id, nextHash, false);
      await deleteUserSessions(dbAdmin.id);
    }
    res.json({ reset: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Password reset failed.';
    res.status(401).json({ error: message });
  }
});

app.get('/api/admin/profile', requireAdmin, async (_req, res) => {
  try {
    const settings = await getOrCreateWebsiteSettings();
    res.json({
      adminName: settings.adminName,
      adminEmail: settings.adminEmail,
      envPasscodeManaged: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim()),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load admin profile';
    res.status(500).json({ error: message });
  }
});

app.put('/api/admin/profile', requireAdmin, async (req, res) => {
  try {
    const b = req.body ?? {};
    const adminName = String(b.adminName || '').trim();
    const adminEmail = String(b.adminEmail || '').toLowerCase().trim();
    const currentPassword = String(b.currentPassword || '');
    const newPassword = String(b.newPassword || '').trim();

    if (!adminName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      res.status(400).json({ error: 'Valid admin name and email are required.' });
      return;
    }

    const settings = await getOrCreateWebsiteSettings();
    const expectedAdminEmail = (
      process.env.ADMIN_EMAIL ||
      settings.adminEmail ||
      'deepakdas2357937738@gmail.com'
    )
      .toLowerCase()
      .trim();
    const dbAdmin =
      (await getAdminUserByEmail(expectedAdminEmail)) ||
      (await getAdminUserByEmail(settings.adminEmail));
    const updates: Record<string, string> = { adminName, adminEmail };

    if (newPassword) {
      if (process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim()) {
        res.status(400).json({
          error: 'Admin password is managed via the ADMIN_PASSCODE environment variable.',
        });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }
      const existingHash = dbAdmin?.passwordHash || settings.adminPasswordHash || '';
      if (existingHash && !verifyPassword(currentPassword, existingHash)) {
        res.status(401).json({ error: 'Current admin password is incorrect.' });
        return;
      }
      const nextHash = hashPassword(newPassword);
      updates.adminPasswordHash = nextHash;
      if (dbAdmin) {
        await updateUserPassword(dbAdmin.id, nextHash, false);
      }
    }

    const updated = await updateWebsiteSettings(updates);
    res.json({
      adminName: updated.adminName,
      adminEmail: updated.adminEmail,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update admin profile';
    res.status(500).json({ error: message });
  }
});

app.get('/api/admin/dashboard', requireAdmin, async (_req, res) => {
  try {
    await ensureInitialCatalog();
    const stats = await getAdminDashboardStats();
    res.json(stats);
  } catch (error: unknown) {
    respondWithSafeRouteError(
      res,
      error,
      'Failed to load dashboard metrics',
      '/api/admin/dashboard'
    );
  }
});

// Admin Upload
app.post('/api/admin/upload', requireAdmin, (req, res) => {
  let aborted = false;
  req.on('aborted', () => {
    aborted = true;
  });

  upload.single('file')(req, res, async (err) => {
    if (err) {
      if (req.file) {
        await unlinkIfExists(path.resolve(UPLOAD_DIR, req.file.filename));
      }
      const msg =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'File exceeds maximum upload limit (100 MB for MP4 video, 10 MB for images).'
          : err.message || 'File upload failed';
      res.status(400).json({ error: msg });
      return;
    }

    if (aborted || !req.file || req.file.size <= 0) {
      if (req.file) {
        await unlinkIfExists(path.resolve(UPLOAD_DIR, req.file.filename));
      }
      if (!res.headersSent) {
        res.status(400).json({ error: 'Incomplete or empty file upload discarded.' });
      }
      return;
    }

    const resolved = path.resolve(UPLOAD_DIR, req.file.filename);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid file destination.' });
      return;
    }

    const isImage = req.file.mimetype.startsWith('image/');
    if (isImage && req.file.size > MAX_IMAGE_SIZE_BYTES) {
      await unlinkIfExists(resolved);
      res.status(400).json({ error: 'Image file size must be 10 MB or less.' });
      return;
    }

    res.status(201).json({
      url: `/uploads/${req.file.filename}`,
      filename: req.file.filename,
      originalName: req.file.originalname || req.file.filename,
      mimetype: req.file.mimetype,
      size: req.file.size,
    });
  });
});

app.delete('/api/admin/upload', requireAdmin, async (req, res) => {
  try {
    const urlParam =
      typeof req.query.url === 'string'
        ? req.query.url
        : typeof req.body?.url === 'string'
          ? req.body.url
          : '';
    const resolved = resolveUploadFilePath(urlParam);
    if (!resolved) {
      res.status(400).json({ error: 'Valid /uploads/ file path is required.' });
      return;
    }
    const referenced = await isUploadUrlReferenced(urlParam);
    if (referenced) {
      res.json({ deleted: false, reason: 'Still referenced by a saved record.' });
      return;
    }
    await unlinkIfExists(resolved);
    res.json({ deleted: true, url: urlParam });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete uploaded file';
    res.status(500).json({ error: message });
  }
});

// Admin Products
app.get('/api/admin/products', requireAdmin, async (_req, res) => {
  try {
    await ensureInitialCatalog();
    const [rawSettings, items, allOffers] = await Promise.all([
      getOrCreateWebsiteSettings(),
      getAllProductsAdmin(),
      getAllMonthlyOffers(),
    ]);
    const settings = await ensureExchangeRateFresh(rawSettings);
    const rate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;
    const nowMs = Date.now();
    const activeMonthlyOffers = allOffers
      .filter((o) => o.isActive)
      .map((o) => {
        const w = isWindowActive(o.startDate, o.endDate, o.startTime, o.endTime, nowMs);
        return { ...o, windowActive: w.active, endsAt: w.endsAt };
      })
      .filter((o) => o.windowActive);

    res.json(items.map((p) => enrichProduct(p, activeMonthlyOffers, nowMs, rate)));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch products';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/products', requireAdmin, async (req, res) => {
  try {
    const b = req.body ?? {};
    const title = String(b.title || '').trim();
    const category = String(b.category || 'n8n_workflows').trim();
    const description = String(b.description || '').trim();
    const settings = await getOrCreateWebsiteSettings();
    const rate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;
    const baseCurrency = b.baseCurrency === 'USD' ? 'USD' : 'INR';

    let originalPrice = Math.max(0, Math.round(Number(b.originalPrice) || 0));
    let discountedPrice = Math.max(0, Math.round(Number(b.discountedPrice ?? originalPrice) || 0));
    let originalPriceUsd = Math.max(0, roundUsdServer(Number(b.originalPriceUsd) || 0));
    let discountedPriceUsd = Math.max(
      0,
      roundUsdServer(Number(b.discountedPriceUsd ?? originalPriceUsd) || 0)
    );

    if (baseCurrency === 'USD') {
      if (originalPriceUsd <= 0 && originalPrice > 0) {
        originalPriceUsd = roundUsdServer(originalPrice / rate);
      }
      if (discountedPriceUsd <= 0 && discountedPrice > 0) {
        discountedPriceUsd = roundUsdServer(discountedPrice / rate);
      }
      originalPrice = Math.round(originalPriceUsd * rate);
      discountedPrice = Math.round(discountedPriceUsd * rate);
    } else {
      originalPriceUsd = roundUsdServer(originalPrice / rate);
      discountedPriceUsd = roundUsdServer(discountedPrice / rate);
    }

    const discountPercentage =
      originalPrice > 0
        ? Math.max(0, Math.min(95, Math.round(((originalPrice - discountedPrice) / originalPrice) * 100)))
        : 0;
    const imageUrl =
      sanitizeUrl(b.imageUrl) || '/src/assets/images/cat_n8n_workflows_1796212536522.jpg';
    const demoVideoUrl = sanitizeUrl(b.demoVideoUrl);
    const demoVideoPosterUrl = sanitizeUrl(b.demoVideoPosterUrl);
    const demoVideoFileName = demoVideoUrl ? String(b.demoVideoFileName || '').trim() : '';
    const demoVideoSize = demoVideoUrl ? Math.max(0, Number(b.demoVideoSize) || 0) : 0;
    const demoPreviewUrl = sanitizeUrl(b.demoPreviewUrl);
    const features = Array.isArray(b.features)
      ? b.features.map((f: unknown) => String(f).trim()).filter(Boolean)
      : [];

    if (!title || !description) {
      res.status(400).json({ error: 'Product title and description are required.' });
      return;
    }

    const baseSlug = slugify(title) || 'product';
    const slug = `${baseSlug}-${crypto.randomInt(100, 999)}`;

    const created = await createProduct({
      slug,
      title,
      category,
      description,
      baseCurrency,
      originalPrice,
      discountedPrice,
      originalPriceUsd,
      discountedPriceUsd,
      discountPercentage,
      imageUrl,
      demoVideoUrl,
      demoVideoPosterUrl,
      demoVideoFileName,
      demoVideoSize,
      demoPreviewUrl,
      features,
      slideCount: b.slideCount ? Number(b.slideCount) : null,
      deliveryTime: String(b.deliveryTime || 'Instant / 24h').trim(),
      isActive: b.isActive !== undefined ? Boolean(b.isActive) : true,
      isFeatured: Boolean(b.isFeatured),
      isNewArrival: Boolean(b.isNewArrival),
      isBestSeller: Boolean(b.isBestSeller),
      offerStartDate: String(b.offerStartDate || '').trim(),
      offerEndDate: String(b.offerEndDate || '').trim(),
      offerStartTime: String(b.offerStartTime || '00:00').trim(),
      offerEndTime: String(b.offerEndTime || '23:59').trim(),
    });
    res.status(201).json(enrichProduct(created, [], Date.now(), rate));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create product';
    res.status(500).json({ error: message });
  }
});

app.put('/api/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const existing = await getProductById(id);
    if (!existing) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const settings = await getOrCreateWebsiteSettings();
    const rate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;
    const b = req.body ?? {};
    const updates: Record<string, unknown> = {};
    if (b.title !== undefined) updates.title = String(b.title).trim();
    if (b.category !== undefined) updates.category = String(b.category).trim();
    if (b.description !== undefined) updates.description = String(b.description).trim();

    const nextBaseCurrency =
      b.baseCurrency === 'USD'
        ? 'USD'
        : b.baseCurrency === 'INR'
          ? 'INR'
          : existing.baseCurrency === 'USD'
            ? 'USD'
            : 'INR';

    const priceTouched =
      b.baseCurrency !== undefined ||
      b.originalPrice !== undefined ||
      b.discountedPrice !== undefined ||
      b.originalPriceUsd !== undefined ||
      b.discountedPriceUsd !== undefined;

    if (priceTouched) {
      updates.baseCurrency = nextBaseCurrency;
      if (nextBaseCurrency === 'USD') {
        const origUsd =
          b.originalPriceUsd !== undefined
            ? Math.max(0, roundUsdServer(Number(b.originalPriceUsd) || 0))
            : existing.originalPriceUsd > 0
              ? existing.originalPriceUsd
              : roundUsdServer(existing.originalPrice / rate);
        const discUsd =
          b.discountedPriceUsd !== undefined
            ? Math.max(0, roundUsdServer(Number(b.discountedPriceUsd) || 0))
            : existing.discountedPriceUsd > 0
              ? existing.discountedPriceUsd
              : roundUsdServer(existing.discountedPrice / rate);
        const origInr = Math.round(origUsd * rate);
        const discInr = Math.round(discUsd * rate);
        updates.originalPriceUsd = origUsd;
        updates.discountedPriceUsd = discUsd;
        updates.originalPrice = origInr;
        updates.discountedPrice = discInr;
        updates.discountPercentage =
          origInr > 0
            ? Math.max(0, Math.min(95, Math.round(((origInr - discInr) / origInr) * 100)))
            : 0;
      } else {
        const origInr =
          b.originalPrice !== undefined
            ? Math.max(0, Math.round(Number(b.originalPrice) || 0))
            : existing.originalPrice;
        const discInr =
          b.discountedPrice !== undefined
            ? Math.max(0, Math.round(Number(b.discountedPrice) || 0))
            : existing.discountedPrice;
        updates.originalPrice = origInr;
        updates.discountedPrice = discInr;
        updates.originalPriceUsd = roundUsdServer(origInr / rate);
        updates.discountedPriceUsd = roundUsdServer(discInr / rate);
        updates.discountPercentage =
          origInr > 0
            ? Math.max(0, Math.min(95, Math.round(((origInr - discInr) / origInr) * 100)))
            : 0;
      }
    }

    if (b.imageUrl !== undefined) updates.imageUrl = sanitizeUrl(b.imageUrl);
    if (b.demoVideoUrl !== undefined) {
      const nextVideoUrl = sanitizeUrl(b.demoVideoUrl);
      updates.demoVideoUrl = nextVideoUrl;
      if (!nextVideoUrl) {
        updates.demoVideoFileName = '';
        updates.demoVideoSize = 0;
      }
    }
    if (b.demoVideoPosterUrl !== undefined) {
      updates.demoVideoPosterUrl = sanitizeUrl(b.demoVideoPosterUrl);
    }
    if (b.demoVideoFileName !== undefined && updates.demoVideoFileName === undefined) {
      updates.demoVideoFileName = String(b.demoVideoFileName || '').trim();
    }
    if (b.demoVideoSize !== undefined && updates.demoVideoSize === undefined) {
      updates.demoVideoSize = Math.max(0, Number(b.demoVideoSize) || 0);
    }
    if (b.demoPreviewUrl !== undefined) updates.demoPreviewUrl = sanitizeUrl(b.demoPreviewUrl);
    if (b.features !== undefined && Array.isArray(b.features)) {
      updates.features = b.features.map((f: unknown) => String(f).trim()).filter(Boolean);
    }
    if (b.slideCount !== undefined) {
      updates.slideCount = b.slideCount ? Number(b.slideCount) : null;
    }
    if (b.deliveryTime !== undefined) updates.deliveryTime = String(b.deliveryTime).trim();
    if (b.isActive !== undefined) updates.isActive = Boolean(b.isActive);
    if (b.isFeatured !== undefined) updates.isFeatured = Boolean(b.isFeatured);
    if (b.isNewArrival !== undefined) updates.isNewArrival = Boolean(b.isNewArrival);
    if (b.isBestSeller !== undefined) updates.isBestSeller = Boolean(b.isBestSeller);
    if (b.offerStartDate !== undefined) updates.offerStartDate = String(b.offerStartDate).trim();
    if (b.offerEndDate !== undefined) updates.offerEndDate = String(b.offerEndDate).trim();
    if (b.offerStartTime !== undefined) updates.offerStartTime = String(b.offerStartTime).trim();
    if (b.offerEndTime !== undefined) updates.offerEndTime = String(b.offerEndTime).trim();

    const updated = await updateProduct(id, updates);
    if (!updated) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    if (existing.imageUrl && existing.imageUrl !== updated.imageUrl) {
      await safeDeleteUnusedUpload(existing.imageUrl);
    }
    if (existing.demoVideoUrl && existing.demoVideoUrl !== updated.demoVideoUrl) {
      await safeDeleteUnusedUpload(existing.demoVideoUrl);
    }
    if (
      existing.demoVideoPosterUrl &&
      existing.demoVideoPosterUrl !== updated.demoVideoPosterUrl
    ) {
      await safeDeleteUnusedUpload(existing.demoVideoPosterUrl);
    }

    res.json(enrichProduct(updated, [], Date.now(), rate));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update product';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const deleted = await deleteProduct(id);
    if (!deleted) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    await Promise.all([
      safeDeleteUnusedUpload(deleted.imageUrl),
      safeDeleteUnusedUpload(deleted.demoVideoUrl),
      safeDeleteUnusedUpload(deleted.demoVideoPosterUrl),
    ]);
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete product';
    res.status(500).json({ error: message });
  }
});

// Admin Orders
app.get('/api/admin/orders', requireAdmin, async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const list = await getOrdersAdmin(search, status);
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch orders';
    res.status(500).json({ error: message });
  }
});

function csvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

app.get('/api/admin/orders/export', requireAdmin, async (_req, res) => {
  try {
    const [settings, list] = await Promise.all([getOrCreateWebsiteSettings(), getOrdersAdmin()]);
    const fallbackRate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;
    const header = [
      'Order ID',
      'Date',
      'Customer Name',
      'Mobile',
      'WhatsApp',
      'Email',
      'Product ID',
      'Product',
      'Category',
      'Price (USD)',
      'Price (INR)',
      'Exchange Rate',
      'Recorded Payment (INR)',
      'Status',
      'Admin Notes',
    ]
      .map(csvCell)
      .join(',');

    const rows = list.map((o) => {
      const priceInr = o.productPriceInr > 0 ? o.productPriceInr : o.productPrice;
      const rate = o.exchangeRateUsed > 0 ? o.exchangeRateUsed : fallbackRate;
      const priceUsd =
        o.productPriceUsd > 0 ? o.productPriceUsd : roundUsdServer(priceInr / rate);
      return [
        o.orderNumber,
        new Date(o.createdAt).toISOString(),
        o.fullName,
        o.mobileNumber,
        o.whatsappNumber,
        o.email,
        o.productId ? `#${o.productId}` : '',
        o.productTitle,
        o.productCategory,
        `$${priceUsd.toFixed(2)}`,
        priceInr,
        rate,
        o.paidAmount,
        o.status,
        o.adminNotes,
      ]
        .map(csvCell)
        .join(',');
    });

    const csv = [header, ...rows].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="autonex-ai-orders.csv"');
    res.send(csv);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to export CSV';
    res.status(500).json({ error: message });
  }
});

const VALID_ORDER_STATUSES = new Set([
  'Pending',
  'Confirmed',
  'In Progress',
  'Completed',
  'Cancelled',
]);

app.patch('/api/admin/orders/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const b = req.body ?? {};
    if (b.status !== undefined && !VALID_ORDER_STATUSES.has(String(b.status))) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }
    const updated = await updateOrderAdmin(id, {
      status: b.status !== undefined ? String(b.status) : undefined,
      adminNotes: b.adminNotes !== undefined ? String(b.adminNotes) : undefined,
      paidAmount:
        b.paidAmount !== undefined ? Math.max(0, Number(b.paidAmount) || 0) : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update order';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/admin/orders/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const deleted = await deleteOrderAdmin(id);
    if (!deleted) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete order';
    res.status(500).json({ error: message });
  }
});

// Admin Banners
app.get('/api/admin/banners', requireAdmin, async (_req, res) => {
  try {
    const list = await getAllBannersAdmin();
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch banners';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/banners', requireAdmin, async (req, res) => {
  try {
    const b = req.body ?? {};
    const title = String(b.title || '').trim();
    const imageUrl =
      sanitizeUrl(b.imageUrl) || '/src/assets/images/promo_monthly_offer_1796212538649.jpg';
    const tabletImageUrl = sanitizeUrl(b.tabletImageUrl);
    const mobileImageUrl = sanitizeUrl(b.mobileImageUrl);
    if (!title) {
      res.status(400).json({ error: 'Banner title is required.' });
      return;
    }
    const created = await createBanner({
      title,
      subtitle: String(b.subtitle || '').trim(),
      imageUrl,
      tabletImageUrl,
      mobileImageUrl,
      buttonText: String(b.buttonText || 'Explore Offers').trim(),
      buttonLink: sanitizeUrl(b.buttonLink) || '/products',
      displayDuration: Math.max(2, Number(b.displayDuration) || 6),
      startDate: String(b.startDate || '').trim(),
      endDate: String(b.endDate || '').trim(),
      isActive: b.isActive !== undefined ? Boolean(b.isActive) : true,
      bannerType: String(b.bannerType || 'promotional').trim(),
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create banner';
    res.status(500).json({ error: message });
  }
});

app.put('/api/admin/banners/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid banner ID.' });
      return;
    }
    const existing = await getBannerById(id);
    if (!existing) {
      res.status(404).json({ error: 'Banner not found.' });
      return;
    }
    const b = req.body ?? {};
    const updated = await updateBanner(id, {
      ...(b.title !== undefined ? { title: String(b.title).trim() } : {}),
      ...(b.subtitle !== undefined ? { subtitle: String(b.subtitle).trim() } : {}),
      ...(b.imageUrl !== undefined ? { imageUrl: sanitizeUrl(b.imageUrl) } : {}),
      ...(b.tabletImageUrl !== undefined
        ? { tabletImageUrl: sanitizeUrl(b.tabletImageUrl) }
        : {}),
      ...(b.mobileImageUrl !== undefined
        ? { mobileImageUrl: sanitizeUrl(b.mobileImageUrl) }
        : {}),
      ...(b.buttonText !== undefined ? { buttonText: String(b.buttonText).trim() } : {}),
      ...(b.buttonLink !== undefined ? { buttonLink: sanitizeUrl(b.buttonLink) || '/products' } : {}),
      ...(b.displayDuration !== undefined
        ? { displayDuration: Math.max(2, Number(b.displayDuration) || 6) }
        : {}),
      ...(b.startDate !== undefined ? { startDate: String(b.startDate).trim() } : {}),
      ...(b.endDate !== undefined ? { endDate: String(b.endDate).trim() } : {}),
      ...(b.isActive !== undefined ? { isActive: Boolean(b.isActive) } : {}),
      ...(b.bannerType !== undefined ? { bannerType: String(b.bannerType).trim() } : {}),
    });
    if (!updated) {
      res.status(404).json({ error: 'Banner not found.' });
      return;
    }
    if (existing.imageUrl && existing.imageUrl !== updated.imageUrl) {
      await safeDeleteUnusedUpload(existing.imageUrl);
    }
    if (existing.tabletImageUrl && existing.tabletImageUrl !== updated.tabletImageUrl) {
      await safeDeleteUnusedUpload(existing.tabletImageUrl);
    }
    if (existing.mobileImageUrl && existing.mobileImageUrl !== updated.mobileImageUrl) {
      await safeDeleteUnusedUpload(existing.mobileImageUrl);
    }
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update banner';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/admin/banners/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const deleted = await deleteBanner(id);
    if (!deleted) {
      res.status(404).json({ error: 'Banner not found.' });
      return;
    }
    await Promise.all([
      safeDeleteUnusedUpload(deleted.imageUrl),
      safeDeleteUnusedUpload(deleted.tabletImageUrl),
      safeDeleteUnusedUpload(deleted.mobileImageUrl),
    ]);
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete banner';
    res.status(500).json({ error: message });
  }
});

// Admin Monthly Offers
app.get('/api/admin/offers', requireAdmin, async (_req, res) => {
  try {
    const list = await getAllMonthlyOffers();
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch offers';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/offers', requireAdmin, async (req, res) => {
  try {
    const b = req.body ?? {};
    const title = String(b.title || '').trim();
    const startDate = String(b.startDate || '').trim();
    const endDate = String(b.endDate || '').trim();
    if (!title || !startDate || !endDate) {
      res.status(400).json({ error: 'Offer title, start date, and end date are required.' });
      return;
    }
    const created = await createMonthlyOffer({
      title,
      subtitle: String(b.subtitle || '').trim(),
      discountPercentage: Math.max(1, Math.min(90, Number(b.discountPercentage) || 10)),
      startDate,
      endDate,
      startTime: String(b.startTime || '00:00').trim(),
      endTime: String(b.endTime || '23:59').trim(),
      bannerImageUrl:
        sanitizeUrl(b.bannerImageUrl) || '/src/assets/images/promo_monthly_offer_1796212538649.jpg',
      targetCategory: String(b.targetCategory || 'all').trim(),
      isActive: b.isActive !== undefined ? Boolean(b.isActive) : true,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create monthly offer';
    res.status(500).json({ error: message });
  }
});

app.put('/api/admin/offers/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body ?? {};
    const updated = await updateMonthlyOffer(id, {
      ...(b.title !== undefined ? { title: String(b.title).trim() } : {}),
      ...(b.subtitle !== undefined ? { subtitle: String(b.subtitle).trim() } : {}),
      ...(b.discountPercentage !== undefined
        ? { discountPercentage: Math.max(0, Math.min(90, Number(b.discountPercentage) || 0)) }
        : {}),
      ...(b.startDate !== undefined ? { startDate: String(b.startDate).trim() } : {}),
      ...(b.endDate !== undefined ? { endDate: String(b.endDate).trim() } : {}),
      ...(b.startTime !== undefined ? { startTime: String(b.startTime).trim() } : {}),
      ...(b.endTime !== undefined ? { endTime: String(b.endTime).trim() } : {}),
      ...(b.bannerImageUrl !== undefined ? { bannerImageUrl: sanitizeUrl(b.bannerImageUrl) } : {}),
      ...(b.targetCategory !== undefined ? { targetCategory: String(b.targetCategory).trim() } : {}),
      ...(b.isActive !== undefined ? { isActive: Boolean(b.isActive) } : {}),
    });
    if (!updated) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update offer';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/admin/offers/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const deleted = await deleteMonthlyOffer(id);
    if (!deleted) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete offer';
    res.status(500).json({ error: message });
  }
});

// Admin Customers
app.get('/api/admin/customers', requireAdmin, async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const list = await getCustomersAdmin(search);
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch customers';
    res.status(500).json({ error: message });
  }
});

app.patch('/api/admin/customers/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const isBlocked = Boolean(req.body?.isBlocked);
    const updated = await toggleCustomerBlocked(id, isBlocked);
    if (!updated) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    const { passwordHash: _ph, ...safeUser } = updated;
    res.json(safeUser);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update customer status';
    res.status(500).json({ error: message });
  }
});

// Admin Website Settings & Exchange Rate Configuration
app.get('/api/admin/settings', requireAdmin, async (_req, res) => {
  try {
    const settings = await ensureExchangeRateFresh(await getOrCreateWebsiteSettings());
    res.json(stripSettingsSecrets(settings));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch settings';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/exchange-rate/refresh', requireAdmin, async (_req, res) => {
  try {
    const liveRate = await fetchLiveUsdToInrRate();
    if (!liveRate) {
      res.status(503).json({
        error:
          'Live exchange rate service is temporarily unavailable. Your saved conversion rate remains active.',
      });
      return;
    }
    const updated = await updateWebsiteSettings({
      usdToInrRate: liveRate,
      exchangeRateSource: 'auto',
      exchangeRateUpdatedAt: new Date(),
    });
    res.json(stripSettingsSecrets(updated));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to refresh exchange rate';
    res.status(500).json({ error: message });
  }
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const b = req.body ?? {};
    const existing = await getOrCreateWebsiteSettings();
    const nextHeroVideoUrl =
      b.heroVideoUrl !== undefined ? sanitizeUrl(b.heroVideoUrl) : undefined;
    const nextHeroMobileVideoUrl =
      b.heroMobileVideoUrl !== undefined ? sanitizeUrl(b.heroMobileVideoUrl) : undefined;

    let exchangeRatePatch: {
      usdToInrRate?: number;
      exchangeRateSource?: string;
      exchangeRateUpdatedAt?: Date;
    } = {};

    if (b.usdToInrRate !== undefined || b.exchangeRateSource !== undefined) {
      const nextSource =
        b.exchangeRateSource === 'manual'
          ? 'manual'
          : b.exchangeRateSource === 'auto'
            ? 'auto'
            : existing.exchangeRateSource;
      let nextRate = existing.usdToInrRate;
      if (b.usdToInrRate !== undefined) {
        const parsedRate = Number(b.usdToInrRate);
        if (!Number.isFinite(parsedRate) || parsedRate < 1 || parsedRate > 1000) {
          res.status(400).json({
            error: 'USD to INR exchange rate must be a valid number between 1 and 1000.',
          });
          return;
        }
        nextRate = Math.round(parsedRate * 10000) / 10000;
      }
      exchangeRatePatch = {
        usdToInrRate: nextRate,
        exchangeRateSource: nextSource,
        ...(nextRate !== existing.usdToInrRate || nextSource !== existing.exchangeRateSource
          ? { exchangeRateUpdatedAt: new Date() }
          : {}),
      };
    }

    const updated = await updateWebsiteSettings({
      ...(b.siteName !== undefined ? { siteName: String(b.siteName).trim() || 'AUTONEX AI' } : {}),
      ...(b.logoUrl !== undefined ? { logoUrl: sanitizeUrl(b.logoUrl) } : {}),
      ...(b.primaryColor !== undefined ? { primaryColor: String(b.primaryColor).trim() } : {}),
      ...(b.secondaryColor !== undefined
        ? { secondaryColor: String(b.secondaryColor).trim() }
        : {}),
      ...(b.accentColor !== undefined ? { accentColor: String(b.accentColor).trim() } : {}),
      ...(b.whatsappNumber !== undefined
        ? { whatsappNumber: normalizeWhatsAppNumber(String(b.whatsappNumber)) }
        : {}),
      ...(b.contactEmail !== undefined ? { contactEmail: String(b.contactEmail).trim() } : {}),
      ...(b.contactPhone !== undefined ? { contactPhone: String(b.contactPhone).trim() } : {}),
      ...(b.contactAddress !== undefined
        ? { contactAddress: String(b.contactAddress).trim() }
        : {}),
      ...(b.heroHeadline !== undefined ? { heroHeadline: String(b.heroHeadline).trim() } : {}),
      ...(b.heroSubtitle !== undefined ? { heroSubtitle: String(b.heroSubtitle).trim() } : {}),
      ...(nextHeroVideoUrl !== undefined ? { heroVideoUrl: nextHeroVideoUrl } : {}),
      ...(nextHeroVideoUrl === ''
        ? { heroVideoFileName: '', heroVideoSize: 0 }
        : {
            ...(b.heroVideoFileName !== undefined
              ? { heroVideoFileName: String(b.heroVideoFileName || '').trim() }
              : {}),
            ...(b.heroVideoSize !== undefined
              ? { heroVideoSize: Math.max(0, Number(b.heroVideoSize) || 0) }
              : {}),
          }),
      ...(nextHeroMobileVideoUrl !== undefined
        ? { heroMobileVideoUrl: nextHeroMobileVideoUrl }
        : {}),
      ...(nextHeroMobileVideoUrl === ''
        ? { heroMobileVideoFileName: '', heroMobileVideoSize: 0 }
        : {
            ...(b.heroMobileVideoFileName !== undefined
              ? { heroMobileVideoFileName: String(b.heroMobileVideoFileName || '').trim() }
              : {}),
            ...(b.heroMobileVideoSize !== undefined
              ? { heroMobileVideoSize: Math.max(0, Number(b.heroMobileVideoSize) || 0) }
              : {}),
          }),
      ...(b.heroPosterUrl !== undefined ? { heroPosterUrl: sanitizeUrl(b.heroPosterUrl) } : {}),
      ...(b.heroVideoAutoplay !== undefined
        ? { heroVideoAutoplay: Boolean(b.heroVideoAutoplay) }
        : {}),
      ...(b.heroVideoLoop !== undefined ? { heroVideoLoop: Boolean(b.heroVideoLoop) } : {}),
      ...(b.heroVideoMuted !== undefined ? { heroVideoMuted: Boolean(b.heroVideoMuted) } : {}),
      ...(b.showPromoBanner !== undefined
        ? { showPromoBanner: Boolean(b.showPromoBanner) }
        : {}),
      ...(b.showVideoBanner !== undefined
        ? { showVideoBanner: Boolean(b.showVideoBanner) }
        : {}),
      ...(b.showFeaturedSection !== undefined
        ? { showFeaturedSection: Boolean(b.showFeaturedSection) }
        : {}),
      ...(b.showMonthlyOffersSection !== undefined
        ? { showMonthlyOffersSection: Boolean(b.showMonthlyOffersSection) }
        : {}),
      ...(b.showTestimonialsSection !== undefined
        ? { showTestimonialsSection: Boolean(b.showTestimonialsSection) }
        : {}),
      ...(b.footerDescription !== undefined
        ? { footerDescription: String(b.footerDescription).trim() }
        : {}),
      ...(b.socialLinks !== undefined && typeof b.socialLinks === 'object'
        ? {
            socialLinks: {
              twitter: sanitizeUrl(b.socialLinks.twitter),
              linkedin: sanitizeUrl(b.socialLinks.linkedin),
              github: sanitizeUrl(b.socialLinks.github),
              youtube: sanitizeUrl(b.socialLinks.youtube),
              instagram: sanitizeUrl(b.socialLinks.instagram),
            },
          }
        : {}),
      ...exchangeRatePatch,
    });

    if (existing.heroVideoUrl && existing.heroVideoUrl !== updated.heroVideoUrl) {
      await safeDeleteUnusedUpload(existing.heroVideoUrl);
    }
    if (
      existing.heroMobileVideoUrl &&
      existing.heroMobileVideoUrl !== updated.heroMobileVideoUrl
    ) {
      await safeDeleteUnusedUpload(existing.heroMobileVideoUrl);
    }
    if (existing.heroPosterUrl && existing.heroPosterUrl !== updated.heroPosterUrl) {
      await safeDeleteUnusedUpload(existing.heroPosterUrl);
    }
    if (existing.logoUrl && existing.logoUrl !== updated.logoUrl) {
      await safeDeleteUnusedUpload(existing.logoUrl);
    }

    res.json(stripSettingsSecrets(updated));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update settings';
    res.status(500).json({ error: message });
  }
});

app.get('/api/admin/messages', requireAdmin, async (_req, res) => {
  try {
    const list = await getContactMessagesAdmin();
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch messages';
    res.status(500).json({ error: message });
  }
});

// Admin Categories
app.get('/api/admin/categories', requireAdmin, async (_req, res) => {
  try {
    await ensureInitialCatalog();
    const list = await getAllCategoriesAdmin();
    res.json(list);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch categories';
    res.status(500).json({ error: message });
  }
});

app.post('/api/admin/categories', requireAdmin, async (req, res) => {
  try {
    const b = req.body ?? {};
    const name = String(b.name || '').trim();
    const rawSlug = String(b.slug || name).trim();
    const slug = rawSlug
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!name || !slug) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const created = await createCategory({
      slug,
      name,
      description: String(b.description || '').trim(),
      imageUrl:
        sanitizeUrl(b.imageUrl) || '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
      displayOrder: Number(b.displayOrder) || 0,
      isActive: b.isActive !== undefined ? Boolean(b.isActive) : true,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create category';
    res.status(500).json({ error: message });
  }
});

app.put('/api/admin/categories/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid category ID.' });
      return;
    }
    const b = req.body ?? {};
    const updated = await updateCategory(id, {
      ...(b.name !== undefined ? { name: String(b.name).trim() } : {}),
      ...(b.description !== undefined ? { description: String(b.description).trim() } : {}),
      ...(b.imageUrl !== undefined ? { imageUrl: sanitizeUrl(b.imageUrl) } : {}),
      ...(b.displayOrder !== undefined ? { displayOrder: Number(b.displayOrder) || 0 } : {}),
      ...(b.isActive !== undefined ? { isActive: Boolean(b.isActive) } : {}),
    });
    if (!updated) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update category';
    res.status(500).json({ error: message });
  }
});

app.delete('/api/admin/categories/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const deleted = await deleteCategory(id);
    if (!deleted) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    res.json({ deleted: true, id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete category';
    res.status(500).json({ error: message });
  }
});

// ==================== VITE / STATIC SERVING ====================

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndex = path.join(distDir, 'index.html');
    if (fs.existsSync(distIndex)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(distIndex);
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({
          service: 'AUTONEX AI Backend API',
          status: 'ok',
          health: '/api/health',
        });
      });
    }
  }

  const dbMeta = getSafeDbConnectionMeta();
  console.log(
    `[DB Config] mode=${dbMeta.mode} host=${dbMeta.host} port=${dbMeta.port} database=${dbMeta.database} ssl=${dbMeta.sslEnabled}`
  );

  if (process.env.NODE_ENV === 'production' && !(process.env.AUTH_SESSION_SECRET || '').trim()) {
    console.warn(
      'AUTH_SESSION_SECRET is not set; ephemeral fallback secret active for HMAC tokens (PostgreSQL sessions remain active).'
    );
  }

  await ensureDbReady().catch((err) => {
    const diag = formatSafeDbError(err);
    console.warn(
      `Database bootstrap deferred until database is ready [${diag.code}]: ${diag.reason}`
    );
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AUTONEX AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
