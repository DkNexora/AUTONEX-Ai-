import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Edit3,
  Film,
  Image as ImageIcon,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { MediaVideoPlayer } from '../../components/MediaVideoPlayer.tsx';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import {
  convertInrToUsd,
  convertUsdToInr,
  formatInr,
  formatUsd,
  getProductDualPrices,
} from '../../lib/currency.ts';
import {
  deleteProductFromFirestore,
  fetchAdminProductsFromFirestore,
  isVerifiedFirebaseAdmin,
  saveProductToFirestore,
  syncCatalogProductsToFirestore,
} from '../../lib/firestore-products.ts';
import {
  VIDEO_SPECS,
  checkRecommendedDimensions,
  deleteFirebaseStorageMediaByUrl,
  formatFileSize,
  inspectImageFile,
  inspectVideoFile,
  uploadMediaWithProgress,
  validateImageFileBeforeUpload,
  validateVideoFileBeforeUpload,
} from '../../lib/media-upload.ts';
import type { Product } from '../../types.ts';

type AdminProductRow = Product & {
  firestoreId?: string;
  isSqlBacked?: boolean;
};

const EMPTY_FORM = {
  title: '',
  category: 'n8n_workflows',
  description: '',
  baseCurrency: 'USD' as 'USD' | 'INR',
  originalPrice: 4999,
  discountedPrice: 2999,
  originalPriceUsd: 59,
  discountedPriceUsd: 35,
  imageUrl: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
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

type UploadTarget = 'image' | 'video' | 'poster';

export function AdminProductsTab({ defaultOpenNew = false }: { defaultOpenNew?: boolean }) {
  const {
    authFetch,
    categories,
    settings,
    refreshStorefront,
    notify,
    adminToken,
    customerToken,
    signInWithGoogle,
    user,
  } = useApp();
  const uploadToken = adminToken || (user?.role === 'admin' ? customerToken : null);
  const activeRate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;
  const firebaseAdminActive = isVerifiedFirebaseAdmin();

  const [items, setItems] = useState<AdminProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingFirestore, setSyncingFirestore] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingFirestoreId, setEditingFirestoreId] = useState<string | null>(null);
  const [editingSqlBacked, setEditingSqlBacked] = useState(false);
  const [showForm, setShowForm] = useState(defaultOpenNew);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<Record<UploadTarget, number | null>>({
    image: null,
    video: null,
    poster: null,
  });
  const [mediaWarnings, setMediaWarnings] = useState<Partial<Record<UploadTarget, string>>>({});
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    if (defaultOpenNew) {
      setEditingId(null);
      setEditingFirestoreId(null);
      setEditingSqlBacked(false);
      setForm({
        ...EMPTY_FORM,
        originalPrice: convertUsdToInr(EMPTY_FORM.originalPriceUsd, activeRate),
        discountedPrice: convertUsdToInr(EMPTY_FORM.discountedPriceUsd, activeRate),
      });
      setMediaWarnings({});
      setMediaError(null);
      setShowForm(true);
    }
  }, [defaultOpenNew, activeRate]);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const [sqlRes, fsRes] = await Promise.allSettled([
        authFetch('/api/admin/products', {}, true),
        isVerifiedFirebaseAdmin()
          ? fetchAdminProductsFromFirestore(activeRate)
          : Promise.resolve([] as Array<Product & { firestoreId: string }>),
      ]);

      const merged = new Map<string, AdminProductRow>();

      if (sqlRes.status === 'fulfilled' && sqlRes.value.ok) {
        const sqlData = await sqlRes.value.json().catch(() => []);
        if (Array.isArray(sqlData)) {
          for (const row of sqlData as Product[]) {
            merged.set(row.slug, { ...row, isSqlBacked: true });
          }
        }
      }

      if (fsRes.status === 'fulfilled' && Array.isArray(fsRes.value)) {
        for (const fsRow of fsRes.value) {
          const existing = merged.get(fsRow.slug);
          merged.set(fsRow.slug, {
            ...fsRow,
            id: existing?.id || fsRow.id,
            firestoreId: fsRow.firestoreId,
            isSqlBacked: Boolean(existing?.isSqlBacked),
          });
        }
      }

      setItems(Array.from(merged.values()));
    } finally {
      setLoading(false);
    }
  }, [authFetch, activeRate]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const anyUploading =
    progress.image !== null || progress.video !== null || progress.poster !== null;

  const cleanupUnsavedUpload = async (url: string) => {
    if (!url) return;
    if (url.includes('firebasestorage.googleapis.com')) {
      await deleteFirebaseStorageMediaByUrl(url);
      return;
    }
    if (!url.startsWith('/uploads/')) return;
    await authFetch(`/api/admin/upload?url=${encodeURIComponent(url)}`, { method: 'DELETE' }, true).catch(
      () => {}
    );
  };

  const handleUpload = async (file: File, target: UploadTarget) => {
    setMediaError(null);

    if (target === 'video') {
      const err = validateVideoFileBeforeUpload(file);
      if (err) {
        setMediaError(err);
        notify(err, 'error');
        return;
      }
      const inspected = await inspectVideoFile(file);
      const warn = checkRecommendedDimensions(
        inspected.width,
        inspected.height,
        VIDEO_SPECS.product_video.width,
        VIDEO_SPECS.product_video.height,
        VIDEO_SPECS.product_video.label
      );
      setMediaWarnings((p) => ({ ...p, video: warn || undefined }));
    } else {
      const err = validateImageFileBeforeUpload(file, false);
      if (err) {
        setMediaError(err);
        notify(err, 'error');
        return;
      }
      if (target === 'poster') {
        const inspected = await inspectImageFile(file);
        const warn = checkRecommendedDimensions(
          inspected.width,
          inspected.height,
          VIDEO_SPECS.poster.width,
          VIDEO_SPECS.poster.height,
          VIDEO_SPECS.poster.label
        );
        setMediaWarnings((p) => ({ ...p, poster: warn || undefined }));
      }
    }

    setProgress((p) => ({ ...p, [target]: 0 }));
    try {
      const result = await uploadMediaWithProgress({
        file,
        kind: target === 'video' ? 'video' : 'image',
        token: uploadToken,
        onProgress: (pct) => setProgress((p) => ({ ...p, [target]: pct })),
      });

      if (target === 'image') {
        if (form.imageUrl && form.imageUrl !== result.url) {
          await cleanupUnsavedUpload(form.imageUrl);
        }
        setForm((prev) => ({ ...prev, imageUrl: result.url }));
        notify('Product image uploaded.', 'success');
      } else if (target === 'video') {
        if (form.demoVideoUrl && form.demoVideoUrl !== result.url) {
          await cleanupUnsavedUpload(form.demoVideoUrl);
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
      } else {
        if (form.demoVideoPosterUrl && form.demoVideoPosterUrl !== result.url) {
          await cleanupUnsavedUpload(form.demoVideoPosterUrl);
        }
        setForm((prev) => ({ ...prev, demoVideoPosterUrl: result.url }));
        notify('Video thumbnail / poster uploaded.', 'success');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setMediaError(msg);
      notify(msg, 'error');
    } finally {
      setProgress((p) => ({ ...p, [target]: null }));
    }
  };

  const handleClearMedia = async (target: UploadTarget) => {
    if (target === 'video') {
      await cleanupUnsavedUpload(form.demoVideoUrl);
      setForm((prev) => ({
        ...prev,
        demoVideoUrl: '',
        demoVideoFileName: '',
        demoVideoSize: 0,
      }));
      setMediaWarnings((p) => ({ ...p, video: undefined }));
      notify('Product video removed. Save product to confirm.', 'info');
    } else if (target === 'poster') {
      await cleanupUnsavedUpload(form.demoVideoPosterUrl);
      setForm((prev) => ({ ...prev, demoVideoPosterUrl: '' }));
      setMediaWarnings((p) => ({ ...p, poster: undefined }));
      notify('Video thumbnail removed.', 'info');
    } else {
      await cleanupUnsavedUpload(form.imageUrl);
      setForm((prev) => ({
        ...prev,
        imageUrl: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
      }));
      notify('Product image reset to category fallback.', 'info');
    }
  };

  const openNew = () => {
    setEditingId(null);
    setEditingFirestoreId(null);
    setEditingSqlBacked(false);
    setForm({
      ...EMPTY_FORM,
      originalPrice: convertUsdToInr(EMPTY_FORM.originalPriceUsd, activeRate),
      discountedPrice: convertUsdToInr(EMPTY_FORM.discountedPriceUsd, activeRate),
    });
    setMediaWarnings({});
    setMediaError(null);
    setShowForm(true);
  };

  const openEdit = (p: AdminProductRow) => {
    setEditingId(p.id);
    setEditingFirestoreId(p.firestoreId || p.slug || null);
    setEditingSqlBacked(Boolean(p.isSqlBacked));
    setMediaWarnings({});
    setMediaError(null);
    const dual = getProductDualPrices(p, activeRate);
    const baseCur = p.baseCurrency === 'USD' ? 'USD' : 'INR';
    setForm({
      title: p.title,
      category: p.category,
      description: p.description,
      baseCurrency: baseCur,
      originalPrice: p.originalPrice,
      discountedPrice: p.discountedPrice,
      originalPriceUsd: dual.originalUsd,
      discountedPriceUsd: p.discountedPriceUsd && p.discountedPriceUsd > 0 ? p.discountedPriceUsd : convertInrToUsd(p.discountedPrice, activeRate),
      imageUrl: p.imageUrl,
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
      const payload = {
        ...form,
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
      let sqlSaved = false;
      let firestoreSaved = false;
      let sqlError = '';
      let firestoreError = '';

      if (isVerifiedFirebaseAdmin()) {
        try {
          await saveProductToFirestore(
            {
              ...payload,
              id: editingId || undefined,
              slug: editingItem?.slug,
            },
            editingFirestoreId || editingItem?.firestoreId || editingItem?.slug || null
          );
          firestoreSaved = true;
        } catch (fsErr: unknown) {
          firestoreError =
            fsErr instanceof Error ? fsErr.message : 'Cloud Firestore save failed.';
        }
      }

      try {
        const useSqlPut = Boolean(editingId && (editingSqlBacked || editingItem?.isSqlBacked));
        const url = useSqlPut ? `/api/admin/products/${editingId}` : '/api/admin/products';
        const method = useSqlPut ? 'PUT' : 'POST';
        const res = await authFetch(
          url,
          {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
          true
        );
        if (res.ok) {
          sqlSaved = true;
        } else {
          const data = await res.json().catch(() => ({}));
          sqlError = data.error || 'Could not save product to database.';
        }
      } catch (err: unknown) {
        sqlError = err instanceof Error ? err.message : 'Backend database unreachable.';
      }

      if (!firestoreSaved && !sqlSaved) {
        throw new Error(firestoreError || sqlError || 'Could not save product.');
      }

      if (firestoreSaved && sqlSaved) {
        notify(
          editingId ? 'Product updated in PostgreSQL & Cloud Firestore.' : 'Product created in PostgreSQL & Cloud Firestore.',
          'success'
        );
      } else if (firestoreSaved) {
        notify(editingId ? 'Product updated in Cloud Firestore.' : 'Product created in Cloud Firestore.', 'success');
      } else {
        notify(editingId ? 'Product updated.' : 'Product created.', 'success');
      }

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
    let updated = false;

    if (isVerifiedFirebaseAdmin()) {
      try {
        await saveProductToFirestore(
          { ...p, isActive: nextActive },
          p.firestoreId || p.slug
        );
        updated = true;
      } catch {
        // Fallback to SQL attempt below
      }
    }

    if (p.isSqlBacked !== false) {
      try {
        const res = await authFetch(
          `/api/admin/products/${p.id}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isActive: nextActive }),
          },
          true
        );
        if (res.ok) updated = true;
      } catch {
        // Ignore if SQL backend unavailable when Firestore updated
      }
    }

    if (updated) {
      await Promise.all([loadProducts(), refreshStorefront()]);
      notify(`Product ${nextActive ? 'activated' : 'deactivated'}.`, 'info');
    } else {
      notify('Unable to update product visibility.', 'error');
    }
  };

  const handleToggleFeatured = async (p: AdminProductRow) => {
    const nextFeatured = !p.isFeatured;
    let updated = false;

    if (isVerifiedFirebaseAdmin()) {
      try {
        await saveProductToFirestore(
          { ...p, isFeatured: nextFeatured },
          p.firestoreId || p.slug
        );
        updated = true;
      } catch {
        // Fallback to SQL attempt below
      }
    }

    if (p.isSqlBacked !== false) {
      try {
        const res = await authFetch(
          `/api/admin/products/${p.id}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isFeatured: nextFeatured }),
          },
          true
        );
        if (res.ok) updated = true;
      } catch {
        // Ignore if SQL backend unavailable when Firestore updated
      }
    }

    if (updated) {
      await Promise.all([loadProducts(), refreshStorefront()]);
    }
  };

  const handleDelete = async (p: AdminProductRow) => {
    let deleted = false;

    if (isVerifiedFirebaseAdmin()) {
      try {
        await deleteProductFromFirestore(p.firestoreId || p.slug);
        deleted = true;
      } catch {
        // Fallback to SQL delete
      }
    }

    if (p.isSqlBacked !== false) {
      try {
        const res = await authFetch(`/api/admin/products/${p.id}`, { method: 'DELETE' }, true);
        if (res.ok) deleted = true;
      } catch {
        // Ignore if SQL unavailable when Firestore deleted
      }
    }

    if (deleted) {
      await Promise.allSettled([
        deleteFirebaseStorageMediaByUrl(p.imageUrl),
        deleteFirebaseStorageMediaByUrl(p.demoVideoUrl),
        deleteFirebaseStorageMediaByUrl(p.demoVideoPosterUrl || ''),
      ]);
      setConfirmDeleteId(null);
      notify('Product deleted.', 'info');
      await Promise.all([loadProducts(), refreshStorefront()]);
    } else {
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
              onClick={() => setShowForm(false)}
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

            {/* Product Image Upload + URL */}
            <div className="lg:col-span-2 space-y-2">
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Product Image URL or Upload (WebP / AVIF / JPEG / PNG)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                  className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-[#F4F7FF] px-3 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{progress.image !== null ? `${progress.image}%` : 'Upload'}</span>
                  <input
                    type="file"
                    accept="image/webp,image/avif,image/jpeg,image/png,.webp,.avif,.jpg,.jpeg,.png"
                    disabled={progress.image !== null}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleUpload(f, 'image');
                    }}
                  />
                </label>
              </div>
              {progress.image !== null && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-[#2563EB] transition-all"
                    style={{ width: `${progress.image}%` }}
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Demo Preview URL (Optional)
              </label>
              <input
                type="url"
                value={form.demoPreviewUrl}
                onChange={(e) => setForm({ ...form, demoPreviewUrl: e.target.value })}
                placeholder="https://..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {/* Individual Product Video & Thumbnail / Poster Management */}
            <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-[#F4F7FF]/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#172554] dark:text-slate-100">
                  <Film className="h-4 w-4 text-[#2563EB] dark:text-blue-400" />
                  <span>Product Demo Video & Thumbnail / Poster</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Product videos never autoplay on product pages; fallback image shows if omitted.
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-4 lg:col-span-7">
                  {/* Product Video Upload */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#172554] dark:text-slate-200">
                        {VIDEO_SPECS.product_video.label} (MP4 Only)
                      </label>
                      <span className="rounded bg-blue-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E40AF] dark:bg-blue-950 dark:text-blue-300">
                        {VIDEO_SPECS.product_video.dimensions}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={form.demoVideoUrl}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            demoVideoUrl: e.target.value,
                            demoVideoFileName: e.target.value ? form.demoVideoFileName : '',
                            demoVideoSize: e.target.value ? form.demoVideoSize : 0,
                          })
                        }
                        placeholder="/uploads/... or https://.../demo.mp4"
                        className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {progress.video !== null
                            ? `${progress.video}%`
                            : form.demoVideoUrl
                              ? 'Replace MP4'
                              : 'Upload MP4'}
                        </span>
                        <input
                          type="file"
                          accept="video/mp4,.mp4"
                          disabled={progress.video !== null}
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) handleUpload(f, 'video');
                          }}
                        />
                      </label>
                      {form.demoVideoUrl && (
                        <button
                          type="button"
                          onClick={() => handleClearMedia('video')}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>

                    {progress.video !== null && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-semibold text-[#2563EB] dark:text-blue-400">
                          <span>Uploading product video...</span>
                          <span className="font-mono">{progress.video}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full bg-[#2563EB] transition-all"
                            style={{ width: `${progress.video}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {(form.demoVideoFileName || form.demoVideoSize > 0) && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        Video file:{' '}
                        <span className="font-semibold text-[#172554] dark:text-slate-200">
                          {form.demoVideoFileName || 'Uploaded MP4'}
                        </span>{' '}
                        {form.demoVideoSize > 0 && `(${formatFileSize(form.demoVideoSize)})`}
                      </div>
                    )}

                    {mediaWarnings.video && (
                      <div className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{mediaWarnings.video}</span>
                      </div>
                    )}
                  </div>

                  {/* Video Thumbnail / Poster Upload */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-[#172554] dark:text-slate-200">
                        <ImageIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>{VIDEO_SPECS.poster.label} (Optional)</span>
                      </label>
                      <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        {VIDEO_SPECS.poster.dimensions}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={form.demoVideoPosterUrl}
                        onChange={(e) => setForm({ ...form, demoVideoPosterUrl: e.target.value })}
                        placeholder="Defaults to product image if left blank"
                        className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {progress.poster !== null ? `${progress.poster}%` : 'Upload Poster'}
                        </span>
                        <input
                          type="file"
                          accept="image/webp,image/avif,image/jpeg,image/png,.webp,.avif,.jpg,.jpeg,.png"
                          disabled={progress.poster !== null}
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) handleUpload(f, 'poster');
                          }}
                        />
                      </label>
                      {form.demoVideoPosterUrl && (
                        <button
                          type="button"
                          onClick={() => handleClearMedia('poster')}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {progress.poster !== null && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full bg-emerald-600 transition-all"
                          style={{ width: `${progress.poster}%` }}
                        />
                      </div>
                    )}

                    {mediaWarnings.poster && (
                      <div className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-300">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{mediaWarnings.poster}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Product Video Thumbnail / Player Preview */}
                <div className="lg:col-span-5">
                  <div className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    16:9 Product Video Preview (Click Play to Test)
                  </div>
                  <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
                    <MediaVideoPlayer
                      videoUrl={form.demoVideoUrl}
                      posterUrl={form.demoVideoPosterUrl || form.imageUrl}
                      alt={form.title || 'Product preview'}
                      autoplay={false}
                      loop={false}
                      muted={false}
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
              onClick={() => setShowForm(false)}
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
                          src={resolveAssetUrl(p.imageUrl)}
                          alt={p.title}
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
