import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Edit3,
  Film,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { MediaVideoPlayer } from '../../components/MediaVideoPlayer.tsx';
import { AdminMediaField, useDeferredMediaCleanup } from '../../components/admin/AdminMediaField.tsx';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import {
  convertInrToUsd,
  convertUsdToInr,
  formatInr,
  formatUsd,
  getProductDualPrices,
} from '../../lib/currency.ts';
import {
  FIRESTORE_MAX_IMAGES,
  deleteProductFromFirestore,
  fetchAdminProductsFromFirestore,
  isVerifiedFirebaseAdmin,
  saveProductToFirestore,
  syncCatalogProductsToFirestore,
} from '../../lib/firestore-products.ts';
import {
  IMAGE_OPTIMIZATION_PRESETS,
  VIDEO_SPECS,
  createResumableMediaUpload,
  deleteFirebaseStorageMediaByUrl,
  formatFileSize,
  generateProductThumbnailFile,
  validateImageFileBeforeUpload,
  type ManagedMediaUpload,
  type UploadProgressInfo,
} from '../../lib/media-upload.ts';
import type { Product } from '../../types.ts';

type AdminProductRow = Product & {
  firestoreId?: string;
};

interface GalleryUploadItem {
  id: string;
  file: File;
  previewUrl: string;
  progress: UploadProgressInfo;
  error?: string;
  task: ManagedMediaUpload | null;
}

const DEFAULT_FALLBACK_PRODUCT_IMG = '/src/assets/images/cat_n8n_workflows_1796212536522.jpg';

const EMPTY_FORM = {
  title: '',
  category: 'n8n_workflows',
  description: '',
  baseCurrency: 'USD' as 'USD' | 'INR',
  originalPrice: 4999,
  discountedPrice: 2999,
  originalPriceUsd: 59,
  discountedPriceUsd: 35,
  imageUrl: DEFAULT_FALLBACK_PRODUCT_IMG,
  imageUrls: [DEFAULT_FALLBACK_PRODUCT_IMG] as string[],
  thumbnailUrl: '',
  demoVideoUrl: '',
  demoVideoPosterUrl: '',
  demoVideoFileName: '',
  demoVideoSize: 0,
  demoPreviewUrl: '',
  featuresText: '',
  slideCount: '',
  deliveryTime: 'Instant / 24h',
  isActive: true,
  isFeatured: false,
  isNewArrival: false,
  isBestSeller: false,
  offerStartDate: '',
  offerEndDate: '',
  offerStartTime: '00:00',
  offerEndTime: '23:59',
};

export function AdminProductsTab({ defaultOpenNew = false }: { defaultOpenNew?: boolean }) {
  const {
    categories,
    settings,
    refreshStorefront,
    notify,
    signInWithGoogle,
  } = useApp();
  const activeRate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;
  const firebaseAdminActive = isVerifiedFirebaseAdmin();

  const {
    initPersisted,
    trackSessionUpload,
    handleReplacedUrl,
    commitSavedUrls,
    discardSessionUploads,
  } = useDeferredMediaCleanup();

  const [items, setItems] = useState<AdminProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingFirestore, setSyncingFirestore] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingFirestoreId, setEditingFirestoreId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(defaultOpenNew);
  const [form, setForm] = useState(EMPTY_FORM);
  const [manualImageInput, setManualImageInput] = useState('');
  const [galleryUploads, setGalleryUploads] = useState<GalleryUploadItem[]>([]);
  const [thumbGenerating, setThumbGenerating] = useState(false);
  const [fieldUploading, setFieldUploading] = useState({
    thumbnail: false,
    video: false,
    poster: false,
  });
  const [saving, setSaving] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const galleryUploadsRef = useRef<GalleryUploadItem[]>([]);
  galleryUploadsRef.current = galleryUploads;

  useEffect(() => {
    if (defaultOpenNew) {
      setEditingId(null);
      setEditingFirestoreId(null);
      initPersisted([]);
      setForm({
        ...EMPTY_FORM,
        originalPrice: convertUsdToInr(EMPTY_FORM.originalPriceUsd, activeRate),
        discountedPrice: convertUsdToInr(EMPTY_FORM.discountedPriceUsd, activeRate),
      });
      setMediaError(null);
      setShowForm(true);
    }
  }, [defaultOpenNew, activeRate, initPersisted]);

  useEffect(() => {
    return () => {
      galleryUploadsRef.current.forEach((item) => {
        item.task?.cancel();
        URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const fsRows = await fetchAdminProductsFromFirestore(activeRate);
      setItems(fsRows);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to load products from Firestore.', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeRate, notify]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const anyUploading =
    thumbGenerating ||
    fieldUploading.thumbnail ||
    fieldUploading.video ||
    fieldUploading.poster ||
    galleryUploads.some(
      (u) => u.progress.state === 'running' || u.progress.state === 'paused'
    );

  const generateAndSetAutoThumbnail = useCallback(
    async (sourceFile: File) => {
      setThumbGenerating(true);
      try {
        const thumbResult = await generateProductThumbnailFile(sourceFile);
        const managed = createResumableMediaUpload({
          file: thumbResult.file,
          kind: 'image',
          folder: 'products/thumbnails',
          optimizePreset: false,
          uploadKey: `thumb-${Date.now()}-${sourceFile.name}`,
        });
        const uploaded = await managed.promise;
        trackSessionUpload(uploaded.url);
        setForm((prev) => {
          const oldThumb = prev.thumbnailUrl;
          if (oldThumb && oldThumb !== uploaded.url) {
            void handleReplacedUrl(oldThumb);
          }
          return { ...prev, thumbnailUrl: uploaded.url };
        });
      } catch {
        // Non-fatal: product still uses primary imageUrl as fallback
      } finally {
        setThumbGenerating(false);
      }
    },
    [handleReplacedUrl, trackSessionUpload]
  );

  const startSingleGalleryUpload = (uploadId: string, file: File, existingPreview?: string) => {
    const validationErr = validateImageFileBeforeUpload(file, false);
    if (validationErr) {
      setMediaError(validationErr);
      notify(validationErr, 'error');
      return;
    }

    const previewUrl = existingPreview || URL.createObjectURL(file);
    const managed = createResumableMediaUpload({
      file,
      kind: 'image',
      folder: 'products',
      optimizePreset: 'product',
      uploadKey: `gallery-${uploadId}-${file.name}`,
      onProgress: (info) => {
        setGalleryUploads((prev) =>
          prev.map((item) =>
            item.id === uploadId ? { ...item, progress: info, error: undefined } : item
          )
        );
      },
    });

    setGalleryUploads((prev) => {
      const exists = prev.some((i) => i.id === uploadId);
      const nextItem: GalleryUploadItem = {
        id: uploadId,
        file,
        previewUrl,
        progress: {
          percent: 0,
          bytesTransferred: 0,
          totalBytes: file.size,
          state: 'running',
        },
        task: managed,
      };
      return exists ? prev.map((i) => (i.id === uploadId ? nextItem : i)) : [...prev, nextItem];
    });

    managed.promise
      .then((result) => {
        trackSessionUpload(result.url);
        let shouldAutoThumb = false;
        setForm((prev) => {
          const cleanExisting = prev.imageUrls.filter(
            (u) => u && (u !== DEFAULT_FALLBACK_PRODUCT_IMG || prev.imageUrls.length > 1)
          );
          const nextUrls = Array.from(new Set([...cleanExisting, result.url])).slice(
            0,
            FIRESTORE_MAX_IMAGES
          );
          const shouldPromotePrimary =
            !prev.imageUrl || prev.imageUrl === DEFAULT_FALLBACK_PRODUCT_IMG;
          const nextPrimary = shouldPromotePrimary ? result.url : prev.imageUrl;
          if (shouldPromotePrimary || !prev.thumbnailUrl) {
            shouldAutoThumb = true;
          }
          return {
            ...prev,
            imageUrl: nextPrimary,
            imageUrls: nextUrls,
          };
        });
        if (shouldAutoThumb) {
          void generateAndSetAutoThumbnail(file);
        }
        setGalleryUploads((prev) => {
          const found = prev.find((i) => i.id === uploadId);
          if (found) URL.revokeObjectURL(found.previewUrl);
          return prev.filter((i) => i.id !== uploadId);
        });
        notify(
          `Uploaded product image (${formatFileSize(result.size)}).`,
          'success'
        );
      })
      .catch((err: unknown) => {
        const code = (err as { code?: string })?.code;
        if (code === 'storage/canceled') {
          setGalleryUploads((prev) => {
            const found = prev.find((i) => i.id === uploadId);
            if (found) URL.revokeObjectURL(found.previewUrl);
            return prev.filter((i) => i.id !== uploadId);
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Image upload failed.';
        setGalleryUploads((prev) =>
          prev.map((item) =>
            item.id === uploadId
              ? {
                  ...item,
                  error: msg,
                  task: null,
                  progress: { ...item.progress, state: 'error' },
                }
              : item
          )
        );
        setMediaError(msg);
      });
  };

  const handleMultiGallerySelect = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setMediaError(null);
    const currentCount = form.imageUrls.filter((u) => u !== DEFAULT_FALLBACK_PRODUCT_IMG).length;
    const remainingSlots = Math.max(0, FIRESTORE_MAX_IMAGES - currentCount);
    const files = Array.from(fileList).slice(0, remainingSlots || FIRESTORE_MAX_IMAGES);
    if (fileList.length > files.length) {
      notify(`Maximum ${FIRESTORE_MAX_IMAGES} product images allowed. Extra files skipped.`, 'info');
    }
    files.forEach((file, idx) => {
      const id = `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      startSingleGalleryUpload(id, file);
    });
  };

  const handleSetPrimaryImage = (url: string) => {
    setForm((prev) => {
      const ordered = [url, ...prev.imageUrls.filter((u) => u !== url)];
      return {
        ...prev,
        imageUrl: url,
        imageUrls: ordered,
      };
    });
    notify('Primary product image updated.', 'info');
  };

  const handleRemoveGalleryImage = async (url: string) => {
    await handleReplacedUrl(url);
    setForm((prev) => {
      const remaining = prev.imageUrls.filter((u) => u !== url);
      const nextPrimary =
        prev.imageUrl === url ? remaining[0] || DEFAULT_FALLBACK_PRODUCT_IMG : prev.imageUrl;
      return {
        ...prev,
        imageUrl: nextPrimary,
        imageUrls: remaining.length > 0 ? remaining : [DEFAULT_FALLBACK_PRODUCT_IMG],
      };
    });
  };

  const handleAddManualImageUrl = () => {
    const clean = manualImageInput.trim();
    if (!clean) return;
    setForm((prev) => {
      const existing = prev.imageUrls.filter((u) => u !== DEFAULT_FALLBACK_PRODUCT_IMG);
      const next = Array.from(new Set([...existing, clean])).slice(0, FIRESTORE_MAX_IMAGES);
      const nextPrimary =
        !prev.imageUrl || prev.imageUrl === DEFAULT_FALLBACK_PRODUCT_IMG ? clean : prev.imageUrl;
      return {
        ...prev,
        imageUrl: nextPrimary,
        imageUrls: next,
      };
    });
    setManualImageInput('');
  };

  const closeFormAndCleanup = async () => {
    galleryUploadsRef.current.forEach((item) => {
      item.task?.cancel();
      URL.revokeObjectURL(item.previewUrl);
    });
    setGalleryUploads([]);
    await discardSessionUploads();
    setShowForm(false);
  };

  const openNew = () => {
    setEditingId(null);
    setEditingFirestoreId(null);
    initPersisted([]);
    setForm({
      ...EMPTY_FORM,
      originalPrice: convertUsdToInr(EMPTY_FORM.originalPriceUsd, activeRate),
      discountedPrice: convertUsdToInr(EMPTY_FORM.discountedPriceUsd, activeRate),
    });
    setMediaError(null);
    setShowForm(true);
  };

  const openEdit = (p: AdminProductRow) => {
    setEditingId(p.id);
    setEditingFirestoreId(p.firestoreId || p.slug || null);
    setMediaError(null);
    const dual = getProductDualPrices(p, activeRate);
    const baseCur = p.baseCurrency === 'USD' ? 'USD' : 'INR';
    const normalizedGallery = Array.from(
      new Set([p.imageUrl, ...(p.imageUrls || [])].map((u) => (u || '').trim()).filter(Boolean))
    );
    initPersisted([
      ...normalizedGallery,
      p.thumbnailUrl,
      p.demoVideoUrl,
      p.demoVideoPosterUrl,
    ]);
    setForm({
      title: p.title,
      category: p.category,
      description: p.description,
      baseCurrency: baseCur,
      originalPrice: p.originalPrice,
      discountedPrice: p.discountedPrice,
      originalPriceUsd: dual.originalUsd,
      discountedPriceUsd:
        p.discountedPriceUsd && p.discountedPriceUsd > 0
          ? p.discountedPriceUsd
          : convertInrToUsd(p.discountedPrice, activeRate),
      imageUrl: p.imageUrl,
      imageUrls: normalizedGallery.length > 0 ? normalizedGallery : [p.imageUrl],
      thumbnailUrl: p.thumbnailUrl || '',
      demoVideoUrl: p.demoVideoUrl || '',
      demoVideoPosterUrl: p.demoVideoPosterUrl || '',
      demoVideoFileName: p.demoVideoFileName || '',
      demoVideoSize: p.demoVideoSize || 0,
      demoPreviewUrl: p.demoPreviewUrl || '',
      featuresText: (p.features || []).join('\n'),
      slideCount: p.slideCount ? String(p.slideCount) : '',
      deliveryTime: p.deliveryTime || 'Instant / 24h',
      isActive: p.isActive,
      isFeatured: p.isFeatured,
      isNewArrival: p.isNewArrival,
      isBestSeller: p.isBestSeller,
      offerStartDate: p.offerStartDate || '',
      offerEndDate: p.offerEndDate || '',
      offerStartTime: p.offerStartTime || '00:00',
      offerEndTime: p.offerEndTime || '23:59',
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || anyUploading) return;
    setSaving(true);
    setMediaError(null);
    try {
      const normalizedImages = Array.from(
        new Set([form.imageUrl, ...form.imageUrls].map((u) => u.trim()).filter(Boolean))
      ).slice(0, FIRESTORE_MAX_IMAGES);
      const primaryImage = normalizedImages[0] || DEFAULT_FALLBACK_PRODUCT_IMG;

      const payload = {
        ...form,
        imageUrl: primaryImage,
        imageUrls: normalizedImages.length > 0 ? normalizedImages : [primaryImage],
        thumbnailUrl: form.thumbnailUrl.trim() || undefined,
        baseCurrency: form.baseCurrency,
        originalPrice:
          form.baseCurrency === 'USD'
            ? convertUsdToInr(form.originalPriceUsd, activeRate)
            : Number(form.originalPrice),
        discountedPrice:
          form.baseCurrency === 'USD'
            ? convertUsdToInr(form.discountedPriceUsd, activeRate)
            : Number(form.discountedPrice),
        originalPriceUsd:
          form.baseCurrency === 'USD'
            ? Number(form.originalPriceUsd)
            : convertInrToUsd(form.originalPrice, activeRate),
        discountedPriceUsd:
          form.baseCurrency === 'USD'
            ? Number(form.discountedPriceUsd)
            : convertInrToUsd(form.discountedPrice, activeRate),
        slideCount: form.slideCount ? Number(form.slideCount) : null,
        features: form.featuresText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      };

      const editingItem = items.find((item) => item.id === editingId);
      await saveProductToFirestore(
        {
          ...payload,
          id: editingId || undefined,
          slug: editingItem?.slug,
        },
        editingFirestoreId || editingItem?.firestoreId || editingItem?.slug || null
      );

      await commitSavedUrls([
        primaryImage,
        ...normalizedImages,
        payload.thumbnailUrl,
        payload.demoVideoUrl,
        payload.demoVideoPosterUrl,
      ]);

      notify(
        editingId ? 'Product updated in Cloud Firestore.' : 'Product created in Cloud Firestore.',
        'success'
      );

      setShowForm(false);
      await Promise.all([loadProducts(), refreshStorefront()]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed.';
      setMediaError(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p: AdminProductRow) => {
    const nextActive = !p.isActive;
    try {
      await saveProductToFirestore({ ...p, isActive: nextActive }, p.firestoreId || p.slug);
      await Promise.all([loadProducts(), refreshStorefront()]);
      notify(`Product ${nextActive ? 'activated' : 'deactivated'}.`, 'info');
    } catch {
      notify('Unable to update product visibility.', 'error');
    }
  };

  const handleToggleFeatured = async (p: AdminProductRow) => {
    const nextFeatured = !p.isFeatured;
    try {
      await saveProductToFirestore({ ...p, isFeatured: nextFeatured }, p.firestoreId || p.slug);
      await Promise.all([loadProducts(), refreshStorefront()]);
    } catch {
      notify('Unable to update featured status.', 'error');
    }
  };

  const handleDelete = async (p: AdminProductRow) => {
    try {
      await deleteProductFromFirestore(p.firestoreId || p.slug);
      const urlsToDelete = Array.from(
        new Set(
          [p.imageUrl, ...(p.imageUrls || []), p.thumbnailUrl, p.demoVideoUrl, p.demoVideoPosterUrl]
            .map((u) => (u || '').trim())
            .filter(Boolean)
        )
      );
      await Promise.allSettled(urlsToDelete.map((url) => deleteFirebaseStorageMediaByUrl(url)));
      setConfirmDeleteId(null);
      notify('Product deleted.', 'info');
      await Promise.all([loadProducts(), refreshStorefront()]);
    } catch {
      notify('Could not delete product.', 'error');
    }
  };

  const handleSyncAllToFirestore = async () => {
    if (syncingFirestore) return;
    setSyncingFirestore(true);
    try {
      if (!isVerifiedFirebaseAdmin()) {
        const signedIn = await signInWithGoogle();
        if (signedIn.role !== 'admin') {
          notify('Authorized administrator Google account is required for Cloud Firestore sync.', 'error');
          return;
        }
      }
      const { syncedCount, skippedCount } = await syncCatalogProductsToFirestore(items);
      notify(
        `Firestore sync complete: ${syncedCount} added, ${skippedCount} already synced.`,
        'success'
      );
      await Promise.all([loadProducts(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Cloud Firestore sync failed.', 'error');
    } finally {
      setSyncingFirestore(false);
    }
  };

  const calcPct =
    form.baseCurrency === 'USD'
      ? form.originalPriceUsd > 0
        ? Math.max(
            0,
            Math.round(((form.originalPriceUsd - form.discountedPriceUsd) / form.originalPriceUsd) * 100)
          )
        : 0
      : form.originalPrice > 0
        ? Math.max(
            0,
            Math.round(((form.originalPrice - form.discountedPrice) / form.originalPrice) * 100)
          )
        : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
            Product Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add, edit, configure USD &amp; INR dual pricing, upload product images &amp; MP4 demo
            videos, and schedule offers. Active conversion rate:{' '}
            <span className="font-mono font-semibold text-[#2563EB] dark:text-blue-400">
              1 USD = ₹{activeRate.toFixed(2)}
            </span>
            {settings.exchangeRateUpdatedAt &&
              ` (updated ${new Date(settings.exchangeRateUpdatedAt).toLocaleString('en-IN')})`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncAllToFirestore}
            disabled={syncingFirestore}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-blue-500"
          >
            <Database className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400" />
            <span>
              {syncingFirestore
                ? 'Syncing...'
                : firebaseAdminActive
                  ? 'Sync to Firestore'
                  : 'Connect Google & Sync Firestore'}
            </span>
          </button>
          <button
            type="button"
            onClick={openNew}
            className="btn-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            <span>Add New Product</span>
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
            <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
              {editingId ? 'Edit Product' : 'Create New Digital Product'}
            </h3>
            <button
              type="button"
              onClick={() => {
                void closeFormAndCleanup();
              }}
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {mediaError && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{mediaError}</span>
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Product Title *
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Category *
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {(categories.length > 0
                  ? categories
                  : [
                      { slug: 'n8n_workflows', name: 'n8n Automation Workflows' },
                      { slug: 'website_development', name: 'Website Development' },
                      { slug: 'applications', name: 'Android & Web Applications' },
                      { slug: 'presentations', name: 'Professional Presentations (PPT)' },
                    ]
                ).map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Primary Pricing Currency *
              </label>
              <select
                value={form.baseCurrency}
                onChange={(e) => {
                  const nextCur = e.target.value === 'USD' ? 'USD' : 'INR';
                  if (nextCur === 'USD') {
                    setForm({
                      ...form,
                      baseCurrency: 'USD',
                      originalPriceUsd:
                        form.originalPriceUsd > 0
                          ? form.originalPriceUsd
                          : convertInrToUsd(form.originalPrice, activeRate),
                      discountedPriceUsd:
                        form.discountedPriceUsd > 0
                          ? form.discountedPriceUsd
                          : convertInrToUsd(form.discountedPrice, activeRate),
                    });
                  } else {
                    setForm({
                      ...form,
                      baseCurrency: 'INR',
                      originalPrice:
                        form.originalPrice > 0
                          ? form.originalPrice
                          : convertUsdToInr(form.originalPriceUsd, activeRate),
                      discountedPrice:
                        form.discountedPrice > 0
                          ? form.discountedPrice
                          : convertUsdToInr(form.discountedPriceUsd, activeRate),
                    });
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="USD">USD ($) — auto-converts to INR</option>
                <option value="INR">INR (₹) — auto-converts to USD</option>
              </select>
            </div>

            {form.baseCurrency === 'USD' ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                    Original Price (USD $) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={form.originalPriceUsd}
                    onChange={(e) => {
                      const usd = Number(e.target.value);
                      setForm({
                        ...form,
                        originalPriceUsd: usd,
                        originalPrice: convertUsdToInr(usd, activeRate),
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Equivalent: {formatInr(convertUsdToInr(form.originalPriceUsd, activeRate))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                    Offer / Selling Price (USD $) * ({calcPct}% off)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={form.discountedPriceUsd}
                    onChange={(e) => {
                      const usd = Number(e.target.value);
                      setForm({
                        ...form,
                        discountedPriceUsd: usd,
                        discountedPrice: convertUsdToInr(usd, activeRate),
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <div className="mt-1 font-mono text-[11px] font-semibold text-[#2563EB] dark:text-blue-400">
                    Equivalent: {formatInr(convertUsdToInr(form.discountedPriceUsd, activeRate))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                    Original Price (INR ₹) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={form.originalPrice}
                    onChange={(e) => {
                      const inr = Number(e.target.value);
                      setForm({
                        ...form,
                        originalPrice: inr,
                        originalPriceUsd: convertInrToUsd(inr, activeRate),
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Equivalent: {formatUsd(convertInrToUsd(form.originalPrice, activeRate))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                    Offer / Selling Price (INR ₹) * ({calcPct}% off)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={form.discountedPrice}
                    onChange={(e) => {
                      const inr = Number(e.target.value);
                      setForm({
                        ...form,
                        discountedPrice: inr,
                        discountedPriceUsd: convertInrToUsd(inr, activeRate),
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <div className="mt-1 font-mono text-[11px] font-semibold text-[#2563EB] dark:text-blue-400">
                    Equivalent: {formatUsd(convertInrToUsd(form.discountedPrice, activeRate))}
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Delivery Time
              </label>
              <input
                type="text"
                value={form.deliveryTime}
                onChange={(e) => setForm({ ...form, deliveryTime: e.target.value })}
                placeholder="e.g. Instant / 3 Business Days"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {form.category === 'presentations' && (
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  Number of Slides
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.slideCount}
                  onChange={(e) => setForm({ ...form, slideCount: e.target.value })}
                  placeholder="e.g. 45"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            )}

            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Description *
              </label>
              <textarea
                rows={3}
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Features (one per line)
              </label>
              <textarea
                rows={3}
                value={form.featuresText}
                onChange={(e) => setForm({ ...form, featuresText: e.target.value })}
                placeholder="Webhook integration&#10;WhatsApp alerts&#10;Documentation included"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {/* Multi-Image Product Gallery + Auto 400x400 Thumbnail */}
            <div className="lg:col-span-3 space-y-4 rounded-xl border border-slate-200 bg-[#F4F7FF]/50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#172554] dark:text-slate-100">
                    <ImageIcon className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                    <span>Product Images &amp; Auto-Optimized Gallery (Max {FIRESTORE_MAX_IMAGES})</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    JPG, PNG, WebP, or AVIF are compressed &amp; resized up to{' '}
                    {IMAGE_OPTIMIZATION_PRESETS.product.maxWidth}px before upload. Primary image also
                    auto-generates a 400×400 card thumbnail.
                  </p>
                </div>
                <label className="btn-gradient inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Images (Multi)</span>
                  <input
                    type="file"
                    multiple
                    accept="image/webp,image/avif,image/jpeg,image/png,.webp,.avif,.jpg,.jpeg,.png"
                    className="hidden"
                    onChange={(e) => {
                      handleMultiGallerySelect(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {/* Active Gallery Queue (pre-upload previews + real-time progress + cancel/retry) */}
              {galleryUploads.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {galleryUploads.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 rounded-lg border border-blue-200 bg-white p-2.5 dark:border-blue-900/50 dark:bg-slate-900"
                    >
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="h-12 w-14 shrink-0 rounded border border-slate-200 object-cover dark:border-slate-700"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate font-semibold text-[#172554] dark:text-slate-100">
                            {item.file.name}
                          </span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {item.progress.percent}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className={`h-full transition-all ${
                              item.error ? 'bg-red-600' : 'bg-[#2563EB]'
                            }`}
                            style={{ width: `${item.progress.percent}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                          <span>
                            {item.error
                              ? item.error
                              : `${formatFileSize(item.progress.bytesTransferred)} / ${formatFileSize(
                                  item.progress.totalBytes
                                )}`}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {item.error ? (
                              <button
                                type="button"
                                onClick={() =>
                                  startSingleGalleryUpload(item.id, item.file, item.previewUrl)
                                }
                                className="inline-flex items-center gap-0.5 font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Retry</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => item.task?.cancel()}
                                className="font-semibold text-red-600 hover:underline dark:text-red-400"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Current Gallery Images with Set Primary & Remove */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {form.imageUrls.map((url, idx) => {
                  const isPrimary = url === form.imageUrl || (idx === 0 && !form.imageUrl);
                  return (
                    <div
                      key={`${url}-${idx}`}
                      className={`group relative overflow-hidden rounded-lg border bg-white p-1.5 dark:bg-slate-900 ${
                        isPrimary
                          ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20 dark:border-blue-400'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <img
                        src={resolveAssetUrl(url)}
                        alt={`Product gallery ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="aspect-[4/3] w-full rounded object-cover bg-slate-100 dark:bg-slate-800"
                      />
                      <div className="mt-1.5 flex items-center justify-between gap-1">
                        {isPrimary ? (
                          <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB] dark:bg-blue-950 dark:text-blue-300">
                            <Star className="h-2.5 w-2.5 fill-current" />
                            <span>Primary</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetPrimaryImage(url)}
                            className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:text-slate-300"
                          >
                            Set Primary
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            void handleRemoveGalleryImage(url);
                          }}
                          aria-label="Remove product image"
                          className="rounded p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Paste image URL + Thumbnail field + Demo Preview URL */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                    Add Image by URL (Optional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={manualImageInput}
                      onChange={(e) => setManualImageInput(e.target.value)}
                      placeholder="https://... or /src/assets/..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#172554] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={handleAddManualImageUrl}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      Add URL
                    </button>
                  </div>
                  <div className="pt-1">
                    <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                      Demo Preview URL (Optional)
                    </label>
                    <input
                      type="url"
                      value={form.demoPreviewUrl}
                      onChange={(e) => setForm({ ...form, demoPreviewUrl: e.target.value })}
                      placeholder="https://..."
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <AdminMediaField
                    label={
                      thumbGenerating
                        ? 'Product Thumbnail (Generating 400×400...)'
                        : 'Product Card Thumbnail (400×400 Auto/Custom)'
                    }
                    badge="400 × 400 px"
                    kind="image"
                    folder="products/thumbnails"
                    optimizePreset="thumbnail"
                    value={form.thumbnailUrl}
                    onChange={(nextUrl) => setForm((prev) => ({ ...prev, thumbnailUrl: nextUrl }))}
                    onUploadingChange={(isUp) =>
                      setFieldUploading((prev) => ({ ...prev, thumbnail: isUp }))
                    }
                    onUploaded={async (result, previousUrl) => {
                      trackSessionUpload(result.url);
                      if (previousUrl && previousUrl !== result.url) {
                        await handleReplacedUrl(previousUrl);
                      }
                    }}
                    onCleared={async (previousUrl) => {
                      await handleReplacedUrl(previousUrl);
                    }}
                    placeholder="Auto-generated from primary photo, or upload custom"
                  />
                </div>
              </div>
            </div>

            {/* Individual Product Video & Thumbnail / Poster Management */}
            <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-[#F4F7FF]/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#172554] dark:text-slate-100">
                  <Film className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                  <span>Product Demo Video &amp; Video Poster</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Resumable MP4 upload with pause/resume. Product videos only load when visitors
                  click Play.
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-3 lg:col-span-7">
                  <AdminMediaField
                    label={`${VIDEO_SPECS.product_video.label} (MP4 Only)`}
                    badge={VIDEO_SPECS.product_video.dimensions}
                    kind="video"
                    folder="products/videos"
                    value={form.demoVideoUrl}
                    onChange={(nextUrl) =>
                      setForm((prev) => ({
                        ...prev,
                        demoVideoUrl: nextUrl,
                        demoVideoFileName: nextUrl ? prev.demoVideoFileName : '',
                        demoVideoSize: nextUrl ? prev.demoVideoSize : 0,
                      }))
                    }
                    onUploadingChange={(isUp) =>
                      setFieldUploading((prev) => ({ ...prev, video: isUp }))
                    }
                    onUploaded={async (result, previousUrl) => {
                      trackSessionUpload(result.url);
                      if (previousUrl && previousUrl !== result.url) {
                        await handleReplacedUrl(previousUrl);
                      }
                      setForm((prev) => ({
                        ...prev,
                        demoVideoUrl: result.url,
                        demoVideoFileName: result.originalName || result.filename,
                        demoVideoSize: result.size,
                      }));
                      notify(
                        `Product MP4 video uploaded (${formatFileSize(result.size)}). Save product to apply.`,
                        'success'
                      );
                    }}
                    onCleared={async (previousUrl) => {
                      await handleReplacedUrl(previousUrl);
                      setForm((prev) => ({
                        ...prev,
                        demoVideoUrl: '',
                        demoVideoFileName: '',
                        demoVideoSize: 0,
                      }));
                    }}
                    specTarget={{
                      width: VIDEO_SPECS.product_video.width,
                      height: VIDEO_SPECS.product_video.height,
                      label: VIDEO_SPECS.product_video.label,
                    }}
                  />

                  <AdminMediaField
                    label={`${VIDEO_SPECS.poster.label} (Optional)`}
                    badge={VIDEO_SPECS.poster.dimensions}
                    kind="image"
                    folder="products/thumbnails"
                    optimizePreset="poster"
                    value={form.demoVideoPosterUrl}
                    onChange={(nextUrl) =>
                      setForm((prev) => ({ ...prev, demoVideoPosterUrl: nextUrl }))
                    }
                    onUploadingChange={(isUp) =>
                      setFieldUploading((prev) => ({ ...prev, poster: isUp }))
                    }
                    onUploaded={async (result, previousUrl) => {
                      trackSessionUpload(result.url);
                      if (previousUrl && previousUrl !== result.url) {
                        await handleReplacedUrl(previousUrl);
                      }
                      notify('Video thumbnail / poster uploaded.', 'success');
                    }}
                    onCleared={async (previousUrl) => {
                      await handleReplacedUrl(previousUrl);
                    }}
                    specTarget={{
                      width: VIDEO_SPECS.poster.width,
                      height: VIDEO_SPECS.poster.height,
                      label: VIDEO_SPECS.poster.label,
                    }}
                    placeholder="Defaults to product thumbnail if left blank"
                  />
                </div>

                {/* Product Video Thumbnail / Player Preview */}
                <div className="lg:col-span-5">
                  <div className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    16:9 Product Video Preview (Click Play to Test)
                  </div>
                  <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                    <MediaVideoPlayer
                      videoUrl={form.demoVideoUrl}
                      posterUrl={form.demoVideoPosterUrl || form.thumbnailUrl || form.imageUrl}
                      alt={form.title || 'Product preview'}
                      autoplay={false}
                      loop={false}
                      muted={false}
                      lazy={true}
                      showFullscreen={true}
                      className="aspect-[16/9] w-full"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Product Offer Scheduling */}
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Offer Start Date
              </label>
              <input
                type="date"
                value={form.offerStartDate}
                onChange={(e) => setForm({ ...form, offerStartDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Offer End Date
              </label>
              <input
                type="date"
                value={form.offerEndDate}
                onChange={(e) => setForm({ ...form, offerEndDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  Start Time
                </label>
                <input
                  type="time"
                  value={form.offerStartTime}
                  onChange={(e) => setForm({ ...form, offerStartTime: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  End Time
                </label>
                <input
                  type="time"
                  value={form.offerEndTime}
                  onChange={(e) => setForm({ ...form, offerEndTime: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="lg:col-span-3 flex flex-wrap gap-5 pt-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                <span>Active (Visible on Storefront)</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                />
                <span>Featured on Homepage</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={form.isBestSeller}
                  onChange={(e) => setForm({ ...form, isBestSeller: e.target.checked })}
                />
                <span>Best Seller</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={form.isNewArrival}
                  onChange={(e) => setForm({ ...form, isNewArrival: e.target.checked })}
                />
                <span>New Arrival</span>
              </label>
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                void closeFormAndCleanup();
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || anyUploading}
              className="btn-gradient rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {anyUploading
                ? 'Upload in progress...'
                : saving
                  ? 'Saving...'
                  : editingId
                    ? 'Update Product'
                    : 'Create Product'}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading products...
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No products yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-[#F4F7FF] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Product</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold text-right">Original</th>
                  <th className="px-4 py-3 font-semibold text-right">Offer Price</th>
                  <th className="px-4 py-3 font-semibold">Visibility</th>
                  <th className="px-4 py-3 font-semibold">Featured</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={resolveAssetUrl(p.thumbnailUrl || p.imageUrl)}
                          alt={p.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-10 w-14 rounded border border-slate-200 object-cover dark:border-slate-700"
                        />
                        <div className="max-w-xs">
                          <div className="flex items-center gap-1.5 font-semibold text-[#172554] dark:text-slate-100">
                            <span className="truncate">{p.title}</span>
                            {p.demoVideoUrl && (
                              <span
                                title="Has MP4 Product Video"
                                className="inline-flex shrink-0 items-center gap-0.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB] dark:bg-blue-950 dark:text-blue-300"
                              >
                                <Film className="h-2.5 w-2.5" />
                                <span>MP4</span>
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {p.deliveryTime}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.category}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {(() => {
                        const dual = getProductDualPrices(p, activeRate);
                        return (
                          <div>
                            <div>{formatUsd(dual.originalUsd)}</div>
                            <div className="text-[11px]">{formatInr(dual.originalInr)}</div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#172554] dark:text-slate-100">
                      {(() => {
                        const dual = getProductDualPrices(p, activeRate);
                        return (
                          <div>
                            <div>{formatUsd(dual.effectiveUsd)}</div>
                            <div className="text-[11px] text-[#2563EB] dark:text-blue-400">
                              {formatInr(dual.effectiveInr)}
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(p)}
                        className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                          p.isActive
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {p.isActive ? 'Active' : 'Hidden'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleFeatured(p)}
                        className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                          p.isFeatured
                            ? 'border-blue-200 bg-blue-50 text-[#2563EB] dark:border-blue-900/50 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {p.isFeatured ? 'Featured' : 'Standard'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label={`Edit ${p.title}`}
                          className="rounded border border-slate-200 p-1.5 text-slate-600 hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:text-slate-300 dark:hover:border-blue-500 dark:hover:text-blue-400"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {confirmDeleteId === p.id ? (
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            aria-label={`Delete ${p.title}`}
                            className="rounded border border-slate-200 p-1.5 text-slate-600 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-700 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
