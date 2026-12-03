import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Film,
  Image as ImageIcon,
  MessageCircle,
  Monitor,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { MediaVideoPlayer } from '../../components/MediaVideoPlayer.tsx';
import {
  VIDEO_SPECS,
  checkRecommendedDimensions,
  formatFileSize,
  inspectImageFile,
  inspectVideoFile,
  uploadMediaWithProgress,
  validateImageFileBeforeUpload,
  validateVideoFileBeforeUpload,
} from '../../lib/media-upload.ts';

type VideoUploadSlot = 'desktop' | 'mobile' | 'poster';

export function AdminVideoBannerTab() {
  const { settings, authFetch, refreshStorefront, notify, adminToken, customerToken, user } =
    useApp();
  const uploadToken = adminToken || (user?.role === 'admin' ? customerToken : null);

  const [form, setForm] = useState({
    showVideoBanner: settings.showVideoBanner,
    heroVideoUrl: settings.heroVideoUrl,
    heroVideoFileName: settings.heroVideoFileName || '',
    heroVideoSize: settings.heroVideoSize || 0,
    heroMobileVideoUrl: settings.heroMobileVideoUrl || '',
    heroMobileVideoFileName: settings.heroMobileVideoFileName || '',
    heroMobileVideoSize: settings.heroMobileVideoSize || 0,
    heroPosterUrl: settings.heroPosterUrl,
    heroVideoAutoplay: settings.heroVideoAutoplay,
    heroVideoLoop: settings.heroVideoLoop,
    heroVideoMuted: settings.heroVideoMuted,
  });

  const [uploadProgress, setUploadProgress] = useState<Record<VideoUploadSlot, number | null>>({
    desktop: null,
    mobile: null,
    poster: null,
  });
  const [slotWarnings, setSlotWarnings] = useState<Partial<Record<VideoUploadSlot, string>>>({});
  const [slotError, setSlotError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      showVideoBanner: settings.showVideoBanner,
      heroVideoUrl: settings.heroVideoUrl,
      heroVideoFileName: settings.heroVideoFileName || '',
      heroVideoSize: settings.heroVideoSize || 0,
      heroMobileVideoUrl: settings.heroMobileVideoUrl || '',
      heroMobileVideoFileName: settings.heroMobileVideoFileName || '',
      heroMobileVideoSize: settings.heroMobileVideoSize || 0,
      heroPosterUrl: settings.heroPosterUrl,
      heroVideoAutoplay: settings.heroVideoAutoplay,
      heroVideoLoop: settings.heroVideoLoop,
      heroVideoMuted: settings.heroVideoMuted,
    });
  }, [settings]);

  const anyUploading =
    uploadProgress.desktop !== null ||
    uploadProgress.mobile !== null ||
    uploadProgress.poster !== null;

  const cleanupUnsavedUpload = async (url: string) => {
    if (!url || !url.startsWith('/uploads/')) return;
    await authFetch(`/api/admin/upload?url=${encodeURIComponent(url)}`, { method: 'DELETE' }, true).catch(
      () => {}
    );
  };

  const handleVideoUpload = async (file: File, slot: 'desktop' | 'mobile') => {
    setSlotError(null);
    const validationError = validateVideoFileBeforeUpload(file);
    if (validationError) {
      setSlotError(validationError);
      notify(validationError, 'error');
      return;
    }

    const spec = slot === 'desktop' ? VIDEO_SPECS.homepage_video : VIDEO_SPECS.mobile_video;
    const inspected = await inspectVideoFile(file);
    const dimWarning = checkRecommendedDimensions(
      inspected.width,
      inspected.height,
      spec.width,
      spec.height,
      spec.label
    );
    setSlotWarnings((prev) => ({ ...prev, [slot]: dimWarning || undefined }));

    setUploadProgress((prev) => ({ ...prev, [slot]: 0 }));
    try {
      const result = await uploadMediaWithProgress({
        file,
        kind: 'video',
        token: uploadToken,
        onProgress: (pct) => setUploadProgress((prev) => ({ ...prev, [slot]: pct })),
      });

      const previousUrl = slot === 'desktop' ? form.heroVideoUrl : form.heroMobileVideoUrl;
      if (previousUrl && previousUrl !== result.url) {
        await cleanupUnsavedUpload(previousUrl);
      }

      if (slot === 'desktop') {
        setForm((prev) => ({
          ...prev,
          heroVideoUrl: result.url,
          heroVideoFileName: result.originalName || result.filename,
          heroVideoSize: result.size,
        }));
      } else {
        setForm((prev) => ({
          ...prev,
          heroMobileVideoUrl: result.url,
          heroMobileVideoFileName: result.originalName || result.filename,
          heroMobileVideoSize: result.size,
        }));
      }
      notify(
        `${spec.label} uploaded (${formatFileSize(result.size)}). Click Publish to save live.`,
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Video upload failed.';
      setSlotError(msg);
      notify(msg, 'error');
    } finally {
      setUploadProgress((prev) => ({ ...prev, [slot]: null }));
    }
  };

  const handlePosterUpload = async (file: File) => {
    setSlotError(null);
    const validationError = validateImageFileBeforeUpload(file, false);
    if (validationError) {
      setSlotError(validationError);
      notify(validationError, 'error');
      return;
    }

    const inspected = await inspectImageFile(file);
    const dimWarning = checkRecommendedDimensions(
      inspected.width,
      inspected.height,
      VIDEO_SPECS.poster.width,
      VIDEO_SPECS.poster.height,
      VIDEO_SPECS.poster.label
    );
    setSlotWarnings((prev) => ({ ...prev, poster: dimWarning || undefined }));

    setUploadProgress((prev) => ({ ...prev, poster: 0 }));
    try {
      const result = await uploadMediaWithProgress({
        file,
        kind: 'image',
        token: uploadToken,
        onProgress: (pct) => setUploadProgress((prev) => ({ ...prev, poster: pct })),
      });
      if (form.heroPosterUrl && form.heroPosterUrl !== result.url) {
        await cleanupUnsavedUpload(form.heroPosterUrl);
      }
      setForm((prev) => ({ ...prev, heroPosterUrl: result.url }));
      notify('Video thumbnail / poster uploaded. Click Publish to save live.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Poster upload failed.';
      setSlotError(msg);
      notify(msg, 'error');
    } finally {
      setUploadProgress((prev) => ({ ...prev, poster: null }));
    }
  };

  const handleDeleteSlot = async (slot: VideoUploadSlot) => {
    if (slot === 'desktop') {
      await cleanupUnsavedUpload(form.heroVideoUrl);
      setForm((prev) => ({ ...prev, heroVideoUrl: '', heroVideoFileName: '', heroVideoSize: 0 }));
      setSlotWarnings((prev) => ({ ...prev, desktop: undefined }));
      notify('Desktop video cleared. Publish to remove from homepage.', 'info');
    } else if (slot === 'mobile') {
      await cleanupUnsavedUpload(form.heroMobileVideoUrl);
      setForm((prev) => ({
        ...prev,
        heroMobileVideoUrl: '',
        heroMobileVideoFileName: '',
        heroMobileVideoSize: 0,
      }));
      setSlotWarnings((prev) => ({ ...prev, mobile: undefined }));
      notify('Mobile video cleared. Publish to save changes.', 'info');
    } else {
      await cleanupUnsavedUpload(form.heroPosterUrl);
      setForm((prev) => ({
        ...prev,
        heroPosterUrl: '/src/assets/images/hero_automation_banner_1796212537207.jpg',
      }));
      setSlotWarnings((prev) => ({ ...prev, poster: undefined }));
      notify('Poster reset to default fallback image.', 'info');
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || anyUploading) return;
    setSaving(true);
    setSlotError(null);
    try {
      const res = await authFetch(
        '/api/admin/settings',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        },
        true
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not publish video banner.');
      await refreshStorefront();
      notify('Homepage video banner published and live.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed.';
      setSlotError(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
            Video Banner Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload MP4 homepage videos, configure responsive mobile & poster imagery, verify
            playback, and publish changes safely.
          </p>
        </div>
      </div>

      {/* Exact Recommended Video Resolution Spec Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          {
            title: VIDEO_SPECS.homepage_video.label,
            dim: VIDEO_SPECS.homepage_video.dimensions,
            note: 'MP4 · 16:9 widescreen · Autoplay muted loop',
          },
          {
            title: VIDEO_SPECS.mobile_video.label,
            dim: VIDEO_SPECS.mobile_video.dimensions,
            note: 'MP4 · Optional portrait mobile override',
          },
          {
            title: VIDEO_SPECS.poster.label,
            dim: VIDEO_SPECS.poster.dimensions,
            note: 'WebP / AVIF / JPEG / PNG · Fallback poster',
          },
        ].map((item) => (
          <div
            key={item.title}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="text-xs font-semibold text-[#172554] dark:text-slate-100">
              {item.title}
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-[#2563EB] dark:text-blue-400">
              {item.dim}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{item.note}</div>
          </div>
        ))}
      </div>

      {slotError && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{slotError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handlePublish}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-6"
        >
          {/* Desktop Homepage Banner Video */}
          <div className="space-y-2 rounded-lg border border-slate-100 bg-[#F4F7FF]/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#172554] dark:text-slate-100">
                <Film className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400" />
                <span>{VIDEO_SPECS.homepage_video.label} (MP4 Only)</span>
              </label>
              <span className="rounded bg-blue-100/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E40AF] dark:bg-blue-950 dark:text-blue-300">
                {VIDEO_SPECS.homepage_video.dimensions}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={form.heroVideoUrl}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    heroVideoUrl: e.target.value,
                    heroVideoFileName: e.target.value ? p.heroVideoFileName : '',
                    heroVideoSize: e.target.value ? p.heroVideoSize : 0,
                  }))
                }
                placeholder="/uploads/... or https://.../video.mp4"
                className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500">
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {uploadProgress.desktop !== null
                    ? `${uploadProgress.desktop}%`
                    : form.heroVideoUrl
                      ? 'Replace MP4'
                      : 'Upload MP4'}
                </span>
                <input
                  type="file"
                  accept="video/mp4,.mp4"
                  disabled={uploadProgress.desktop !== null}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleVideoUpload(f, 'desktop');
                  }}
                />
              </label>
              {form.heroVideoUrl && (
                <button
                  type="button"
                  onClick={() => handleDeleteSlot('desktop')}
                  title="Remove homepage video"
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            {uploadProgress.desktop !== null && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-[#2563EB] dark:text-blue-400">
                  <span>Uploading MP4 video...</span>
                  <span className="font-mono">{uploadProgress.desktop}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-[#2563EB] transition-all duration-150"
                    style={{ width: `${uploadProgress.desktop}%` }}
                  />
                </div>
              </div>
            )}

            {(form.heroVideoFileName || form.heroVideoSize > 0) && (
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                File:{' '}
                <span className="font-semibold text-[#172554] dark:text-slate-200">
                  {form.heroVideoFileName || 'Uploaded MP4'}
                </span>{' '}
                {form.heroVideoSize > 0 && `(${formatFileSize(form.heroVideoSize)})`}
              </div>
            )}

            {slotWarnings.desktop && (
              <div className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{slotWarnings.desktop}</span>
              </div>
            )}
          </div>

          {/* Mobile Homepage Video (Optional) */}
          <div className="space-y-2 rounded-lg border border-slate-100 bg-[#F4F7FF]/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#172554] dark:text-slate-100">
                <Smartphone className="h-3.5 w-3.5 text-[#7C3AED] dark:text-violet-400" />
                <span>{VIDEO_SPECS.mobile_video.label} (Optional MP4)</span>
              </label>
              <span className="rounded bg-violet-100/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#5B21B6] dark:bg-violet-950 dark:text-violet-300">
                {VIDEO_SPECS.mobile_video.dimensions}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={form.heroMobileVideoUrl}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    heroMobileVideoUrl: e.target.value,
                    heroMobileVideoFileName: e.target.value ? p.heroMobileVideoFileName : '',
                    heroMobileVideoSize: e.target.value ? p.heroMobileVideoSize : 0,
                  }))
                }
                placeholder="Optional portrait MP4 for mobile screens"
                className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500">
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {uploadProgress.mobile !== null
                    ? `${uploadProgress.mobile}%`
                    : form.heroMobileVideoUrl
                      ? 'Replace'
                      : 'Upload MP4'}
                </span>
                <input
                  type="file"
                  accept="video/mp4,.mp4"
                  disabled={uploadProgress.mobile !== null}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleVideoUpload(f, 'mobile');
                  }}
                />
              </label>
              {form.heroMobileVideoUrl && (
                <button
                  type="button"
                  onClick={() => handleDeleteSlot('mobile')}
                  title="Remove mobile video"
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {uploadProgress.mobile !== null && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-[#7C3AED] dark:text-violet-400">
                  <span>Uploading mobile MP4...</span>
                  <span className="font-mono">{uploadProgress.mobile}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-[#7C3AED] transition-all duration-150"
                    style={{ width: `${uploadProgress.mobile}%` }}
                  />
                </div>
              </div>
            )}

            {(form.heroMobileVideoFileName || form.heroMobileVideoSize > 0) && (
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                Mobile File:{' '}
                <span className="font-semibold text-[#172554] dark:text-slate-200">
                  {form.heroMobileVideoFileName || 'Uploaded Mobile MP4'}
                </span>{' '}
                {form.heroMobileVideoSize > 0 && `(${formatFileSize(form.heroMobileVideoSize)})`}
              </div>
            )}

            {slotWarnings.mobile && (
              <div className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{slotWarnings.mobile}</span>
              </div>
            )}
          </div>

          {/* Video Thumbnail / Poster Image */}
          <div className="space-y-2 rounded-lg border border-slate-100 bg-[#F4F7FF]/60 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#172554] dark:text-slate-100">
                <ImageIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{VIDEO_SPECS.poster.label} (Fallback Image)</span>
              </label>
              <span className="rounded bg-emerald-100/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                {VIDEO_SPECS.poster.dimensions}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={form.heroPosterUrl}
                onChange={(e) => setForm((p) => ({ ...p, heroPosterUrl: e.target.value }))}
                className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500">
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {uploadProgress.poster !== null ? `${uploadProgress.poster}%` : 'Upload Poster'}
                </span>
                <input
                  type="file"
                  accept="image/webp,image/avif,image/jpeg,image/png,.webp,.avif,.jpg,.jpeg,.png"
                  disabled={uploadProgress.poster !== null}
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handlePosterUpload(f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => handleDeleteSlot('poster')}
                title="Reset poster image"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:border-red-300 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {uploadProgress.poster !== null && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <span>Uploading poster image...</span>
                  <span className="font-mono">{uploadProgress.poster}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-150"
                    style={{ width: `${uploadProgress.poster}%` }}
                  />
                </div>
              </div>
            )}

            {slotWarnings.poster && (
              <div className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{slotWarnings.poster}</span>
              </div>
            )}
          </div>

          <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.showVideoBanner}
                onChange={(e) => setForm({ ...form, showVideoBanner: e.target.checked })}
              />
              <span>Display Video Banner in Homepage Hero</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.heroVideoAutoplay}
                onChange={(e) => setForm({ ...form, heroVideoAutoplay: e.target.checked })}
              />
              <span>Enable Autoplay (muted when browser permits)</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.heroVideoMuted}
                onChange={(e) => setForm({ ...form, heroVideoMuted: e.target.checked })}
              />
              <span>Enable Muted Playback</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.heroVideoLoop}
                onChange={(e) => setForm({ ...form, heroVideoLoop: e.target.checked })}
              />
              <span>Enable Video Looping</span>
            </label>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving || anyUploading}
              className="btn-gradient inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>
                {anyUploading
                  ? 'Waiting for upload...'
                  : saving
                    ? 'Publishing...'
                    : 'Publish Video Banner'}
              </span>
            </button>
          </div>
        </form>

        {/* Live Preview Panel */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#172554] dark:text-slate-100">
                Live Preview Before Publishing
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Verify desktop 16:9 or mobile framing, fallback poster, play/pause, mute, and
                fullscreen controls.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-[#F4F7FF] p-1 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPreviewMode('desktop')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  previewMode === 'desktop'
                    ? 'bg-white text-[#2563EB] shadow-sm dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Monitor className="h-3 w-3" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('mobile')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                  previewMode === 'mobile'
                    ? 'bg-white text-[#2563EB] shadow-sm dark:bg-slate-900 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Smartphone className="h-3 w-3" />
                <span>Mobile</span>
              </button>
            </div>
          </div>

          <div className="mt-4 flex justify-center">
            <div
              className={`overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 ${
                previewMode === 'mobile' ? 'w-[280px]' : 'w-full'
              }`}
            >
              <MediaVideoPlayer
                videoUrl={
                  previewMode === 'mobile'
                    ? form.heroMobileVideoUrl || form.heroVideoUrl
                    : form.heroVideoUrl
                }
                posterUrl={
                  form.heroPosterUrl ||
                  '/src/assets/images/hero_automation_banner_1796212537207.jpg'
                }
                alt="Video Banner Live Preview"
                autoplay={form.heroVideoAutoplay}
                loop={form.heroVideoLoop}
                muted={form.heroVideoMuted}
                showFullscreen={true}
                className={
                  previewMode === 'mobile' && form.heroMobileVideoUrl
                    ? 'aspect-[9/16] w-full'
                    : 'aspect-[16/9] w-full'
                }
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminWhatsAppTab() {
  const { settings, authFetch, refreshStorefront, notify } = useApp();
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsappNumber);
  const [contactPhone, setContactPhone] = useState(settings.contactPhone);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setWhatsappNumber(settings.whatsappNumber);
    setContactPhone(settings.contactPhone);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await authFetch(
        '/api/admin/settings',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ whatsappNumber, contactPhone }),
        },
        true
      );
      if (!res.ok) throw new Error('Could not update WhatsApp settings.');
      await refreshStorefront();
      notify('WhatsApp settings updated across all products and order pages.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const normalizedDigits = whatsappNumber.replace(/\D/g, '') || '918908390970';
  const waHref = `https://wa.me/${
    normalizedDigits.length === 10 ? `91${normalizedDigits}` : normalizedDigits
  }?text=${encodeURIComponent(
    'NEW ORDER - AUTONEX AI\nOrder ID: ANX-TEST-0001\nProduct: AI Lead Qualification Pipeline\nPlease confirm this test inquiry.'
  )}`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
          WhatsApp Settings
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure the owner WhatsApp routing number used across product cards, product detail
          pages, order confirmations, and customer support buttons.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-6"
        >
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Owner WhatsApp Number (Country code + number, e.g. 918908390970)
            </label>
            <input
              type="text"
              required
              value={whatsappNumber}
              onChange={(e) => setWhatsappNumber(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Public Display Phone Number
            </label>
            <input
              type="text"
              required
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="btn-gradient inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save WhatsApp Settings'}</span>
          </button>
        </form>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
          <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
            Live Routing Preview
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Target URL:{' '}
            <span className="font-mono text-[#2563EB] dark:text-blue-400">
              https://wa.me/
              {normalizedDigits.length === 10 ? `91${normalizedDigits}` : normalizedDigits}
            </span>
          </p>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Test WhatsApp Link</span>
          </a>
        </div>
      </div>
    </div>
  );
}

export function AdminProfileTab() {
  const { authFetch, notify } = useApp();
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [envPasscodeManaged, setEnvPasscodeManaged] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    authFetch('/api/admin/profile', {}, true)
      .then((res) => res.json())
      .then((data) => {
        if (data.adminName) setAdminName(data.adminName);
        if (data.adminEmail) setAdminEmail(data.adminEmail);
        setEnvPasscodeManaged(Boolean(data.envPasscodeManaged));
      })
      .finally(() => setLoading(false));
  }, [authFetch]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await authFetch(
        '/api/admin/profile',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            adminName,
            adminEmail,
            currentPassword,
            newPassword,
          }),
        },
        true
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update profile.');
      setCurrentPassword('');
      setNewPassword('');
      notify('Admin profile updated.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-sm text-slate-500 dark:text-slate-400">
        Loading admin profile...
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
          Admin Profile
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Update the administrator identity and login credentials for this console.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
            Administrator Display Name
          </label>
          <input
            type="text"
            required
            value={adminName}
            onChange={(e) => setAdminName(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
            Authorized Admin Email
          </label>
          <input
            type="email"
            required
            value={adminEmail}
            onChange={(e) => setAdminEmail(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        {!envPasscodeManaged ? (
          <div className="space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="text-xs font-semibold text-[#172554] dark:text-slate-200">
              Change Admin Password (Optional)
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                Current Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Required only when changing password"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-400">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Leave blank to keep existing password"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-lg bg-[#F4F7FF] p-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-blue-400" />
            <span>
              Admin password is currently managed via the `ADMIN_PASSCODE` environment secret.
            </span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="btn-gradient inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          <span>{saving ? 'Saving...' : 'Save Admin Profile'}</span>
        </button>
      </form>
    </div>
  );
}
