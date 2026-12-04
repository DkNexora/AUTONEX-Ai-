import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '../lib/router.tsx';
import { useApp } from '../context/AppContext.tsx';
import {
  formatInr,
  formatUsd,
  getOrderDualPrices,
  getProductDualPrices,
} from '../lib/currency.ts';
import { resolveAssetUrl } from '../lib/assetUrl.ts';
import { fetchProductBySlugFromFirestore } from '../lib/firestore-products.ts';
import { placeOrderInFirestore } from '../lib/firebase-store.ts';
import type { Order, Product } from '../types.ts';

export function OrderPage({ initialSlug }: { initialSlug?: string }) {
  const { products, settings, user, notify, loading: catalogLoading } = useApp();

  const [fetchedProduct, setFetchedProduct] = useState<Product | null>(null);
  const [loadingProduct, setLoadingProduct] = useState(false);

  const selectedProduct = useMemo(() => {
    if (initialSlug) {
      return products.find((p) => p.slug === initialSlug) ?? fetchedProduct ?? null;
    }
    return products[0] ?? null;
  }, [products, initialSlug, fetchedProduct]);

  useEffect(() => {
    if (!initialSlug) return;
    const match = products.find((p) => p.slug === initialSlug);
    if (match) {
      setFetchedProduct(match);
      return;
    }
    let active = true;
    setLoadingProduct(true);
    fetchProductBySlugFromFirestore(initialSlug, settings.usdToInrRate)
      .then((data) => {
        if (active && data) setFetchedProduct(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingProduct(false);
      });
    return () => {
      active = false;
    };
  }, [initialSlug, products, settings.usdToInrRate]);

  // STRICT: ONLY these 4 customer input fields
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [mobileNumber, setMobileNumber] = useState(user?.mobileNumber || '');
  const [whatsappNumber, setWhatsappNumber] = useState(user?.whatsappNumber || '');
  const [email, setEmail] = useState(user?.email || '');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [selectedProduct?.imageUrl]);
  const [orderResult, setOrderResult] = useState<{
    order: Order;
    whatsappUrl: string;
    whatsappMessage: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      if (!fullName && user.fullName) setFullName(user.fullName);
      if (!mobileNumber && user.mobileNumber) setMobileNumber(user.mobileNumber);
      if (!whatsappNumber && user.whatsappNumber) setWhatsappNumber(user.whatsappNumber);
      if (!email && user.email) setEmail(user.email);
    }
  }, [user]);

  const dual = selectedProduct
    ? getProductDualPrices(selectedProduct, settings.usdToInrRate)
    : { effectiveUsd: 0, effectiveInr: 0, originalUsd: 0, originalInr: 0, rate: settings.usdToInrRate };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const mobDigits = mobileNumber.replace(/\D/g, '');
    const waDigits = whatsappNumber.replace(/\D/g, '');
    const trimmedEmail = email.trim();

    if (fullName.trim().length < 2) {
      setFormError('Please enter your full name (minimum 2 characters).');
      return;
    }
    if (mobDigits.length < 10 || mobDigits.length > 15) {
      setFormError('Please enter a valid 10 to 15 digit mobile number.');
      return;
    }
    if (waDigits.length < 10 || waDigits.length > 15) {
      setFormError('Please enter a valid 10 to 15 digit WhatsApp number.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!selectedProduct) {
      setFormError('Selected product could not be loaded. Please go back and select a product.');
      return;
    }

    setSubmitting(true);
    try {
      const { order } = await placeOrderInFirestore({
        productId: selectedProduct.id,
        productTitle: selectedProduct.title,
        productCategory: selectedProduct.categoryLabel || selectedProduct.category,
        productPriceInr: dual.effectiveInr,
        productPriceUsd: dual.effectiveUsd,
        exchangeRateUsed: dual.rate,
        fullName: fullName.trim(),
        mobileNumber: mobDigits,
        whatsappNumber: waDigits,
        email: trimmedEmail,
        fullAddress: user?.fullAddress || '',
        city: user?.city || '',
        state: user?.state || '',
        pinCode: user?.pinCode || '',
        additionalRequirements: '',
      });

      const waDigitsRaw = settings.whatsappNumber.replace(/\D/g, '') || '918908390970';
      const targetWa = waDigitsRaw.length === 10 ? `91${waDigitsRaw}` : waDigitsRaw;
      const whatsappMessage = [
        `NEW ORDER - ${settings.siteName}`,
        `Order ID: ${order.orderNumber}`,
        `Product: ${order.productTitle} (#${order.productId ?? ''})`,
        `Price: ${formatUsd(dual.effectiveUsd)} / ${formatInr(dual.effectiveInr)}`,
        `Customer: ${order.fullName}`,
        `Mobile: ${order.mobileNumber}`,
        `WhatsApp: ${order.whatsappNumber}`,
        `Email: ${order.email}`,
      ].join('\n');
      const whatsappUrl = `https://wa.me/${targetWa}?text=${encodeURIComponent(whatsappMessage)}`;

      setOrderResult({
        order,
        whatsappUrl,
        whatsappMessage,
      });
      notify(`Order ${order.orderNumber} recorded! Review & send on WhatsApp.`, 'success');

      const anchor = document.createElement('a');
      anchor.href = whatsappUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.click();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to place order.';
      setFormError(msg);
      notify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (orderResult) {
    const { order, whatsappUrl, whatsappMessage } = orderResult;
    const orderDual = getOrderDualPrices(order, settings.usdToInrRate);
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start gap-3 text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0" />
            <div>
              <h1 className="font-display text-2xl font-bold text-[#172554] dark:text-white">
                Order Confirmed — Review & Send on WhatsApp
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Your order has been saved securely in our system. Review the details below and click
                the WhatsApp button to send your confirmation message manually to our team.
              </p>
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-blue-100 bg-[#F4F7FF] p-5 dark:border-slate-800 dark:bg-slate-950">
            <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Unique Order ID</div>
                <div className="mt-0.5 font-mono text-base font-bold text-[#2563EB] dark:text-blue-400">
                  {order.orderNumber}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Order Status</div>
                <div className="mt-0.5 font-semibold text-[#172554] dark:text-slate-100">
                  {order.status}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Product Name</div>
                <div className="mt-0.5 font-semibold text-[#172554] dark:text-slate-100">
                  {order.productTitle}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Product ID</div>
                <div className="mt-0.5 font-mono font-semibold text-[#172554] dark:text-slate-100">
                  #{order.productId ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Price (USD)</div>
                <div className="mt-0.5 font-display text-base font-bold tabular-nums text-[#172554] dark:text-white">
                  {formatUsd(orderDual.usd)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Price (INR)</div>
                <div className="mt-0.5 font-display text-base font-bold tabular-nums text-[#2563EB] dark:text-blue-400">
                  {formatInr(orderDual.inr)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Customer Name</div>
                <div className="mt-0.5 font-medium text-[#172554] dark:text-slate-100">
                  {order.fullName}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Email Address</div>
                <div className="mt-0.5 font-medium text-[#172554] dark:text-slate-100">
                  {order.email}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Send Order Details on WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(whatsappMessage);
                notify('Order message copied to clipboard.', 'info');
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3.5 text-sm font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-500"
            >
              <Copy className="h-4 w-4" />
              <span>Copy Message</span>
            </button>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 text-xs dark:border-slate-800">
            <Link to="/my-orders" className="font-semibold text-[#2563EB] hover:underline dark:text-blue-400">
              View My Orders
            </Link>
            <Link
              to="/products"
              className="font-semibold text-slate-600 hover:text-[#172554] dark:text-slate-400 dark:hover:text-white"
            >
              Continue Browsing Products
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if ((catalogLoading || loadingProduct) && !selectedProduct) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  if (!selectedProduct) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#172554] dark:text-white">
          Product Not Found
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Please choose a product from our catalog to open its order form.
        </p>
        <Link
          to="/products"
          className="btn-gradient mt-6 inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Browse Products</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <Link
          to={`/product/${selectedProduct.slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#2563EB] dark:text-slate-400 dark:hover:text-blue-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Product Details</span>
        </Link>
        <h1 className="mt-3 font-display text-3xl font-bold text-[#172554] dark:text-white">
          Order Now — {selectedProduct.title}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          Enter your 4 contact details below. Product details and dual-currency pricing are filled in
          automatically, and your unique Order ID will be generated on submission.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900"
        >
          {/* Auto-populated Product Information Summary (Read-Only) */}
          <div className="mb-6 rounded-xl border border-blue-100 bg-[#F4F7FF] p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB] dark:text-blue-400">
              Selected Product Details (Auto-Populated)
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Product Name:</span>
                <div className="mt-0.5 font-semibold text-[#172554] dark:text-white">
                  {selectedProduct.title}
                </div>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Product ID:</span>
                <div className="mt-0.5 font-mono font-semibold text-[#172554] dark:text-white">
                  #{selectedProduct.id}
                </div>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Product Price (USD):</span>
                <div className="mt-0.5 font-mono text-sm font-bold text-[#172554] dark:text-white">
                  {formatUsd(dual.effectiveUsd)}
                </div>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Product Price (INR):</span>
                <div className="mt-0.5 font-mono text-sm font-bold text-[#2563EB] dark:text-blue-400">
                  {formatInr(dual.effectiveInr)}
                </div>
              </div>
            </div>
          </div>

          {formError && (
            <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="order-full-name"
                className="block text-xs font-semibold text-[#172554] dark:text-slate-200"
              >
                Full Name *
              </label>
              <input
                id="order-full-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter your full name"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="order-mobile"
                className="block text-xs font-semibold text-[#172554] dark:text-slate-200"
              >
                Mobile Number *
              </label>
              <input
                id="order-mobile"
                type="tel"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="e.g. 9876543210"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="order-whatsapp"
                className="block text-xs font-semibold text-[#172554] dark:text-slate-200"
              >
                WhatsApp Number *
              </label>
              <input
                id="order-whatsapp"
                type="tel"
                required
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="e.g. 9876543210"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="order-email"
                className="block text-xs font-semibold text-[#172554] dark:text-slate-200"
              >
                Email Address *
              </label>
              <input
                id="order-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-500"
              />
            </div>
          </div>

          <div className="mt-7">
            <button
              type="submit"
              disabled={submitting}
              className="btn-gradient flex w-full items-center justify-center gap-2 rounded-lg px-6 py-3.5 text-sm font-semibold disabled:opacity-60"
            >
              <span>{submitting ? 'Submitting Order...' : 'Submit Order'}</span>
            </button>
          </div>
        </form>

        {/* Order Summary Sidebar */}
        <aside className="lg:col-span-5">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-[#172554] dark:text-white">
              Order Summary
            </h2>
            <div className="mt-4 overflow-hidden rounded-xl border border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
              {!imgFailed && (selectedProduct.thumbnailUrl || selectedProduct.imageUrl) ? (
                <img
                  src={resolveAssetUrl(selectedProduct.thumbnailUrl || selectedProduct.imageUrl)}
                  alt={selectedProduct.title}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="aspect-[16/9] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[16/9] w-full items-center justify-center bg-gradient-to-br from-[#2563EB]/10 via-[#06B6D4]/10 to-[#7C3AED]/10 p-6 text-center">
                  <span className="font-display text-base font-semibold text-[#172554] dark:text-slate-100">
                    {selectedProduct.title}
                  </span>
                </div>
              )}
            </div>
            <div className="mt-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#2563EB] dark:text-blue-400">
                  {selectedProduct.categoryLabel || selectedProduct.category}
                </span>
                <span className="font-mono font-semibold text-slate-500 dark:text-slate-400">
                  ID #{selectedProduct.id}
                </span>
              </div>
              <h3 className="mt-1 font-display text-lg font-semibold text-[#172554] dark:text-white">
                {selectedProduct.title}
              </h3>

              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Price (USD)</span>
                  <span className="font-display text-xl font-bold tabular-nums text-[#172554] dark:text-white">
                    {formatUsd(dual.effectiveUsd)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Price (INR)</span>
                  <span className="font-display text-xl font-bold tabular-nums text-[#2563EB] dark:text-blue-400">
                    {formatInr(dual.effectiveInr)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Unique Order ID</span>
                  <span className="font-mono">Auto-generated on submit</span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-2 rounded-xl bg-[#F4F7FF] p-3.5 text-xs text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-blue-400" />
              <span>
                Your Order ID, product info, and USD/INR totals are saved in our database and
                prepared for direct WhatsApp confirmation.
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
