import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  MessageCircle,
  PlayCircle,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '../lib/router.tsx';
import { useApp } from '../context/AppContext.tsx';
import { CountdownTimer } from '../components/CountdownTimer.tsx';
import { MediaVideoPlayer } from '../components/MediaVideoPlayer.tsx';
import { buildQuickWhatsAppUrl } from '../components/ProductCard.tsx';
import { formatInr, formatUsd, getProductDualPrices } from '../lib/currency.ts';
import { resolveAssetUrl } from '../lib/assetUrl.ts';
import { fetchProductBySlugFromFirestore } from '../lib/firestore-products.ts';
import type { Product } from '../types.ts';

export function ProductDetailPage({ slug }: { slug: string }) {
  const { products, settings, refreshStorefront } = useApp();
  const [product, setProduct] = useState<Product | null>(() => {
    return products.find((p) => p.slug === slug) ?? null;
  });
  const [loading, setLoading] = useState(!product);
  const [error, setError] = useState<string | null>(null);
  const [mediaTab, setMediaTab] = useState<'image' | 'video'>('image');
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const galleryImages = useMemo(() => {
    const raw = [product?.imageUrl, ...(product?.imageUrls || [])]
      .map((u) => (u || '').trim())
      .filter(Boolean);
    return Array.from(new Set(raw));
  }, [product?.imageUrl, product?.imageUrls]);

  const activeImageUrl = galleryImages[activeImageIndex] || product?.imageUrl || '';

  useEffect(() => {
    setActiveImageIndex(0);
  }, [product?.id, product?.imageUrl]);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(false);
  }, [activeImageUrl]);

  useEffect(() => {
    const found = products.find((p) => p.slug === slug);
    if (found) {
      setProduct(found);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const fsProduct = await fetchProductBySlugFromFirestore(slug, settings.usdToInrRate);
        if (active) {
          if (fsProduct) {
            setProduct(fsProduct);
            setError(null);
          } else {
            setError('Product not found');
          }
        }
      } catch (err: unknown) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load product');
      }
    })().finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [slug, products, settings.usdToInrRate]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111827]" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#172554] dark:text-white">
          Product Not Found
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          This digital product may have been updated or moved.
        </p>
        <Link
          to="/products"
          className="btn-gradient mt-6 inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Catalog</span>
        </Link>
      </div>
    );
  }

  const dual = getProductDualPrices(product, settings.usdToInrRate);
  const discountPct = product.effectiveDiscount ?? product.discountPercentage;
  const hasDiscount = discountPct > 0 && dual.effectiveInr < dual.originalInr;
  const quickWaUrl = buildQuickWhatsAppUrl(settings.whatsappNumber, product, settings.usdToInrRate);
  const videoPoster = product.demoVideoPosterUrl || product.thumbnailUrl || product.imageUrl;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <Link
          to="/products"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#2563EB] dark:text-slate-400 dark:hover:text-[#60A5FA]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to All Products</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Left Sticky Media Gallery + Dedicated Responsive 16:9 Product Video Player */}
        <div className="lg:col-span-7">
          <div className="lg:sticky lg:top-24 space-y-5">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              {mediaTab === 'video' ? (
                <MediaVideoPlayer
                  videoUrl={product.demoVideoUrl}
                  posterUrl={videoPoster}
                  alt={product.title}
                  autoplay={false}
                  loop={false}
                  muted={false}
                  lazy={true}
                  showFullscreen={true}
                  className="aspect-[16/9] w-full rounded-xl"
                />
              ) : !imgFailed && activeImageUrl ? (
                <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
                  {!imgLoaded && (
                    <div className="absolute inset-0 animate-pulse bg-slate-200 dark:bg-slate-800" />
                  )}
                  <img
                    src={resolveAssetUrl(activeImageUrl)}
                    alt={`${product.title} view ${activeImageIndex + 1}`}
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onLoad={() => setImgLoaded(true)}
                    onError={() => setImgFailed(true)}
                    className={`h-full w-full rounded-xl object-cover transition-opacity duration-200 ${
                      imgLoaded ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </div>
              ) : (
                <div className="flex aspect-[16/9] w-full items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB]/10 via-[#06B6D4]/10 to-[#7C3AED]/10 p-6 text-center">
                  <span className="font-display text-lg font-semibold text-[#172554] dark:text-slate-100">
                    {product.title}
                  </span>
                </div>
              )}

              {galleryImages.length > 1 && (
                <div className="mt-2.5 flex items-center gap-2 overflow-x-auto pb-1">
                  {galleryImages.map((imgUrl, idx) => {
                    const selected = mediaTab === 'image' && activeImageIndex === idx;
                    return (
                      <button
                        key={`${imgUrl}-${idx}`}
                        type="button"
                        onClick={() => {
                          setMediaTab('image');
                          setActiveImageIndex(idx);
                        }}
                        aria-label={`View gallery image ${idx + 1}`}
                        className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-all ${
                          selected
                            ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25 dark:border-[#38BDF8]'
                            : 'border-slate-200 opacity-75 hover:opacity-100 dark:border-slate-700'
                        }`}
                      >
                        <img
                          src={resolveAssetUrl(imgUrl)}
                          alt={`${product.title} thumbnail ${idx + 1}`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {product.demoVideoUrl && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMediaTab('image')}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold border transition-colors ${
                    mediaTab === 'image'
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB] dark:border-[#38BDF8] dark:bg-blue-950/60 dark:text-[#60A5FA]'
                      : 'border-slate-200 bg-white text-slate-600 hover:text-[#172554] dark:border-slate-800 dark:bg-[#111827] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Product Preview
                </button>
                <button
                  type="button"
                  onClick={() => setMediaTab('video')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold border transition-colors ${
                    mediaTab === 'video'
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB] dark:border-[#38BDF8] dark:bg-blue-950/60 dark:text-[#60A5FA]'
                      : 'border-slate-200 bg-white text-slate-600 hover:text-[#172554] dark:border-slate-800 dark:bg-[#111827] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  <span>Product Video (16:9)</span>
                </button>
              </div>
            )}

            {/* Product Video Section (Non-autoplay, Lazy-loaded, 16:9, Fallback image if unavailable) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PlayCircle className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                  <h2 className="font-display text-sm font-semibold text-[#172554] dark:text-white">
                    {product.demoVideoUrl ? 'Product Walkthrough Video' : 'Product Media Preview'}
                  </h2>
                </div>
                {product.demoVideoUrl && (
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    16:9 HD · Click Play
                  </span>
                )}
              </div>
              <MediaVideoPlayer
                videoUrl={product.demoVideoUrl}
                posterUrl={videoPoster}
                alt={`${product.title} Walkthrough`}
                autoplay={false}
                loop={false}
                muted={false}
                lazy={true}
                showFullscreen={true}
                className="aspect-[16/9] w-full rounded-xl"
              />
            </div>

            {product.demoPreviewUrl && (
              <a
                href={product.demoPreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#172554] hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-800 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-[#38BDF8] dark:hover:text-[#60A5FA]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open Live Demo Preview</span>
              </a>
            )}
          </div>
        </div>

        {/* Right Contiguous Purchase Module */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#111827] sm:p-8">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                {product.categoryLabel || product.category}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                ID #{product.id}
              </span>
              <span aria-hidden="true">·</span>
              <span>{product.deliveryTime}</span>
              {product.slideCount && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{product.slideCount} Slides</span>
                </>
              )}
            </div>

            <h1 className="mt-3 font-display text-2xl font-bold leading-snug text-[#172554] dark:text-white sm:text-3xl">
              {product.title}
            </h1>

            <div className="mt-5 border-y border-slate-100 py-4 dark:border-slate-800">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="font-display text-3xl font-bold tabular-nums text-[#172554] dark:text-white">
                  {formatUsd(dual.effectiveUsd)}
                </span>
                <span className="text-lg font-semibold text-slate-400 dark:text-slate-500">/</span>
                <span className="font-display text-2xl font-bold tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                  {formatInr(dual.effectiveInr)}
                </span>
                {hasDiscount && (
                  <span className="rounded-md bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-[#2563EB] dark:bg-blue-950/60 dark:text-[#60A5FA]">
                    Save {discountPct}%
                  </span>
                )}
              </div>
              {hasDiscount && (
                <div className="mt-1.5 flex items-baseline gap-2 font-mono text-xs tabular-nums text-slate-400 line-through dark:text-slate-500">
                  <span>{formatUsd(dual.originalUsd)}</span>
                  <span>/</span>
                  <span>{formatInr(dual.originalInr)}</span>
                </div>
              )}
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Dual-currency pricing (1 USD = ₹{dual.rate.toFixed(2)})
              </p>
            </div>

            {product.offerEndsAt && (
              <div className="mt-4">
                <CountdownTimer
                  endsAt={product.offerEndsAt}
                  label={product.activeOfferTitle || 'Limited offer ends in'}
                  onExpire={refreshStorefront}
                />
              </div>
            )}

            <p className="mt-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {product.description}
            </p>

            {product.features && product.features.length > 0 && (
              <div className="mt-6">
                <h2 className="font-display text-sm font-semibold text-[#172554] dark:text-white">
                  What is included
                </h2>
                <ul className="mt-3 space-y-2.5">
                  {product.features.map((feat, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                    >
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#06B6D4]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-8 space-y-3">
              <Link
                to={`/order/${product.slug}`}
                className="btn-gradient flex w-full items-center justify-center gap-2 rounded-lg px-6 py-3.5 text-sm font-semibold"
              >
                <span>Order Now</span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              <a
                href={quickWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-6 py-3 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Order via WhatsApp</span>
              </a>
            </div>

            <div className="mt-6 flex items-start gap-2.5 rounded-xl bg-[#F4F7FF] p-4 text-xs leading-relaxed text-slate-600 dark:bg-slate-900 dark:text-slate-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>
                Your order is saved securely in our system with a unique Order ID, and you will be
                connected directly with the owner on WhatsApp to finalize delivery.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
