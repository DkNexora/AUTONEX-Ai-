import { useEffect, useState } from 'react';
import { ArrowRight, Check, MessageCircle, PlayCircle } from 'lucide-react';
import { Link } from '../lib/router.tsx';
import { useApp } from '../context/AppContext.tsx';
import { formatInr, formatUsd, getProductDualPrices } from '../lib/currency.ts';
import { resolveAssetUrl } from '../lib/assetUrl.ts';
import type { Product } from '../types.ts';
import { CountdownTimer } from './CountdownTimer.tsx';

export function buildQuickWhatsAppUrl(
  whatsappNumber: string,
  product: Product,
  fallbackRate = 85
): string {
  const digits = whatsappNumber.replace(/\D/g, '') || '918908390970';
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const dual = getProductDualPrices(product, fallbackRate);
  const msg = [
    'INQUIRY / ORDER - AUTONEX AI',
    `Product: ${product.title}`,
    `Product ID: #${product.id}`,
    `Category: ${product.categoryLabel || product.category}`,
    `Price (USD): ${formatUsd(dual.effectiveUsd)}`,
    `Price (INR): ${formatInr(dual.effectiveInr)}`,
    'Hello, I would like to place an order for this digital product.',
  ].join('\n');
  return `https://wa.me/${normalized}?text=${encodeURIComponent(msg)}`;
}

export function ProductCard({ product }: { product: Product }) {
  const { settings, refreshStorefront } = useApp();
  const preferredThumb = product.thumbnailUrl || product.imageUrl;
  const [imgSrc, setImgSrc] = useState(preferredThumb);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgSrc(product.thumbnailUrl || product.imageUrl);
    setImgLoaded(false);
    setImgFailed(false);
  }, [product.thumbnailUrl, product.imageUrl]);

  const dual = getProductDualPrices(product, settings.usdToInrRate);
  const discountPct = product.effectiveDiscount ?? product.discountPercentage;
  const hasDiscount = discountPct > 0 && dual.effectiveInr < dual.originalInr;

  const categoryShort =
    product.category === 'n8n_workflows'
      ? 'n8n Workflows'
      : product.category === 'website_development'
        ? 'Website Development'
        : product.category === 'applications'
          ? 'Applications'
          : 'Presentations';

  const quickWaUrl = buildQuickWhatsAppUrl(settings.whatsappNumber, product, settings.usdToInrRate);

  const handleImageError = () => {
    if (imgSrc !== product.imageUrl && product.imageUrl) {
      setImgSrc(product.imageUrl);
      setImgLoaded(false);
    } else {
      setImgFailed(true);
    }
  };

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
      <Link
        to={`/product/${product.slug}`}
        className="relative block aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800"
      >
        {!imgFailed && imgSrc ? (
          <>
            {!imgLoaded && (
              <div className="absolute inset-0 animate-pulse bg-slate-200 dark:bg-slate-800" />
            )}
            <img
              src={resolveAssetUrl(imgSrc)}
              alt={product.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() => setImgLoaded(true)}
              onError={handleImageError}
              className={`h-full w-full object-cover transition-all duration-300 group-hover:scale-[1.03] ${
                imgLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#2563EB]/10 via-[#06B6D4]/10 to-[#7C3AED]/10 p-6 text-center">
            <span className="font-display text-sm font-semibold text-[#172554] dark:text-white">
              {product.title}
            </span>
          </div>
        )}
        {hasDiscount && (
          <span className="absolute right-3 top-3 rounded-md bg-white/95 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[#2563EB] shadow-sm dark:bg-slate-900/90 dark:text-blue-400">
            {discountPct}% OFF
          </span>
        )}
        {product.demoVideoUrl && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-md bg-[#172554]/85 px-2 py-1 text-xs font-medium text-white backdrop-blur-sm">
            <PlayCircle className="h-3.5 w-3.5" />
            Demo Video
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>{categoryShort}</span>
          <span aria-hidden="true">·</span>
          <span>
            {product.slideCount ? `${product.slideCount} Slides` : product.deliveryTime}
          </span>
        </div>

        <Link to={`/product/${product.slug}`} className="mt-2 block">
          <h3 className="font-display text-lg font-semibold leading-snug text-[#172554] transition-colors group-hover:text-[#2563EB] dark:text-white dark:group-hover:text-blue-400">
            {product.title}
          </h3>
        </Link>

        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {product.description}
        </p>

        {product.features && product.features.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
            {product.features.slice(0, 3).map((feat, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
              >
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#06B6D4]" />
                <span className="line-clamp-1">{feat}</span>
              </li>
            ))}
          </ul>
        )}

        {product.offerEndsAt && (
          <div className="mt-3 pt-2">
            <CountdownTimer
              endsAt={product.offerEndsAt}
              compact
              onExpire={refreshStorefront}
            />
          </div>
        )}

        <div className="mt-auto pt-4">
          <div className="flex items-end justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="font-display text-lg font-bold tabular-nums text-[#172554] dark:text-white">
                  {formatUsd(dual.effectiveUsd)}
                </span>
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">/</span>
                <span className="font-display text-base font-bold tabular-nums text-[#2563EB] dark:text-blue-400">
                  {formatInr(dual.effectiveInr)}
                </span>
              </div>
              {hasDiscount && (
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2 font-mono text-[11px] tabular-nums text-slate-400 line-through dark:text-slate-500">
                  <span>{formatUsd(dual.originalUsd)}</span>
                  <span>/</span>
                  <span>{formatInr(dual.originalInr)}</span>
                </div>
              )}
            </div>
            <Link
              to={`/product/${product.slug}`}
              className="shrink-0 whitespace-nowrap text-xs font-semibold text-[#2563EB] hover:underline dark:text-blue-400"
            >
              View Details
            </Link>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <Link
              to={`/order/${product.slug}`}
              className="btn-gradient flex flex-1 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2.5 text-xs font-semibold tracking-wide"
            >
              <span>Order Now</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <a
              href={quickWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Order via WhatsApp"
              aria-label={`Order ${product.title} on WhatsApp`}
              className="inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
            >
              <MessageCircle className="h-4 w-4" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}
