import type { Order, Product } from '../types.ts';

export const DEFAULT_USD_TO_INR_RATE = 85;

export function roundUsd(amount: number): number {
  const n = Number(amount);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

export function convertUsdToInr(usd: number, rate: number): number {
  const safeUsd = Number.isFinite(Number(usd)) && Number(usd) >= 0 ? Number(usd) : 0;
  const safeRate = Number.isFinite(Number(rate)) && Number(rate) > 0 ? Number(rate) : DEFAULT_USD_TO_INR_RATE;
  return Math.round(safeUsd * safeRate);
}

export function convertInrToUsd(inr: number, rate: number): number {
  const safeInr = Number.isFinite(Number(inr)) && Number(inr) >= 0 ? Number(inr) : 0;
  const safeRate = Number.isFinite(Number(rate)) && Number(rate) > 0 ? Number(rate) : DEFAULT_USD_TO_INR_RATE;
  return roundUsd(safeInr / safeRate);
}

export function formatUsd(amount: number): string {
  const safe = roundUsd(amount);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatInr(amount: number): string {
  const n = Number(amount);
  const safe = Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

export function getProductDualPrices(product: Product, fallbackRate = DEFAULT_USD_TO_INR_RATE) {
  const rate =
    product.exchangeRate && product.exchangeRate > 0
      ? product.exchangeRate
      : fallbackRate > 0
        ? fallbackRate
        : DEFAULT_USD_TO_INR_RATE;

  const effectiveInr = product.effectivePriceInr ?? product.effectivePrice ?? product.discountedPrice ?? 0;
  const originalInr = product.originalPriceInr ?? product.originalPrice ?? 0;

  const effectiveUsd =
    typeof product.effectivePriceUsd === 'number' && product.effectivePriceUsd > 0
      ? roundUsd(product.effectivePriceUsd)
      : product.baseCurrency === 'USD' && product.discountedPriceUsd && product.discountedPriceUsd > 0
        ? roundUsd(product.discountedPriceUsd)
        : convertInrToUsd(effectiveInr, rate);

  const originalUsd =
    typeof product.originalPriceUsd === 'number' && product.originalPriceUsd > 0
      ? roundUsd(product.originalPriceUsd)
      : convertInrToUsd(originalInr, rate);

  return {
    effectiveInr,
    originalInr,
    effectiveUsd,
    originalUsd,
    rate,
  };
}

export function getOrderDualPrices(
  order: Pick<Order, 'productPrice' | 'productPriceInr' | 'productPriceUsd' | 'exchangeRateUsed'>,
  fallbackRate = DEFAULT_USD_TO_INR_RATE
) {
  const inr =
    typeof order.productPriceInr === 'number' && order.productPriceInr > 0
      ? order.productPriceInr
      : order.productPrice ?? 0;
  const rate =
    typeof order.exchangeRateUsed === 'number' && order.exchangeRateUsed > 0
      ? order.exchangeRateUsed
      : fallbackRate > 0
        ? fallbackRate
        : DEFAULT_USD_TO_INR_RATE;
  const usd =
    typeof order.productPriceUsd === 'number' && order.productPriceUsd > 0
      ? roundUsd(order.productPriceUsd)
      : convertInrToUsd(inr, rate);

  return { inr, usd, rate };
}
