import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { AdminMediaField, useDeferredMediaCleanup } from '../../components/admin/AdminMediaField.tsx';
import { formatInr, formatUsd, getOrderDualPrices } from '../../lib/currency.ts';
import {
  fetchAdminCustomersWithOrdersFromFirestore,
  refreshLiveUsdToInrRateInFirestore,
  saveWebsiteSettingsToFirestore,
  toggleCustomerBlockInFirestore,
} from '../../lib/firebase-store.ts';
import { VIDEO_SPECS } from '../../lib/media-upload.ts';
import type { AdminCustomerRecord, WebsiteSettings } from '../../types.ts';

export function AdminCustomersTab() {
  const { notify, settings } = useApp();
  const [customers, setCustomers] = useState<AdminCustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<AdminCustomerRecord | null>(null);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminCustomersWithOrdersFromFirestore();
      setCustomers(data);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Unable to load customers.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        (c.fullName || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.mobileNumber || '').toLowerCase().includes(q) ||
        (c.whatsappNumber || '').toLowerCase().includes(q)
    );
  }, [customers, search]);

  const toggleBlock = async (c: AdminCustomerRecord) => {
    try {
      await toggleCustomerBlockInFirestore(c.uid, !c.isBlocked);
      notify(`Account ${!c.isBlocked ? 'blocked' : 'unblocked'}.`, 'info');
      await loadCustomers();
      if (selected?.uid === c.uid) {
        setSelected({ ...selected, isBlocked: !c.isBlocked });
      }
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Could not update customer status.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
          Customer Management
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          View registered customers, inspect saved addresses & order histories, and manage access.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customers by name, email, or mobile..."
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading customers...
            </div>
          ) : filteredCustomers.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching customers found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-[#F4F7FF] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Customer</th>
                    <th className="px-4 py-3 font-semibold">Mobile</th>
                    <th className="px-4 py-3 font-semibold text-right">Orders</th>
                    <th className="px-4 py-3 font-semibold">Account</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCustomers.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelected(c)}
                      className={`cursor-pointer hover:bg-blue-50/40 dark:hover:bg-slate-800/50 ${
                        selected?.id === c.id ? 'bg-blue-50/60 dark:bg-slate-800/70' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#172554] dark:text-slate-100">
                          {c.fullName || 'Unnamed Customer'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {c.email}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                        {c.mobileNumber || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[#172554] dark:text-slate-100">
                        {c.orders.length}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            c.isBlocked
                              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {c.isBlocked ? 'Blocked' : 'Active'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          {selected ? (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <h3 className="font-display text-base font-bold text-[#172554] dark:text-slate-100">
                    {selected.fullName || selected.email}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{selected.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleBlock(selected)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    selected.isBlocked
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-300'
                  }`}
                >
                  {selected.isBlocked ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Unblock Account</span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>Block Account</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">Mobile:</span>{' '}
                  {selected.mobileNumber || 'Not provided'}
                </div>
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">WhatsApp:</span>{' '}
                  {selected.whatsappNumber || 'Not provided'}
                </div>
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">Address:</span>{' '}
                  {selected.fullAddress
                    ? `${selected.fullAddress}, ${selected.city}, ${selected.state} - ${selected.pinCode}`
                    : 'Not saved'}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <h4 className="text-xs font-semibold text-[#172554] dark:text-slate-100">
                  Order History ({selected.orders.length})
                </h4>
                {selected.orders.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    No orders placed by this customer.
                  </p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {selected.orders.map((o) => (
                      <div
                        key={o.id}
                        className="flex items-center justify-between rounded-lg border border-slate-100 bg-[#F4F7FF] px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div>
                          <div className="font-mono font-semibold text-[#2563EB] dark:text-blue-400">
                            {o.orderNumber}
                          </div>
                          <div className="text-slate-700 dark:text-slate-300">{o.productTitle}</div>
                        </div>
                        <div className="text-right">
                          {(() => {
                            const dual = getOrderDualPrices(o, settings.usdToInrRate);
                            return (
                              <div className="font-mono font-semibold dark:text-slate-100">
                                {formatUsd(dual.usd)} / {formatInr(dual.inr)}
                              </div>
                            );
                          })()}
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {o.status}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              Select a customer to view their profile, order history, and account controls.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const DEFAULT_SETTINGS_POSTER = '/src/assets/images/hero_automation_banner_1796212537207.jpg';

export function AdminSettingsTab() {
  const { settings, refreshStorefront, notify } = useApp();
  const { initPersisted, trackSessionUpload, handleReplacedUrl, commitSavedUrls } =
    useDeferredMediaCleanup();

  const [form, setForm] = useState<WebsiteSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [refreshingRate, setRefreshingRate] = useState(false);
  const [uploadingFlags, setUploadingFlags] = useState({
    logo: false,
    video: false,
    mobile_video: false,
    poster: false,
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRefreshLiveRate = async () => {
    if (refreshingRate) return;
    setRefreshingRate(true);
    setErrorMsg(null);
    try {
      const updated = await refreshLiveUsdToInrRateInFirestore();
      setForm(updated);
      await refreshStorefront();
      notify(
        `Live exchange rate updated: 1 USD = ₹${Number(updated.usdToInrRate).toFixed(2)}`,
        'success'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to refresh live rate.';
      setErrorMsg(msg);
      notify(msg, 'error');
    } finally {
      setRefreshingRate(false);
    }
  };

  useEffect(() => {
    initPersisted([
      settings.logoUrl,
      settings.heroVideoUrl,
      settings.heroMobileVideoUrl,
      settings.heroPosterUrl,
    ]);
    setForm(settings);
  }, [settings, initPersisted]);

  const anyUploading = Object.values(uploadingFlags).some(Boolean);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || anyUploading) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await saveWebsiteSettingsToFirestore(form);
      await commitSavedUrls([
        form.logoUrl,
        form.heroVideoUrl,
        form.heroMobileVideoUrl,
        form.heroPosterUrl,
      ]);
      await refreshStorefront();
      notify('Website settings and video banner updated.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed.';
      setErrorMsg(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#172554] dark:text-slate-100">
            Website Settings & Video Banner Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Customize brand identity, theme colors, WhatsApp number, hero MP4 video banner, and
            homepage sections.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving || anyUploading}
          className="btn-gradient inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          <span>{anyUploading ? 'Uploading...' : saving ? 'Saving...' : 'Save Settings'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Brand & Theme */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
          Brand Identity & Theme Colors
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Website Name
            </label>
            <input
              type="text"
              value={form.siteName}
              onChange={(e) => setForm({ ...form, siteName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <AdminMediaField
              label="Logo URL or Upload (WebP / AVIF / JPEG / PNG / SVG)"
              kind="image"
              folder="site"
              optimizePreset="logo"
              allowSvg={true}
              value={form.logoUrl}
              onChange={(nextUrl) => setForm((p) => ({ ...p, logoUrl: nextUrl }))}
              onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, logo: up }))}
              onUploaded={async (result, prevUrl) => {
                trackSessionUpload(result.url);
                if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                notify('Logo uploaded. Click Save Settings to apply.', 'success');
              }}
              onCleared={async (prevUrl) => {
                await handleReplacedUrl(prevUrl);
              }}
              placeholder="Optional custom logo URL"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Primary Color
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                value={form.primaryColor}
                onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                className="h-9 w-12 rounded border border-slate-300 dark:border-slate-700"
              />
              <input
                type="text"
                value={form.primaryColor}
                onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Secondary Color
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                value={form.secondaryColor}
                onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })}
                className="h-9 w-12 rounded border border-slate-300 dark:border-slate-700"
              />
              <input
                type="text"
                value={form.secondaryColor}
                onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Accent Color
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                value={form.accentColor}
                onChange={(e) => setForm({ ...form, accentColor: e.target.value })}
                className="h-9 w-12 rounded border border-slate-300 dark:border-slate-700"
              />
              <input
                type="text"
                value={form.accentColor}
                onChange={(e) => setForm({ ...form, accentColor: e.target.value })}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Hero & Video Banner Management */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
          Hero & Video Banner Management
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Hero Headline
            </label>
            <input
              type="text"
              value={form.heroHeadline}
              onChange={(e) => setForm({ ...form, heroHeadline: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Hero Subtitle
            </label>
            <input
              type="text"
              value={form.heroSubtitle}
              onChange={(e) => setForm({ ...form, heroSubtitle: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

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
            onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, video: up }))}
            onUploaded={async (result, prevUrl) => {
              trackSessionUpload(result.url);
              if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
              setForm((p) => ({
                ...p,
                heroVideoUrl: result.url,
                heroVideoFileName: result.originalName || result.filename,
                heroVideoSize: result.size,
              }));
              notify('Homepage video uploaded. Click Save Settings to apply.', 'success');
            }}
            onCleared={async (prevUrl) => {
              await handleReplacedUrl(prevUrl);
              setForm((p) => ({
                ...p,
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
            value={form.heroMobileVideoUrl || ''}
            onChange={(nextUrl) =>
              setForm((p) => ({
                ...p,
                heroMobileVideoUrl: nextUrl,
                heroMobileVideoFileName: nextUrl ? p.heroMobileVideoFileName : '',
                heroMobileVideoSize: nextUrl ? p.heroMobileVideoSize : 0,
              }))
            }
            onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, mobile_video: up }))}
            onUploaded={async (result, prevUrl) => {
              trackSessionUpload(result.url);
              if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
              setForm((p) => ({
                ...p,
                heroMobileVideoUrl: result.url,
                heroMobileVideoFileName: result.originalName || result.filename,
                heroMobileVideoSize: result.size,
              }));
              notify('Mobile hero video uploaded. Click Save Settings to apply.', 'success');
            }}
            onCleared={async (prevUrl) => {
              await handleReplacedUrl(prevUrl);
              setForm((p) => ({
                ...p,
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
            placeholder="Optional portrait MP4 for mobile"
          />

          <div className="sm:col-span-2">
            <AdminMediaField
              label={`${VIDEO_SPECS.poster.label} (WebP / AVIF / JPEG / PNG)`}
              badge={VIDEO_SPECS.poster.dimensions}
              kind="image"
              folder="site"
              optimizePreset="poster"
              value={form.heroPosterUrl}
              defaultResetValue={DEFAULT_SETTINGS_POSTER}
              onChange={(nextUrl) => setForm((p) => ({ ...p, heroPosterUrl: nextUrl }))}
              onUploadingChange={(up) => setUploadingFlags((p) => ({ ...p, poster: up }))}
              onUploaded={async (result, prevUrl) => {
                trackSessionUpload(result.url);
                if (prevUrl && prevUrl !== result.url) await handleReplacedUrl(prevUrl);
                notify('Poster image uploaded. Click Save Settings to apply.', 'success');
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
          </div>

          <div className="sm:col-span-2 flex flex-wrap gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.heroVideoAutoplay}
                onChange={(e) => setForm({ ...form, heroVideoAutoplay: e.target.checked })}
              />
              <span>Autoplay when permitted</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.heroVideoMuted}
                onChange={(e) => setForm({ ...form, heroVideoMuted: e.target.checked })}
              />
              <span>Muted Autoplay</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.heroVideoLoop}
                onChange={(e) => setForm({ ...form, heroVideoLoop: e.target.checked })}
              />
              <span>Loop Video</span>
            </label>
          </div>
        </div>
      </div>

      {/* Currency Conversion & USD-to-INR Exchange Rate */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
              Dual Currency Pricing (USD &amp; INR Exchange Rate)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure how product prices convert between USD ($) and INR (₹) across the entire
              storefront and order forms.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefreshLiveRate}
            disabled={refreshingRate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-[#2563EB] hover:bg-blue-100 disabled:opacity-60 dark:border-blue-900/50 dark:bg-blue-950/60 dark:text-blue-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingRate ? 'animate-spin' : ''}`} />
            <span>{refreshingRate ? 'Fetching Live Rate...' : 'Fetch Live Exchange Rate'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Exchange Rate Mode
            </label>
            <select
              value={form.exchangeRateSource || 'auto'}
              onChange={(e) => setForm({ ...form, exchangeRateSource: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="auto">Automatic Exchange Rate API</option>
              <option value="manual">Admin Custom Fixed Rate</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              USD to INR Rate (1 USD = ₹)
            </label>
            <input
              type="number"
              min={1}
              max={1000}
              step="0.01"
              value={form.usdToInrRate ?? 85}
              onChange={(e) =>
                setForm({
                  ...form,
                  usdToInrRate: Number(e.target.value),
                  exchangeRateSource: 'manual',
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="rounded-lg border border-slate-100 bg-[#F4F7FF] p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
            <div className="text-slate-500 dark:text-slate-400">Active Conversion Preview</div>
            <div className="mt-1 font-mono text-sm font-bold text-[#172554] dark:text-white">
              $1.00 = ₹{Number(form.usdToInrRate || 85).toFixed(2)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Last updated:{' '}
              {form.exchangeRateUpdatedAt
                ? new Date(form.exchangeRateUpdatedAt).toLocaleString('en-IN')
                : 'Not synced yet'}
            </div>
          </div>
        </div>
      </div>

      {/* Contact, WhatsApp & Homepage Sections */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h3 className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
          WhatsApp, Contact & Homepage Sections
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Owner WhatsApp Number (International e.g. 918908390970)
            </label>
            <input
              type="text"
              value={form.whatsappNumber}
              onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Display Phone
            </label>
            <input
              type="text"
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Contact Email
            </label>
            <input
              type="email"
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Office Address
            </label>
            <input
              type="text"
              value={form.contactAddress}
              onChange={(e) => setForm({ ...form, contactAddress: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Footer Description
            </label>
            <textarea
              rows={2}
              value={form.footerDescription}
              onChange={(e) => setForm({ ...form, footerDescription: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              LinkedIn URL
            </label>
            <input
              type="url"
              value={form.socialLinks?.linkedin || ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  socialLinks: { ...form.socialLinks, linkedin: e.target.value },
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              YouTube URL
            </label>
            <input
              type="url"
              value={form.socialLinks?.youtube || ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  socialLinks: { ...form.socialLinks, youtube: e.target.value },
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              GitHub URL
            </label>
            <input
              type="url"
              value={form.socialLinks?.github || ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  socialLinks: { ...form.socialLinks, github: e.target.value },
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
              Instagram URL
            </label>
            <input
              type="url"
              value={form.socialLinks?.instagram || ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  socialLinks: { ...form.socialLinks, instagram: e.target.value },
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="sm:col-span-2 flex flex-wrap gap-5 pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.showPromoBanner}
                onChange={(e) => setForm({ ...form, showPromoBanner: e.target.checked })}
              />
              <span>Show Top Promo Bar</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.showVideoBanner}
                onChange={(e) => setForm({ ...form, showVideoBanner: e.target.checked })}
              />
              <span>Show Hero Video Banner</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.showMonthlyOffersSection}
                onChange={(e) => setForm({ ...form, showMonthlyOffersSection: e.target.checked })}
              />
              <span>Show Promotional Carousel & Monthly Offers</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.showFeaturedSection}
                onChange={(e) => setForm({ ...form, showFeaturedSection: e.target.checked })}
              />
              <span>Show Featured Products Grid</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172554] dark:text-slate-200">
              <input
                type="checkbox"
                checked={form.showTestimonialsSection}
                onChange={(e) => setForm({ ...form, showTestimonialsSection: e.target.checked })}
              />
              <span>Show Testimonials</span>
            </label>
          </div>
        </div>
      </div>
    </form>
  );
}
