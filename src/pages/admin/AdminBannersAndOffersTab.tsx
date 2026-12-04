import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Monitor,
  Plus,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import {
  deleteBannerFromFirestore,
  deleteOfferFromFirestore,
  fetchAdminBannersFromFirestore,
  fetchAdminOffersFromFirestore,
  saveBannerToFirestore,
  saveOfferToFirestore,
} from '../../lib/firebase-store.ts';
import {
  BANNER_SPECS,
  checkRecommendedDimensions,
  deleteFirebaseStorageMediaByUrl,
  inspectImageFile,
  uploadMediaWithProgress,
  validateImageFileBeforeUpload,
} from '../../lib/media-upload.ts';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import type { Banner, MonthlyOffer } from '../../types.ts';

type BannerSlot = 'desktop' | 'tablet' | 'mobile';

const DESKTOP_PRESETS = [
  { value: 'promotional', spec: BANNER_SPECS.promotional },
  { value: 'hero', spec: BANNER_SPECS.hero },
  { value: 'desktop_full', spec: BANNER_SPECS.desktop_full },
] as const;

const MOBILE_PRESETS = [
  { value: 'mobile', spec: BANNER_SPECS.mobile },
  { value: 'mobile_full', spec: BANNER_SPECS.mobile_full },
] as const;

const EMPTY_BANNER_FORM = {
  title: '',
  subtitle: '',
  imageUrl: '/src/assets/images/promo_monthly_offer_1796212538649.jpg',
  tabletImageUrl: '',
  mobileImageUrl: '',
  buttonText: 'Explore Offers',
  buttonLink: '/products',
  displayDuration: 6,
  startDate: '',
  endDate: '',
  isActive: true,
  bannerType: 'promotional',
};

export function AdminBannersTab() {
  const { refreshStorefront, notify } = useApp();

  const [banners, setBanners] = useState<Array<Banner & { firestoreId?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingFirestoreId, setEditingFirestoreId] = useState<string | null>(null);
  const [mobileSpecKey, setMobileSpecKey] = useState<'mobile' | 'mobile_full'>('mobile');
  const [previewViewport, setPreviewViewport] = useState<BannerSlot>('desktop');
  const [progress, setProgress] = useState<Record<BannerSlot, number | null>>({
    desktop: null,
    tablet: null,
    mobile: null,
  });
  const [dimWarnings, setDimWarnings] = useState<Partial<Record<BannerSlot, string>>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_BANNER_FORM);

  const activeDesktopSpec =
    DESKTOP_PRESETS.find((p) => p.value === form.bannerType)?.spec || BANNER_SPECS.promotional;
  const activeMobileSpec =
    MOBILE_PRESETS.find((p) => p.value === mobileSpecKey)?.spec || BANNER_SPECS.mobile;

  const anyUploading =
    progress.desktop !== null || progress.tablet !== null || progress.mobile !== null;

  const loadBanners = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminBannersFromFirestore();
      setBanners(data);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to load banners.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadBanners();
  }, [loadBanners]);

  const cleanupUnsavedUpload = async (url: string) => {
    if (!url || !url.includes('firebasestorage.googleapis.com')) return;
    await deleteFirebaseStorageMediaByUrl(url);
  };

  const handleUpload = async (file: File, slot: BannerSlot) => {
    setBannerError(null);
    const err = validateImageFileBeforeUpload(file, false);
    if (err) {
      setBannerError(err);
      notify(err, 'error');
      return;
    }

    const spec =
      slot === 'desktop'
        ? activeDesktopSpec
        : slot === 'tablet'
          ? BANNER_SPECS.tablet
          : activeMobileSpec;

    const inspected = await inspectImageFile(file);
    const warn = checkRecommendedDimensions(
      inspected.width,
      inspected.height,
      spec.width,
      spec.height,
      spec.label
    );
    setDimWarnings((prev) => ({ ...prev, [slot]: warn || undefined }));

    setProgress((prev) => ({ ...prev, [slot]: 0 }));
    try {
      const result = await uploadMediaWithProgress({
        file,
        kind: 'image',
        folder: 'banners',
        onProgress: (pct) => setProgress((prev) => ({ ...prev, [slot]: pct })),
      });

      const oldUrl =
        slot === 'desktop'
          ? form.imageUrl
          : slot === 'tablet'
            ? form.tabletImageUrl
            : form.mobileImageUrl;
      if (oldUrl && oldUrl !== result.url) {
        await cleanupUnsavedUpload(oldUrl);
      }

      if (slot === 'desktop') setForm((p) => ({ ...p, imageUrl: result.url }));
      else if (slot === 'tablet') setForm((p) => ({ ...p, tabletImageUrl: result.url }));
      else setForm((p) => ({ ...p, mobileImageUrl: result.url }));

      notify(`${spec.label} image uploaded. Save banner to apply.`, 'success');
    } catch (uploadErr: unknown) {
      const msg = uploadErr instanceof Error ? uploadErr.message : 'Upload failed.';
      setBannerError(msg);
      notify(msg, 'error');
    } finally {
      setProgress((prev) => ({ ...prev, [slot]: null }));
    }
  };

  const clearSlot = async (slot: BannerSlot) => {
    if (slot === 'desktop') {
      await cleanupUnsavedUpload(form.imageUrl);
      setForm((p) => ({
        ...p,
        imageUrl: '/src/assets/images/promo_monthly_offer_1796212538649.jpg',
      }));
      setDimWarnings((p) => ({ ...p, desktop: undefined }));
    } else if (slot === 'tablet') {
      await cleanupUnsavedUpload(form.tabletImageUrl);
      setForm((p) => ({ ...p, tabletImageUrl: '' }));
      setDimWarnings((p) => ({ ...p, tablet: undefined }));
    } else {
      await cleanupUnsavedUpload(form.mobileImageUrl);
      setForm((p) => ({ ...p, mobileImageUrl: '' }));
      setDimWarnings((p) => ({ ...p, mobile: undefined }));
    }
  };

  const openNew = () => {
    setEditingId(null);
    setEditingFirestoreId(null);
    setForm(EMPTY_BANNER_FORM);
    setDimWarnings({});
    setBannerError(null);
    setShowForm(true);
  };

  const openEdit = (b: Banner & { firestoreId?: string }) => {
    setEditingId(b.id);
    setEditingFirestoreId(b.firestoreId || `banner-${b.id}`);
    setDimWarnings({});
    setBannerError(null);
    setForm({
      title: b.title,
      subtitle: b.subtitle || '',
      imageUrl: b.imageUrl,
      tabletImageUrl: b.tabletImageUrl || '',
      mobileImageUrl: b.mobileImageUrl || '',
      buttonText: b.buttonText || 'Explore Offers',
      buttonLink: b.buttonLink || '/products',
      displayDuration: b.displayDuration || 6,
      startDate: b.startDate || '',
      endDate: b.endDate || '',
      isActive: b.isActive,
      bannerType: b.bannerType || 'promotional',
    });
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || anyUploading) return;
    setSaving(true);
    setBannerError(null);
    try {
      await saveBannerToFirestore({
        ...form,
        id: editingId || undefined,
        firestoreId: editingFirestoreId || undefined,
      });
      notify(editingId ? 'Banner updated.' : 'Banner created.', 'success');
      setShowForm(false);
      setEditingId(null);
      setEditingFirestoreId(null);
      setForm(EMPTY_BANNER_FORM);
      await Promise.all([loadBanners(), refreshStorefront()]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed.';
      setBannerError(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (b: Banner & { firestoreId?: string }) => {
    try {
      await saveBannerToFirestore({
        ...b,
        isActive: !b.isActive,
        firestoreId: b.firestoreId || `banner-${b.id}`,
      });
      await Promise.all([loadBanners(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not update banner.', 'error');
    }
  };

  const handleDelete = async (b: Banner & { firestoreId?: string }) => {
    try {
      await deleteBannerFromFirestore(b.firestoreId || `banner-${b.id}`);
      await Promise.allSettled([
        deleteFirebaseStorageMediaByUrl(b.imageUrl),
        deleteFirebaseStorageMediaByUrl(b.tabletImageUrl || ''),
        deleteFirebaseStorageMediaByUrl(b.mobileImageUrl || ''),
      ]);
      notify('Banner deleted.', 'info');
      await Promise.all([loadBanners(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not delete banner.', 'error');
    }
  };

  const previewImageSrc =
    previewViewport === 'mobile'
      ? form.mobileImageUrl || form.tabletImageUrl || form.imageUrl
      : previewViewport === 'tablet'
        ? form.tabletImageUrl || form.imageUrl
        : form.imageUrl;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
            Banner Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload responsive Desktop, Tablet, and Mobile banner images (WebP, AVIF, JPEG, PNG) with
            live device previews.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="btn-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          <span>Add Banner</span>
        </button>
      </div>

      {/* Exact Recommended Banner Resolution Guide */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {Object.values(BANNER_SPECS).map((spec) => (
          <div
            key={spec.key}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="text-[11px] font-semibold text-[#172554] dark:text-slate-200">
              {spec.label}
            </div>
            <div className="mt-0.5 font-mono text-xs font-bold text-[#2563EB] dark:text-blue-400">
              {spec.dimensions}
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
              {editingId ? 'Edit Responsive Banner' : 'Create Responsive Banner'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {bannerError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{bannerError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Banner Title *
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Banner Subtitle
              </label>
              <input
                type="text"
                value={form.subtitle}
                onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Desktop Banner Type & Size
              </label>
              <select
                value={form.bannerType}
                onChange={(e) => setForm({ ...form, bannerType: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {DESKTOP_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.spec.label} ({p.spec.dimensions})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Three Responsive Banner Upload Slots */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Desktop Banner Image */}
            <div className="space-y-2 rounded-lg border border-slate-200 bg-[#F4F7FF]/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#172554] dark:text-slate-100">
                  <Monitor className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400" />
                  <span>{activeDesktopSpec.label}</span>
                </span>
                <span className="rounded bg-blue-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E40AF] dark:bg-blue-950 dark:text-blue-300">
                  {activeDesktopSpec.dimensions}
                </span>
              </div>
              <input
                type="text"
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                placeholder="/uploads/... or https://..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#172554] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center gap-2">
                <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {progress.desktop !== null ? `${progress.desktop}%` : 'Upload Desktop'}
                  </span>
                  <input
                    type="file"
                    accept="image/webp,image/avif,image/jpeg,image/png,.webp,.avif,.jpg,.jpeg,.png"
                    disabled={progress.desktop !== null}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleUpload(f, 'desktop');
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => clearSlot('desktop')}
                  title="Reset desktop image"
                  className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {progress.desktop !== null && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-[#2563EB] transition-all"
                    style={{ width: `${progress.desktop}%` }}
                  />
                </div>
              )}
              {dimWarnings.desktop && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  {dimWarnings.desktop}
                </div>
              )}
            </div>

            {/* Tablet Banner Image */}
            <div className="space-y-2 rounded-lg border border-slate-200 bg-[#F4F7FF]/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#172554] dark:text-slate-100">
                  <Tablet className="h-3.5 w-3.5 text-[#7C3AED] dark:text-violet-400" />
                  <span>{BANNER_SPECS.tablet.label}</span>
                </span>
                <span className="rounded bg-violet-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#5B21B6] dark:bg-violet-950 dark:text-violet-300">
                  {BANNER_SPECS.tablet.dimensions}
                </span>
              </div>
              <input
                type="text"
                value={form.tabletImageUrl}
                onChange={(e) => setForm({ ...form, tabletImageUrl: e.target.value })}
                placeholder="Optional tablet image URL"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#172554] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center gap-2">
                <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {progress.tablet !== null ? `${progress.tablet}%` : 'Upload Tablet'}
                  </span>
                  <input
                    type="file"
                    accept="image/webp,image/avif,image/jpeg,image/png,.webp,.avif,.jpg,.jpeg,.png"
                    disabled={progress.tablet !== null}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleUpload(f, 'tablet');
                    }}
                  />
                </label>
                {form.tabletImageUrl && (
                  <button
                    type="button"
                    onClick={() => clearSlot('tablet')}
                    title="Clear tablet image"
                    className="rounded-lg border border-red-200 bg-red-50 p-2 text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {progress.tablet !== null && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-[#7C3AED] transition-all"
                    style={{ width: `${progress.tablet}%` }}
                  />
                </div>
              )}
              {dimWarnings.tablet && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  {dimWarnings.tablet}
                </div>
              )}
            </div>

            {/* Mobile Banner Image */}
            <div className="space-y-2 rounded-lg border border-slate-200 bg-[#F4F7FF]/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#172554] dark:text-slate-100">
                  <Smartphone className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{activeMobileSpec.label}</span>
                </span>
                <select
                  value={mobileSpecKey}
                  onChange={(e) =>
                    setMobileSpecKey(e.target.value as 'mobile' | 'mobile_full')
                  }
                  className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950 dark:text-emerald-300"
                >
                  {MOBILE_PRESETS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.spec.dimensions}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={form.mobileImageUrl}
                onChange={(e) => setForm({ ...form, mobileImageUrl: e.target.value })}
                placeholder="Optional mobile image URL"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-[#172554] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center gap-2">
                <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {progress.mobile !== null ? `${progress.mobile}%` : 'Upload Mobile'}
                  </span>
                  <input
                    type="file"
                    accept="image/webp,image/avif,image/jpeg,image/png,.webp,.avif,.jpg,.jpeg,.png"
                    disabled={progress.mobile !== null}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleUpload(f, 'mobile');
                    }}
                  />
                </label>
                {form.mobileImageUrl && (
                  <button
                    type="button"
                    onClick={() => clearSlot('mobile')}
                    title="Clear mobile image"
                    className="rounded-lg border border-red-200 bg-red-50 p-2 text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {progress.mobile !== null && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${progress.mobile}%` }}
                  />
                </div>
              )}
              {dimWarnings.mobile && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  {dimWarnings.mobile}
                </div>
              )}
            </div>
          </div>

          {/* Live Responsive Preview Before Saving */}
          <div className="rounded-xl border border-slate-200 bg-[#F4F7FF]/40 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#172554] dark:text-slate-100">
                Responsive Preview Before Saving
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-800">
                {(['desktop', 'tablet', 'mobile'] as const).map((vp) => (
                  <button
                    key={vp}
                    type="button"
                    onClick={() => setPreviewViewport(vp)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize ${
                      previewViewport === vp
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {vp}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-center">
              <img
                src={resolveAssetUrl(previewImageSrc)}
                alt="Banner preview"
                referrerPolicy="no-referrer"
                className={`rounded-lg border border-slate-200 object-cover dark:border-slate-700 ${
                  previewViewport === 'mobile'
                    ? 'aspect-[3/4] w-56'
                    : previewViewport === 'tablet'
                      ? 'aspect-[16/9] w-full max-w-lg'
                      : 'aspect-[3/1] w-full'
                }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Button Text
              </label>
              <input
                type="text"
                value={form.buttonText}
                onChange={(e) => setForm({ ...form, buttonText: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Button Link
              </label>
              <input
                type="text"
                value={form.buttonLink}
                onChange={(e) => setForm({ ...form, buttonLink: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Display Duration (seconds)
              </label>
              <input
                type="number"
                min={2}
                value={form.displayDuration}
                onChange={(e) => setForm({ ...form, displayDuration: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  Start Date
                </label>
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  End Date
                </label>
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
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
                    ? 'Update Banner'
                    : 'Save Banner'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {loading ? (
          <div className="col-span-2 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading banners...
          </div>
        ) : banners.length === 0 ? (
          <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            No promotional banners added yet.
          </div>
        ) : (
          banners.map((b) => (
            <div
              key={b.id}
              className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <img
                src={resolveAssetUrl(b.imageUrl)}
                alt={b.title}
                referrerPolicy="no-referrer"
                className="aspect-[16/7] w-full bg-slate-100 object-cover dark:bg-slate-800"
              />
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
                      {b.title}
                    </h3>
                    <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[#2563EB] dark:bg-blue-950 dark:text-blue-300">
                        Desktop
                      </span>
                      {b.tabletImageUrl && (
                        <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[#7C3AED] dark:bg-violet-950 dark:text-violet-300">
                          Tablet
                        </span>
                      )}
                      {b.mobileImageUrl && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                          Mobile
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleActive(b)}
                    className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                      b.isActive
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {b.isActive ? 'Active' : 'Paused'}
                  </button>
                </div>
                {b.subtitle && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">{b.subtitle}</p>
                )}
                <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span>
                    Duration: {b.displayDuration}s · CTA: {b.buttonText}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(b)}
                      aria-label={`Edit banner ${b.title}`}
                      className="rounded border border-slate-200 p-1.5 text-slate-600 hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:text-slate-300 dark:hover:border-blue-500 dark:hover:text-blue-400"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(b)}
                      aria-label={`Delete banner ${b.title}`}
                      className="rounded border border-slate-200 p-1.5 text-slate-600 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-700 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function AdminOffersTab() {
  const { refreshStorefront, notify } = useApp();
  const [offers, setOffers] = useState<Array<MonthlyOffer & { firestoreId?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const nextMonth = new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    title: '',
    subtitle: '',
    discountPercentage: 25,
    startDate: today,
    endDate: nextMonth,
    startTime: '00:00',
    endTime: '23:59',
    bannerImageUrl: '/src/assets/images/promo_monthly_offer_1796212538649.jpg',
    targetCategory: 'all',
    isActive: true,
  });

  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminOffersFromFirestore();
      setOffers(data);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to load offers.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadOffers();
  }, [loadOffers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveOfferToFirestore(form);
      notify('Monthly offer scheduled.', 'success');
      setShowForm(false);
      await Promise.all([loadOffers(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not schedule offer.', 'error');
    }
  };

  const toggleOffer = async (o: MonthlyOffer & { firestoreId?: string }) => {
    try {
      await saveOfferToFirestore({
        ...o,
        isActive: !o.isActive,
        firestoreId: o.firestoreId || `offer-${o.id}`,
      });
      await Promise.all([loadOffers(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not update offer.', 'error');
    }
  };

  const deleteOffer = async (o: MonthlyOffer & { firestoreId?: string }) => {
    try {
      await deleteOfferFromFirestore(o.firestoreId || `offer-${o.id}`);
      notify('Offer removed.', 'info');
      await Promise.all([loadOffers(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not delete offer.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
            Monthly & Timed Offer Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Active offers automatically calculate discounted prices and display live countdown timers
            until expiration.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="btn-gradient inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          <span>Create Monthly Offer</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Offer Title *
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. December Automation Festival"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Discount Percentage (%) *
              </label>
              <input
                type="number"
                min={1}
                max={90}
                required
                value={form.discountPercentage}
                onChange={(e) => setForm({ ...form, discountPercentage: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Subtitle
              </label>
              <input
                type="text"
                value={form.subtitle}
                onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Target Category
              </label>
              <select
                value={form.targetCategory}
                onChange={(e) => setForm({ ...form, targetCategory: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="all">All Categories</option>
                <option value="n8n_workflows">n8n Workflows</option>
                <option value="website_development">Website Development</option>
                <option value="applications">Android & Web Applications</option>
                <option value="presentations">Presentations (PPT)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Start Date *
              </label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Start Time *
              </label>
              <input
                type="time"
                required
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                End Date *
              </label>
              <input
                type="date"
                required
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                End Time *
              </label>
              <input
                type="time"
                required
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button type="submit" className="btn-gradient rounded-lg px-5 py-2 text-xs font-semibold">
              Schedule Offer
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            Loading monthly offers...
          </div>
        ) : offers.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            No monthly offers scheduled yet.
          </div>
        ) : (
          offers.map((o) => (
            <div
              key={o.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-bold text-[#2563EB] dark:text-blue-400">
                    {o.discountPercentage}% OFF
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Target: {o.targetCategory}
                  </span>
                </div>
                <h3 className="mt-1 font-display text-base font-semibold text-[#172554] dark:text-slate-100">
                  {o.title}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Window: {o.startDate} {o.startTime} → {o.endDate} {o.endTime}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleOffer(o)}
                  className={`rounded border px-3 py-1.5 text-xs font-semibold ${
                    o.isActive
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {o.isActive ? 'Enabled' : 'Disabled'}
                </button>
                <button
                  type="button"
                  onClick={() => deleteOffer(o)}
                  aria-label={`Delete offer ${o.title}`}
                  className="rounded border border-slate-200 p-2 text-slate-600 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-700 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
