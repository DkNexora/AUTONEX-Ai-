import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { auth, firestoreDb, handleFirestoreError, OperationType } from './firebase.ts';
import { convertInrToUsd, convertUsdToInr } from './currency.ts';
import type { Product } from '../types.ts';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'deepakdas2357937738@gmail.com';
export const FIRESTORE_MAX_FEATURES = 30;
export const FIRESTORE_MAX_FEATURE_LENGTH = 300;
export const FIRESTORE_MAX_TITLE_LENGTH = 200;
export const FIRESTORE_MAX_DESC_LENGTH = 10000;
export const FIRESTORE_MAX_URL_LENGTH = 1500;
export const FIRESTORE_MAX_SLUG_LENGTH = 140;
export const FIRESTORE_MAX_IMAGES = 10;

const CATEGORY_LABELS: Record<string, string> = {
  n8n_workflows: 'n8n Workflows',
  website_development: 'Website Development',
  applications: 'Android & Web Apps',
  presentations: 'Presentations (PPT)',
};

export interface FirestoreProductInput {
  id?: number;
  firestoreId?: string;
  slug?: string;
  title: string;
  category: string;
  description: string;
  baseCurrency?: 'USD' | 'INR' | string;
  originalPrice: number;
  discountedPrice: number;
  originalPriceUsd?: number;
  discountedPriceUsd?: number;
  discountPercentage?: number;
  imageUrl?: string;
  imageUrls?: string[];
  thumbnailUrl?: string;
  demoVideoUrl?: string;
  demoVideoPosterUrl?: string;
  demoVideoFileName?: string;
  demoVideoSize?: number;
  demoPreviewUrl?: string;
  features?: string[];
  slideCount?: number | null;
  deliveryTime?: string;
  isActive?: boolean;
  isFeatured?: boolean;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  offerStartDate?: string;
  offerEndDate?: string;
  offerStartTime?: string;
  offerEndTime?: string;
}

export function sanitizeFirestoreSlug(raw: string, fallbackId?: number): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, FIRESTORE_MAX_SLUG_LENGTH);
  if (cleaned) return cleaned;
  return `product-${fallbackId || Date.now()}`;
}

export function isVerifiedFirebaseAdmin(): boolean {
  const current = auth?.currentUser;
  if (!current || !current.emailVerified) return false;
  return (current.email || '').toLowerCase().trim() === BOOTSTRAPPED_ADMIN_EMAIL;
}

export async function ensureAdminFirestoreProfile(): Promise<boolean> {
  if (!firestoreDb || !auth?.currentUser) return false;
  const current = auth.currentUser;
  if (!current.emailVerified) return false;

  const email = (current.email || '').toLowerCase().trim();
  const ref = doc(firestoreDb, 'admins', current.uid);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return true;
    }
    if (email !== BOOTSTRAPPED_ADMIN_EMAIL) {
      return false;
    }
    await setDoc(ref, {
      uid: current.uid,
      email,
      fullName: (current.displayName || 'AUTONEX AI Administrator').slice(0, 150),
      role: 'admin',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${current.uid}`);
  }
}

function timestampToIso(value: unknown): string | undefined {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return undefined;
}

export function mapDocToProduct(docId: string, data: DocumentData, rate = 85): Product & { firestoreId: string } {
  const safeRate = rate > 0 ? rate : 85;
  const baseCurrency = data.baseCurrency === 'USD' ? 'USD' : 'INR';
  const origUsd =
    typeof data.originalPriceUsd === 'number' && data.originalPriceUsd > 0
      ? data.originalPriceUsd
      : convertInrToUsd(Number(data.originalPrice) || 0, safeRate);
  const discUsd =
    typeof data.discountedPriceUsd === 'number' && data.discountedPriceUsd > 0
      ? data.discountedPriceUsd
      : convertInrToUsd(Number(data.discountedPrice) || 0, safeRate);
  const origInr =
    baseCurrency === 'USD' && origUsd > 0
      ? convertUsdToInr(origUsd, safeRate)
      : Number(data.originalPrice) || 0;
  const discInr =
    baseCurrency === 'USD' && discUsd > 0
      ? convertUsdToInr(discUsd, safeRate)
      : Number(data.discountedPrice) || 0;
  const discountPct =
    typeof data.discountPercentage === 'number'
      ? data.discountPercentage
      : origInr > 0
        ? Math.max(0, Math.round(((origInr - discInr) / origInr) * 100))
        : 0;

  return {
    id: Number(data.numericId) || Math.abs(Array.from(docId).reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) | 0, 1)) || 1,
    slug: String(data.slug || docId),
    title: String(data.title || 'Untitled Product'),
    category: String(data.category || 'n8n_workflows'),
    categoryLabel: CATEGORY_LABELS[String(data.category || '')] || String(data.category || 'Digital Product'),
    description: String(data.description || ''),
    baseCurrency,
    originalPrice: origInr,
    discountedPrice: discInr,
    originalPriceInr: origInr,
    originalPriceUsd: origUsd,
    discountedPriceUsd: discUsd,
    discountPercentage: discountPct,
    effectivePrice: discInr,
    effectivePriceInr: discInr,
    effectivePriceUsd: discUsd,
    exchangeRate: safeRate,
    effectiveDiscount: discountPct,
    imageUrl: String(data.imageUrl || '/src/assets/images/cat_n8n_workflows_1796212536522.jpg'),
    imageUrls: (() => {
      const primary = String(data.imageUrl || '/src/assets/images/cat_n8n_workflows_1796212536522.jpg').trim();
      const rawList = Array.isArray(data.imageUrls)
        ? data.imageUrls.map((u) => String(u || '').trim()).filter(Boolean)
        : [];
      if (rawList.length === 0) return primary ? [primary] : [];
      return (rawList.includes(primary) ? rawList : [primary, ...rawList]).slice(
        0,
        FIRESTORE_MAX_IMAGES
      );
    })(),
    thumbnailUrl:
      String(data.thumbnailUrl || '').trim() ||
      String(data.imageUrl || '/src/assets/images/cat_n8n_workflows_1796212536522.jpg'),
    demoVideoUrl: String(data.demoVideoUrl || ''),
    demoVideoPosterUrl: String(data.demoVideoPosterUrl || ''),
    demoVideoFileName: String(data.demoVideoFileName || ''),
    demoVideoSize: Number(data.demoVideoSize) || 0,
    demoPreviewUrl: String(data.demoPreviewUrl || ''),
    features: Array.isArray(data.features) ? data.features.map(String) : [],
    slideCount: typeof data.slideCount === 'number' ? data.slideCount : null,
    deliveryTime: String(data.deliveryTime || 'Instant / 24h'),
    isActive: Boolean(data.isActive),
    isFeatured: Boolean(data.isFeatured),
    isNewArrival: Boolean(data.isNewArrival),
    isBestSeller: Boolean(data.isBestSeller),
    offerStartDate: String(data.offerStartDate || ''),
    offerEndDate: String(data.offerEndDate || ''),
    offerStartTime: String(data.offerStartTime || '00:00'),
    offerEndTime: String(data.offerEndTime || '23:59'),
    createdAt: timestampToIso(data.createdAt),
    firestoreId: docId,
  };
}

export function buildValidatedFirestoreProductPayload(
  input: FirestoreProductInput,
  uid: string,
  numericId: number,
  slug: string
) {
  const title = String(input.title || '').trim().slice(0, FIRESTORE_MAX_TITLE_LENGTH);
  if (title.length < 2) {
    throw new Error('Product title must be at least 2 characters.');
  }

  const description = String(input.description || '').trim().slice(0, FIRESTORE_MAX_DESC_LENGTH);
  if (!description) {
    throw new Error('Product description is required.');
  }

  const baseCurrency = input.baseCurrency === 'USD' ? 'USD' : 'INR';
  const originalPrice = Math.max(0, Number(input.originalPrice) || 0);
  const discountedPrice = Math.max(0, Number(input.discountedPrice) || 0);
  const originalPriceUsd = Math.max(0, Number(input.originalPriceUsd) || 0);
  const discountedPriceUsd = Math.max(0, Number(input.discountedPriceUsd) || 0);
  const computedPct =
    baseCurrency === 'USD' && originalPriceUsd > 0
      ? Math.round(((originalPriceUsd - discountedPriceUsd) / originalPriceUsd) * 100)
      : originalPrice > 0
        ? Math.round(((originalPrice - discountedPrice) / originalPrice) * 100)
        : 0;
  const discountPercentage = Math.min(100, Math.max(0, Math.round(computedPct)));

  const features = Array.isArray(input.features)
    ? input.features
        .map((f) => String(f).trim().slice(0, FIRESTORE_MAX_FEATURE_LENGTH))
        .filter(Boolean)
        .slice(0, FIRESTORE_MAX_FEATURES)
    : [];

  const slideCountRaw =
    input.slideCount !== undefined && input.slideCount !== null && Number(input.slideCount) > 0
      ? Math.min(5000, Math.round(Number(input.slideCount)))
      : null;

  const rawPrimaryImage = String(input.imageUrl || '').trim().slice(0, FIRESTORE_MAX_URL_LENGTH);
  const cleanedImageUrls = Array.isArray(input.imageUrls)
    ? Array.from(
        new Set(
          input.imageUrls
            .map((u) => String(u || '').trim().slice(0, FIRESTORE_MAX_URL_LENGTH))
            .filter(Boolean)
        )
      ).slice(0, FIRESTORE_MAX_IMAGES)
    : [];
  const primaryImage =
    rawPrimaryImage ||
    cleanedImageUrls[0] ||
    '/src/assets/images/cat_n8n_workflows_1796212536522.jpg';
  const imageUrls =
    cleanedImageUrls.length > 0
      ? (cleanedImageUrls.includes(primaryImage)
          ? cleanedImageUrls
          : [primaryImage, ...cleanedImageUrls]
        ).slice(0, FIRESTORE_MAX_IMAGES)
      : [primaryImage];
  const thumbnailUrl =
    String(input.thumbnailUrl || '').trim().slice(0, FIRESTORE_MAX_URL_LENGTH) || primaryImage;

  return {
    numericId: Math.max(1, Math.round(numericId)),
    slug,
    title,
    category: String(input.category || 'n8n_workflows').trim().slice(0, 80) || 'n8n_workflows',
    description,
    baseCurrency,
    originalPrice,
    discountedPrice,
    originalPriceUsd,
    discountedPriceUsd,
    discountPercentage,
    imageUrl: primaryImage,
    imageUrls,
    thumbnailUrl,
    demoVideoUrl: String(input.demoVideoUrl || '').slice(0, FIRESTORE_MAX_URL_LENGTH),
    demoVideoPosterUrl: String(input.demoVideoPosterUrl || '').slice(0, FIRESTORE_MAX_URL_LENGTH),
    demoVideoFileName: String(input.demoVideoFileName || '').slice(0, 260),
    demoVideoSize: Math.max(0, Math.round(Number(input.demoVideoSize) || 0)),
    demoPreviewUrl: String(input.demoPreviewUrl || '').slice(0, FIRESTORE_MAX_URL_LENGTH),
    features,
    ...(slideCountRaw !== null ? { slideCount: slideCountRaw } : { slideCount: null }),
    deliveryTime: String(input.deliveryTime || 'Instant / 24h').slice(0, 120),
    isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
    isFeatured: Boolean(input.isFeatured),
    isNewArrival: Boolean(input.isNewArrival),
    isBestSeller: Boolean(input.isBestSeller),
    offerStartDate: String(input.offerStartDate || '').slice(0, 40),
    offerEndDate: String(input.offerEndDate || '').slice(0, 40),
    offerStartTime: String(input.offerStartTime || '00:00').slice(0, 20),
    offerEndTime: String(input.offerEndTime || '23:59').slice(0, 20),
    updatedByUid: uid,
  };
}

export async function fetchActiveProductsFromFirestore(rate = 85): Promise<Product[]> {
  if (!firestoreDb) return [];
  const path = 'products';
  try {
    const q = query(collection(firestoreDb, path), where('isActive', '==', true));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToProduct(d.id, d.data(), rate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeActiveProductsFromFirestore(
  onProducts: (products: Product[]) => void,
  onError?: (err: Error) => void,
  rate = 85
): () => void {
  if (!firestoreDb) return () => {};
  const path = 'products';
  const q = query(collection(firestoreDb, path), where('isActive', '==', true));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => mapDocToProduct(d.id, d.data(), rate));
      onProducts(mapped);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchProductBySlugFromFirestore(slug: string, rate = 85): Promise<Product | null> {
  if (!firestoreDb || !slug) return null;
  const path = 'products';
  try {
    const q = query(
      collection(firestoreDb, path),
      where('slug', '==', slug),
      where('isActive', '==', true),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const first = snap.docs[0];
    return mapDocToProduct(first.id, first.data(), rate);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${path}/${slug}`);
  }
}

export async function fetchAdminProductsFromFirestore(rate = 85): Promise<Array<Product & { firestoreId: string }>> {
  if (!firestoreDb) return [];
  const path = 'products';
  try {
    const snap = await getDocs(collection(firestoreDb, path));
    return snap.docs
      .map((d) => mapDocToProduct(d.id, d.data(), rate))
      .sort((a, b) => Number(a.id) - Number(b.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProductToFirestore(
  input: FirestoreProductInput,
  existingDocId?: string | null
): Promise<Product & { firestoreId: string }> {
  if (!firestoreDb) {
    throw new Error('Cloud Firestore is not initialized.');
  }
  const currentUser = auth?.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    throw new Error('Sign in with your verified Google Admin account to save products to Cloud Firestore.');
  }

  await ensureAdminFirestoreProfile();

  const numericId = input.id && input.id > 0 ? Math.round(input.id) : Date.now();
  const slug = sanitizeFirestoreSlug(input.slug || input.title || '', numericId);
  const docId = existingDocId ? sanitizeFirestoreSlug(existingDocId, numericId) : slug;
  const docPath = `products/${docId}`;
  const docRef = doc(firestoreDb, 'products', docId);

  const existingSnap = await getDoc(docRef).catch((err) => {
    handleFirestoreError(err, OperationType.GET, docPath);
  });

  if (existingSnap && existingSnap.exists()) {
    const existingNumericId = Number(existingSnap.data().numericId) || numericId;
    const payload = buildValidatedFirestoreProductPayload(input, currentUser.uid, existingNumericId, slug);
    const { numericId: _keepNumericId, ...updateFields } = payload;
    try {
      await updateDoc(docRef, {
        ...updateFields,
        updatedAt: serverTimestamp(),
      });
      return mapDocToProduct(docId, {
        ...existingSnap.data(),
        ...updateFields,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    const payload = buildValidatedFirestoreProductPayload(input, currentUser.uid, numericId, slug);
    try {
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return mapDocToProduct(docId, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }
}

export async function deleteProductFromFirestore(docIdOrSlug: string): Promise<void> {
  if (!firestoreDb) return;
  const safeId = sanitizeFirestoreSlug(docIdOrSlug);
  const docPath = `products/${safeId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'products', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function syncCatalogProductsToFirestore(existingProducts: Product[]): Promise<{
  syncedCount: number;
  skippedCount: number;
}> {
  if (!firestoreDb || !auth?.currentUser || existingProducts.length === 0) {
    return { syncedCount: 0, skippedCount: existingProducts.length };
  }
  await ensureAdminFirestoreProfile();

  let syncedCount = 0;
  let skippedCount = 0;
  for (const product of existingProducts) {
    const docId = sanitizeFirestoreSlug(product.slug || product.title, product.id);
    const docRef = doc(firestoreDb, 'products', docId);
    try {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        skippedCount += 1;
        continue;
      }
      const payload = buildValidatedFirestoreProductPayload(product, auth.currentUser.uid, product.id, docId);
      await setDoc(docRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      syncedCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `products/${docId}`);
    }
  }
  return { syncedCount, skippedCount };
}
