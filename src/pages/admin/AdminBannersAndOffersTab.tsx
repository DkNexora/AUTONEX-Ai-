import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  Film,
  Image as ImageIcon,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { MediaVideoPlayer } from '../../components/MediaVideoPlayer.tsx';
import { AdminMediaField, useDeferredMediaCleanup } from '../../components/admin/AdminMediaField.tsx';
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
  VIDEO_SPECS,
  deleteFirebaseStorageMediaByUrl,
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

const DEFAULT_PROMO_IMG = '/src/assets/images/promo_monthly_offer_1796212538649.jpg';

const EMPTY_BANNER_FORM = {
  title: '',
  subtitle: '',
  imageUrl: DEFAULT_PROMO_IMG,
  tabletImageUrl: '',
  mobileImageUrl: '',
  mediaType: 'image' as 'image' | 'video',
  mediaUrl: '',
  mobileMediaUrl: '',
  posterUrl: '',
  autoplay: true,
  muted: true,
  loop: true,
  displayOrder: 0,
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
  const {
    initPersisted,
    trackSessionUpload,
    handleReplacedUrl,
    commitSavedUrls,
    discardSessionUploads,
  } = useDeferredMediaCleanup();

  const [banners, setBanners] = useState<Array<Banner & { firestoreId?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingFirestoreId, setEditingFirestoreId] = useState<string | null>(null);
  const [mobileSpecKey, setMobileSpecKey] = useState<'mobile' | 'mobile_full'>('mobile');
  const [previewViewport, setPreviewViewport] = useState<BannerSlot>('desktop');
  const [uploadingFlags, setUploadingFlags] = useState({
    desktop: false,
    tablet: false,
    mobile: false,
    videoDesktop: false,
    videoMobile: false,
    poster: false,
  });
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY_BANNER_FORM);

  const activeDesktopSpec =
    DESKTOP_PRESETS.find((p) => p.value === form.bannerType)?.spec || BANNER_SPECS.promotional;
  const activeMobileSpec =
    MOBILE_PRESETS.find((p) => p.value === mobileSpecKey)?.spec || BANNER_SPECS.mobile;

  const anyUploading = Object.values(uploadingFlags).some(Boolean);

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

  const closeFormAndCleanup = async () => {
    await discardSessionUploads();
    setShowForm(false);
  };

  const openNew = () => {
    setEditingId(null);
    setEditingFirestoreId(null);
    initPersisted([]);
    setForm({ ...EMPTY_BANNER_FORM, displayOrder: banners.length + 1 });
    setBannerError(null);
    setShowForm(true);
  };

  const openEdit = (b: Banner & { firestoreId?: string }) => {
    setEditingId(b.id);
    setEditingFirestoreId(b.firestoreId || `banner-${b.id}`);
    setBannerError(null);
    initPersisted([
      b.imageUrl,
      b.tabletImageUrl,
      b.mobileImageUrl,
      b.mediaUrl,
      b.mobileMediaUrl,
      b.posterUrl,
    ]);
    setForm({
      title: b.title,
      subtitle: b.subtitle || '',
      imageUrl: b.imageUrl || DEFAULT_PROMO_IMG,
      tabletImageUrl: b.tabletImageUrl || '',
      mobileImageUrl: b.mobileImageUrl || '',
      mediaType: b.mediaType === 'video' ? 'video' : 'image',
      mediaUrl: b.mediaUrl || (b.mediaType === 'video' ? '' : b.imageUrl || ''),
      mobileMediaUrl: b.mobileMediaUrl || '',
      posterUrl: b.posterUrl || '',
      autoplay: b.autoplay ?? true,
      muted: b.muted ?? true,
      loop: b.loop ?? true,
      displayOrder: b.displayOrder ?? b.id,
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
      const normalizedImageUrl =
        form.mediaType === 'video'
          ? form.posterUrl || form.imageUrl || DEFAULT_PROMO_IMG
          : form.imageUrl || DEFAULT_PROMO_IMG;
      const normalizedMediaUrl =
        form.mediaType === 'video' ? form.mediaUrl.trim() : normalizedImageUrl;

      await saveBannerToFirestore({
        ...form,
        imageUrl: normalizedImageUrl,
        mediaUrl: normalizedMediaUrl,
        id: editingId || undefined,
        firestoreId: editingFirestoreId || undefined,
      });

      await commitSavedUrls([
        normalizedImageUrl,
        form.tabletImageUrl,
        form.mobileImageUrl,
        normalizedMediaUrl,
        form.mobileMediaUrl,
        form.posterUrl,
      ]);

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
      const urls = Array.from(
        new Set(
          [b.imageUrl, b.tabletImageUrl, b.mobileImageUrl, b.mediaUrl, b.mobileMediaUrl, b.posterUrl]
            .map((u) => (u || '').trim())
            .filter(Boolean)
        )
      );
      await Promise.allSettled(urls.map((u) => deleteFirebaseStorageMediaByUrl(u)));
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
              onClick={() => {
                void closeFormAndCleanup();
              }}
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

          {/* Media Format Switch: Image Banner vs Video Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-[#F4F7FF]/60 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="text-xs font-semibold text-[#172554] dark:text-slate-100">
              Banner Media Type
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, mediaType: 'image' }))}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                  form.mediaType === 'image'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Image Banner</span>
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, mediaType: 'video' }))}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                  form.mediaType === 'video'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                <span>Video Banner (MP4)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="lg:col-span-2">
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

          {form.mediaType === 'image' ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <AdminMediaField
                label={activeDesktopSpec.label}
                badge={activeDesktopSpec.dimensions}
                kind="image"
                folder="banners"
                optimizePreset="bannerDesktop"
                value={form.imageUrl}
                defaultResetValue={DEFAULT_PROMO_IMG}
                onChange={(nextUrl) =>
                  setForm((p) => ({ ...p, imageUrl: nextUrl, mediaUrl: nextUrl }))
                }
                onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, desktop: up }))}
                onUploaded={async (result, prevUrl) => {
                  trackSessionUpload(result.url);
                  if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                  notify(`${activeDesktopSpec.label} uploaded.`, 'success');
                }}
                onCleared={async (prevUrl) => {
                  await handleReplacedUrl(prevUrl);
                }}
                specTarget={{
                  width: activeDesktopSpec.width,
                  height: activeDesktopSpec.height,
                  label: activeDesktopSpec.label,
                }}
              />

              <AdminMediaField
                label={BANNER_SPECS.tablet.label}
                badge={BANNER_SPECS.tablet.dimensions}
                kind="image"
                folder="banners"
                optimizePreset="bannerTablet"
                value={form.tabletImageUrl}
                onChange={(nextUrl) => setForm((p) => ({ ...p, tabletImageUrl: nextUrl }))}
                onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, tablet: up }))}
                onUploaded={async (result, prevUrl) => {
                  trackSessionUpload(result.url);
                  if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                  notify('Tablet banner uploaded.', 'success');
                }}
                onCleared={async (prevUrl) => {
                  await handleReplacedUrl(prevUrl);
                }}
                specTarget={{
                  width: BANNER_SPECS.tablet.width,
                  height: BANNER_SPECS.tablet.height,
                  label: BANNER_SPECS.tablet.label,
                }}
                placeholder="Optional tablet image URL"
              />

              <div className="space-y-2">
                <div className="flex items-center justify-end">
                  <select
                    value={mobileSpecKey}
                    onChange={(e) =>
                      setMobileSpecKey(e.target.value as 'mobile' | 'mobile_full')
                    }
                    className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950 dark:text-emerald-300"
                  >
                    {MOBILE_PRESETS.map((m) => (
                      <option key={m.value} value={m.value}>
                        Mobile Spec: {m.spec.dimensions}
                      </option>
                    ))}
                  </select>
                </div>
                <AdminMediaField
                  label={activeMobileSpec.label}
                  badge={activeMobileSpec.dimensions}
                  kind="image"
                  folder="banners"
                  optimizePreset="bannerMobile"
                  value={form.mobileImageUrl}
                  onChange={(nextUrl) => setForm((p) => ({ ...p, mobileImageUrl: nextUrl }))}
                  onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, mobile: up }))}
                  onUploaded={async (result, prevUrl) => {
                    trackSessionUpload(result.url);
                    if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                    notify('Mobile banner uploaded.', 'success');
                  }}
                  onCleared={async (prevUrl) => {
                    await handleReplacedUrl(prevUrl);
                  }}
                  specTarget={{
                    width: activeMobileSpec.width,
                    height: activeMobileSpec.height,
                    label: activeMobileSpec.label,
                  }}
                  placeholder="Optional mobile image URL"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <AdminMediaField
                  label="Desktop Banner Video (MP4)"
                  badge={VIDEO_SPECS.homepage_video.dimensions}
                  kind="video"
                  folder="banners"
                  value={form.mediaUrl}
                  onChange={(nextUrl) => setForm((p) => ({ ...p, mediaUrl: nextUrl }))}
                  onUploadingChange={(up) =>
                    setUploadingFlags((p) => ({ ...p, videoDesktop: up }))
                  }
                  onUploaded={async (result, prevUrl) => {
                    trackSessionUpload(result.url);
                    if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                    notify('Banner video uploaded.', 'success');
                  }}
                  onCleared={async (prevUrl) => {
                    await handleReplacedUrl(prevUrl);
                  }}
                  specTarget={{
                    width: VIDEO_SPECS.homepage_video.width,
                    height: VIDEO_SPECS.homepage_video.height,
                    label: VIDEO_SPECS.homepage_video.label,
                  }}
                />

                <AdminMediaField
                  label="Mobile Banner Video (Optional MP4)"
                  badge={VIDEO_SPECS.mobile_video.dimensions}
                  kind="video"
                  folder="banners"
                  value={form.mobileMediaUrl}
                  onChange={(nextUrl) => setForm((p) => ({ ...p, mobileMediaUrl: nextUrl }))}
                  onUploadingChange={(up) =>
                    setUploadingFlags((p) => ({ ...p, videoMobile: up }))
                  }
                  onUploaded={async (result, prevUrl) => {
                    trackSessionUpload(result.url);
                    if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                    notify('Mobile banner video uploaded.', 'success');
                  }}
                  onCleared={async (prevUrl) => {
                    await handleReplacedUrl(prevUrl);
                  }}
                  specTarget={{
                    width: VIDEO_SPECS.mobile_video.width,
                    height: VIDEO_SPECS.mobile_video.height,
                    label: VIDEO_SPECS.mobile_video.label,
                  }}
                  placeholder="Optional portrait MP4"
                />

                <AdminMediaField
                  label="Fallback Video Poster Image"
                  badge={VIDEO_SPECS.poster.dimensions}
                  kind="image"
                  folder="banners"
                  optimizePreset="poster"
                  value={form.posterUrl}
                  onChange={(nextUrl) =>
                    setForm((p) => ({
                      ...p,
                      posterUrl: nextUrl,
                      imageUrl: nextUrl || p.imageUrl,
                    }))
                  }
                  onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, poster: up }))}
                  onUploaded={async (result, prevUrl) => {
                    trackSessionUpload(result.url);
                    if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                    notify('Banner poster image uploaded.', 'success');
                  }}
                  onCleared={async (prevUrl) => {
                    await handleReplacedUrl(prevUrl);
                  }}
                  specTarget={{
                    width: VIDEO_SPECS.poster.width,
                    height: VIDEO_SPECS.poster.height,
                    label: VIDEO_SPECS.poster.label,
                  }}
                  placeholder="Poster shown while buffering or if video fails"
                />
              </div>

              <div className="flex flex-wrap gap-5 text-xs font-medium text-[#172554] dark:text-slate-200">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.autoplay}
                    onChange={(e) => setForm({ ...form, autoplay: e.target.checked })}
                  />
                  <span>Autoplay</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.muted}
                    onChange={(e) => setForm({ ...form, muted: e.target.checked })}
                  />
                  <span>Muted</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.loop}
                    onChange={(e) => setForm({ ...form, loop: e.target.checked })}
                  />
                  <span>Loop</span>
                </label>
              </div>
            </div>
          )}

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
              {form.mediaType === 'video' ? (
                <div
                  className={`overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 ${
                    previewViewport === 'mobile'
                      ? 'aspect-[9/16] w-56'
                      : previewViewport === 'tablet'
                        ? 'aspect-[16/9] w-full max-w-lg'
                        : 'aspect-[16/9] w-full max-w-2xl'
                  }`}
                >
                  <MediaVideoPlayer
                    videoUrl={
                      previewViewport === 'mobile'
                        ? form.mobileMediaUrl || form.mediaUrl
                        : form.mediaUrl
                    }
                    posterUrl={form.posterUrl || form.imageUrl || DEFAULT_PROMO_IMG}
                    alt={form.title || 'Banner video preview'}
                    autoplay={form.autoplay}
                    loop={form.loop}
                    muted={form.muted}
                    showFullscreen={true}
                    className="h-full w-full"
                  />
                </div>
              ) : (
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
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                Display Order
              </label>
              <input
                type="number"
                value={form.displayOrder}
                onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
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

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                void closeFormAndCleanup();
              }}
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
              {b.mediaType === 'video' && b.mediaUrl ? (
                <MediaVideoPlayer
                  videoUrl={b.mediaUrl}
                  mobileVideoUrl={b.mobileMediaUrl}
                  posterUrl={b.posterUrl || b.imageUrl || DEFAULT_PROMO_IMG}
                  alt={b.title}
                  autoplay={false}
                  loop={b.loop ?? true}
                  muted={true}
                  lazy={true}
                  className="aspect-[16/7] w-full"
                />
              ) : (
                <img
                  src={resolveAssetUrl(b.imageUrl)}
                  alt={b.title}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="aspect-[16/7] w-full bg-slate-100 object-cover dark:bg-slate-800"
                />
              )}
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
                      {b.title}
                    </h3>
                    <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[#2563EB] dark:bg-blue-950 dark:text-blue-300">
                        {b.mediaType === 'video' ? 'Video MP4' : 'Desktop Image'}
                      </span>
                      {b.tabletImageUrl && (
                        <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[#7C3AED] dark:bg-violet-950 dark:text-violet-300">
                          Tablet
                        </span>
                      )}
                      {(b.mobileImageUrl || b.mobileMediaUrl) && (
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
  const {
    initPersisted,
    trackSessionUpload,
    handleReplacedUrl,
    commitSavedUrls,
    discardSessionUploads,
  } = useDeferredMediaCleanup();

  const [offers, setOffers] = useState<Array<MonthlyOffer & { firestoreId?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);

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
    bannerImageUrl: DEFAULT_PROMO_IMG,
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
    if (saving || uploadingBanner) return;
    setSaving(true);
    try {
      await saveOfferToFirestore(form);
      await commitSavedUrls([form.bannerImageUrl]);
      notify('Monthly offer scheduled.', 'success');
      setShowForm(false);
      await Promise.all([loadOffers(), refreshStorefront()]);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not schedule offer.', 'error');
    } finally {
      setSaving(false);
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
      if (o.bannerImageUrl) {
        await deleteFirebaseStorageMediaByUrl(o.bannerImageUrl);
      }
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
          onClick={() => {
            if (showForm) {
              void discardSessionUploads();
              setShowForm(false);
            } else {
              initPersisted([]);
              setShowForm(true);
            }
          }}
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
            <div className="lg:col-span-3">
              <AdminMediaField
                label="Promotional Offer Banner Image"
                badge={BANNER_SPECS.promotional.dimensions}
                kind="image"
                folder="promotions"
                optimizePreset="promotion"
                value={form.bannerImageUrl}
                defaultResetValue={DEFAULT_PROMO_IMG}
                onChange={(nextUrl) => setForm((p) => ({ ...p, bannerImageUrl: nextUrl }))}
                onUploadingChange={setUploadingBanner}
                onUploaded={async (result, prevUrl) => {
                  trackSessionUpload(result.url);
                  if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                  notify('Promotional banner image uploaded.', 'success');
                }}
                onCleared={async (prevUrl) => {
                  await handleReplacedUrl(prevUrl);
                }}
                specTarget={{
                  width: BANNER_SPECS.promotional.width,
                  height: BANNER_SPECS.promotional.height,
                  label: BANNER_SPECS.promotional.label,
                }}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                void discardSessionUploads();
                setShowForm(false);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingBanner}
              className="btn-gradient rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {uploadingBanner
                ? 'Upload in progress...'
                : saving
                  ? 'Scheduling...'
                  : 'Schedule Offer'}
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
              <div className="flex items-center gap-4">
                {o.bannerImageUrl && (
                  <img
                    src={resolveAssetUrl(o.bannerImageUrl)}
                    alt={o.title}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-12 w-20 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                  />
                )}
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
