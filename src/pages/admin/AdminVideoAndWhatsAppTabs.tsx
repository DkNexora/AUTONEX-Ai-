import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  MessageCircle,
  Monitor,
  Save,
  Smartphone,
} from 'lucide-react';
import { updateProfile } from 'firebase/auth';
import { useApp } from '../../context/AppContext.tsx';
import { MediaVideoPlayer } from '../../components/MediaVideoPlayer.tsx';
import { AdminMediaField, useDeferredMediaCleanup } from '../../components/admin/AdminMediaField.tsx';
import { auth } from '../../lib/firebase.ts';
import {
  fetchAdminProfileFromFirestore,
  saveWebsiteSettingsToFirestore,
  updateAdminProfileInFirestore,
} from '../../lib/firebase-store.ts';
import { VIDEO_SPECS, formatFileSize } from '../../lib/media-upload.ts';

const DEFAULT_HERO_POSTER = '/src/assets/images/hero_automation_banner_1796212537207.jpg';

export function AdminVideoBannerTab() {
  const { settings, refreshStorefront, notify } = useApp();
  const { initPersisted, trackSessionUpload, handleReplacedUrl, commitSavedUrls } =
    useDeferredMediaCleanup();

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

  const [uploadingFlags, setUploadingFlags] = useState({
    desktop: false,
    mobile: false,
    poster: false,
  });
  const [slotError, setSlotError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    initPersisted([settings.heroVideoUrl, settings.heroMobileVideoUrl, settings.heroPosterUrl]);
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
  }, [settings, initPersisted]);

  const anyUploading = uploadingFlags.desktop || uploadingFlags.mobile || uploadingFlags.poster;

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || anyUploading) return;
    setSaving(true);
    setSlotError(null);
    try {
      await saveWebsiteSettingsToFirestore(form);
      await commitSavedUrls([form.heroVideoUrl, form.heroMobileVideoUrl, form.heroPosterUrl]);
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
          <AdminMediaField
            label={`${VIDEO_SPECS.homepage_video.label} (MP4 Only)`}
            badge={VIDEO_SPECS.homepage_video.dimensions}
            kind="video"
            folder="site"
            value={form.heroVideoUrl}
            onChange={(nextUrl) =>
              setForm((p) => ({
                ...p,
                heroVideoUrl: nextUrl,
                heroVideoFileName: nextUrl ? p.heroVideoFileName : '',
                heroVideoSize: nextUrl ? p.heroVideoSize : 0,
              }))
            }
            onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, desktop: up }))}
            onUploaded={async (result, prevUrl) => {
              trackSessionUpload(result.url);
              if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
              setForm((prev) => ({
                ...prev,
                heroVideoUrl: result.url,
                heroVideoFileName: result.originalName || result.filename,
                heroVideoSize: result.size,
              }));
              notify(
                `${VIDEO_SPECS.homepage_video.label} uploaded (${formatFileSize(result.size)}). Click Publish to save live.`,
                'success'
              );
            }}
            onCleared={async (prevUrl) => {
              await handleReplacedUrl(prevUrl);
              setForm((prev) => ({
                ...prev,
                heroVideoUrl: '',
                heroVideoFileName: '',
                heroVideoSize: 0,
              }));
            }}
            specTarget={{
              width: VIDEO_SPECS.homepage_video.width,
              height: VIDEO_SPECS.homepage_video.height,
              label: VIDEO_SPECS.homepage_video.label,
            }}
          />

          <AdminMediaField
            label={`${VIDEO_SPECS.mobile_video.label} (Optional MP4)`}
            badge={VIDEO_SPECS.mobile_video.dimensions}
            kind="video"
            folder="site"
            value={form.heroMobileVideoUrl}
            onChange={(nextUrl) =>
              setForm((p) => ({
                ...p,
                heroMobileVideoUrl: nextUrl,
                heroMobileVideoFileName: nextUrl ? p.heroMobileVideoFileName : '',
                heroMobileVideoSize: nextUrl ? p.heroMobileVideoSize : 0,
              }))
            }
            onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, mobile: up }))}
            onUploaded={async (result, prevUrl) => {
              trackSessionUpload(result.url);
              if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
              setForm((prev) => ({
                ...prev,
                heroMobileVideoUrl: result.url,
                heroMobileVideoFileName: result.originalName || result.filename,
                heroMobileVideoSize: result.size,
              }));
              notify('Mobile banner video uploaded. Click Publish to save live.', 'success');
            }}
            onCleared={async (prevUrl) => {
              await handleReplacedUrl(prevUrl);
              setForm((prev) => ({
                ...prev,
                heroMobileVideoUrl: '',
                heroMobileVideoFileName: '',
                heroMobileVideoSize: 0,
              }));
            }}
            specTarget={{
              width: VIDEO_SPECS.mobile_video.width,
              height: VIDEO_SPECS.mobile_video.height,
              label: VIDEO_SPECS.mobile_video.label,
            }}
            placeholder="Optional portrait MP4 for mobile screens"
          />

          <AdminMediaField
            label={`${VIDEO_SPECS.poster.label} (Fallback Image)`}
            badge={VIDEO_SPECS.poster.dimensions}
            kind="image"
            folder="site"
            optimizePreset="poster"
            value={form.heroPosterUrl}
            defaultResetValue={DEFAULT_HERO_POSTER}
            onChange={(nextUrl) => setForm((p) => ({ ...p, heroPosterUrl: nextUrl }))}
            onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, poster: up }))}
            onUploaded={async (result, prevUrl) => {
              trackSessionUpload(result.url);
              if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
              notify('Video thumbnail / poster uploaded. Click Publish to save live.', 'success');
            }}
            onCleared={async (prevUrl) => {
              await handleReplacedUrl(prevUrl);
            }}
            specTarget={{
              width: VIDEO_SPECS.poster.width,
              height: VIDEO_SPECS.poster.height,
              label: VIDEO_SPECS.poster.label,
            }}
          />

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
  const { settings, refreshStorefront, notify } = useApp();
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
      await saveWebsiteSettingsToFirestore({ whatsappNumber, contactPhone });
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
  const { user, changeAdminPassword, refreshUserProfile, notify } = useApp();
  const [adminName, setAdminName] = useState(user?.fullName || '');
  const [adminEmail, setAdminEmail] = useState(user?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const uid = user?.uid || auth?.currentUser?.uid || '';
    if (!uid) {
      setLoading(false);
      return;
    }
    fetchAdminProfileFromFirestore(uid)
      .then((data) => {
        if (!active) return;
        setAdminName(data.fullName);
        setAdminEmail(data.email);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const uid = user?.uid || auth?.currentUser?.uid || '';
    if (!uid) {
      notify('No authenticated administrator session found.', 'error');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateAdminProfileInFirestore(uid, adminName);
      if (auth?.currentUser && adminName.trim()) {
        await updateProfile(auth.currentUser, { displayName: adminName.trim() }).catch(() => {});
      }
      if (newPassword.trim()) {
        await changeAdminPassword(currentPassword, newPassword.trim());
      }
      setAdminName(updated.fullName);
      setCurrentPassword('');
      setNewPassword('');
      await refreshUserProfile();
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
          Update the administrator display name and optional password for email sign-in.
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
            disabled
            value={adminEmail}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          />
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Verified Google administrator email governing Firestore security rules.
          </p>
        </div>

        <div className="space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="text-xs font-semibold text-[#172554] dark:text-slate-200">
            Change Email/Password Login Password (Optional)
          </div>
          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-400">
              Current Password
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Required when updating an existing password"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 dark:text-slate-400">
              New Password (min 6 chars)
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
