import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  LogOut,
  MessageCircle,
  Package,
  RefreshCw,
  Save,
  User,
  XCircle,
} from 'lucide-react';
import { Link, useRouter } from '../lib/router.tsx';
import { useApp } from '../context/AppContext.tsx';
import { formatInr, formatUsd, getOrderDualPrices } from '../lib/currency.ts';
import { readJsonSafe } from '../lib/assetUrl.ts';
import type { Order } from '../types.ts';

function StatusIndicator({ status }: { status: string }) {
  const icon =
    status === 'Completed' ? (
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
    ) : status === 'Cancelled' ? (
      <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
    ) : (
      <Clock className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400" />
    );

  const colorClass =
    status === 'Completed'
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-900'
      : status === 'Cancelled'
        ? 'text-red-700 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950/60 dark:border-red-900'
        : status === 'Confirmed'
          ? 'text-indigo-700 bg-indigo-50 border-indigo-200 dark:text-indigo-300 dark:bg-indigo-950/60 dark:border-indigo-900'
          : status === 'In Progress'
            ? 'text-cyan-700 bg-cyan-50 border-cyan-200 dark:text-cyan-300 dark:bg-cyan-950/60 dark:border-cyan-900'
            : 'text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-900';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${colorClass}`}
    >
      {icon}
      <span>{status}</span>
    </span>
  );
}

export function CustomerDashboardPage({ initialTab = 'profile' }: { initialTab?: 'profile' | 'orders' }) {
  const { navigate } = useRouter();
  const {
    user,
    customerAuthReady,
    isCustomerAuthenticated,
    authFetch,
    refreshUserProfile,
    logoutCustomer,
    settings,
    notify,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'profile' | 'orders'>(initialTab);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const [profileForm, setProfileForm] = useState({
    fullName: user?.fullName || '',
    mobileNumber: user?.mobileNumber || '',
    whatsappNumber: user?.whatsappNumber || '',
    fullAddress: user?.fullAddress || '',
    city: user?.city || '',
    state: user?.state || '',
    pinCode: user?.pinCode || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (user) {
      setProfileForm({
        fullName: user.fullName || '',
        mobileNumber: user.mobileNumber || '',
        whatsappNumber: user.whatsappNumber || '',
        fullAddress: user.fullAddress || '',
        city: user.city || '',
        state: user.state || '',
        pinCode: user.pinCode || '',
      });
    }
  }, [user]);

  const loadOrders = useCallback(async () => {
    if (!isCustomerAuthenticated) return;
    setLoadingOrders(true);
    try {
      const res = await authFetch('/api/customer/orders');
      if (res.ok) {
        const data = await readJsonSafe<Order[]>(res);
        setOrders(Array.isArray(data) ? data : []);
      }
    } finally {
      setLoadingOrders(false);
    }
  }, [isCustomerAuthenticated, authFetch]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  if (!customerAuthReady) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#2563EB] border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-600 dark:text-slate-300">
            Restoring your session...
          </p>
        </div>
      </div>
    );
  }

  if (!user || !isCustomerAuthenticated) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h1 className="font-display text-2xl font-bold text-[#172554] dark:text-white">
            Sign In to View Your Account
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Log in or register to manage your saved address and view your personal order history.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/login"
              className="btn-gradient rounded-lg px-6 py-2.5 text-sm font-semibold"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="rounded-lg border border-slate-300 bg-white px-6 py-2.5 text-sm font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500"
            >
              Register
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    try {
      const res = await authFetch('/api/customer/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profileForm),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Could not update profile.');
      await refreshUserProfile();
      notify('Profile and address details saved.', 'success');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const digits = settings.whatsappNumber.replace(/\D/g, '') || '918908390970';
  const waNumber = digits.length === 10 ? `91${digits}` : digits;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#172554] sm:text-3xl dark:text-white">
            Welcome, {user.fullName || user.email}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{user.email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => {
                setActiveTab('profile');
                navigate('/dashboard');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                activeTab === 'profile'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 hover:text-[#172554] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              <span>Profile & Address</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('orders');
                navigate('/my-orders');
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                activeTab === 'orders'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 hover:text-[#172554] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              <span>My Orders ({orders.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              await logoutCustomer();
              navigate('/');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-red-300 hover:text-red-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-red-700 dark:hover:text-red-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {activeTab === 'profile' ? (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
              Personal Information & Saved Address
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Your saved details automatically pre-fill whenever you place a new order.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  value={profileForm.mobileNumber}
                  onChange={(e) => setProfileForm({ ...profileForm, mobileNumber: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  WhatsApp Number
                </label>
                <input
                  type="tel"
                  value={profileForm.whatsappNumber}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, whatsappNumber: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  Full Address
                </label>
                <input
                  type="text"
                  value={profileForm.fullAddress}
                  onChange={(e) => setProfileForm({ ...profileForm, fullAddress: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  City
                </label>
                <input
                  type="text"
                  value={profileForm.city}
                  onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  State
                </label>
                <input
                  type="text"
                  value={profileForm.state}
                  onChange={(e) => setProfileForm({ ...profileForm, state: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#172554] dark:text-slate-200">
                  PIN Code
                </label>
                <input
                  type="text"
                  value={profileForm.pinCode}
                  onChange={(e) => setProfileForm({ ...profileForm, pinCode: e.target.value })}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="mt-6">
              <button
                type="submit"
                disabled={savingProfile}
                className="btn-gradient inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </form>

          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h3 className="font-display text-base font-semibold text-[#172554] dark:text-white">
                Account Overview
              </h3>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <dt className="text-slate-500 dark:text-slate-400">Total Orders</dt>
                  <dd className="font-mono font-bold text-[#172554] dark:text-white">{orders.length}</dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                  <dt className="text-slate-500 dark:text-slate-400">Active / Pending</dt>
                  <dd className="font-mono font-bold text-[#2563EB] dark:text-blue-400">
                    {orders.filter((o) => o.status !== 'Completed' && o.status !== 'Cancelled').length}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Completed</dt>
                  <dd className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {orders.filter((o) => o.status === 'Completed').length}
                  </dd>
                </div>
              </dl>
              <Link
                to="/products"
                className="btn-gradient mt-5 flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-xs font-semibold"
              >
                Browse Digital Products
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
              My Order History
            </h2>
            <button
              type="button"
              onClick={loadOrders}
              disabled={loadingOrders}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {loadingOrders ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                />
              ))}
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="font-display text-lg font-semibold text-[#172554] dark:text-white">
                You have not placed any orders yet
              </p>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Explore our n8n workflows, custom websites, apps, and presentations to place your
                first order.
              </p>
              <Link
                to="/products"
                className="btn-gradient mt-5 inline-flex items-center rounded-lg px-6 py-2.5 text-xs font-semibold"
              >
                Explore Products
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => {
                const waUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(
                  `Hello ${settings.siteName}, I am checking on my Order ID: ${order.orderNumber} (${order.productTitle}).`
                )}`;
                return (
                  <div
                    key={order.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-mono text-sm font-bold text-[#2563EB] dark:text-blue-400">
                            {order.orderNumber}
                          </span>
                          <StatusIndicator status={order.status} />
                        </div>
                        <h3 className="mt-2 font-display text-lg font-semibold text-[#172554] dark:text-white">
                          {order.productTitle}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {order.productCategory} · Placed{' '}
                          {new Date(order.createdAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-right">
                          <div className="text-xs text-slate-500 dark:text-slate-400">Order Price</div>
                          {(() => {
                            const orderDual = getOrderDualPrices(order, settings.usdToInrRate);
                            return (
                              <div className="font-display text-base font-bold tabular-nums text-[#172554] dark:text-white">
                                {formatUsd(orderDual.usd)}{' '}
                                <span className="text-xs font-semibold text-slate-400">/</span>{' '}
                                <span className="text-[#2563EB] dark:text-blue-400">
                                  {formatInr(orderDual.inr)}
                                </span>
                              </div>
                            );
                          })()}
                        </div>

                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>Contact Owner on WhatsApp</span>
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
