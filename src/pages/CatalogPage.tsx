import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { ProductCard } from '../components/ProductCard.tsx';
import { Link, useRouter } from '../lib/router.tsx';

interface CatalogPageProps {
  initialCategory?: string;
}

const CORE_ROUTES: Record<string, string> = {
  n8n_workflows: '/n8n-workflows',
  website_development: '/website-development',
  applications: '/applications',
  presentations: '/presentations',
};

const CATEGORY_HEADINGS: Record<string, { title: string; subtitle: string }> = {
  all: {
    title: 'All Digital Products & Services',
    subtitle:
      'Browse our full catalog of n8n automation workflows, website builds, Android & web applications, and executive PPT decks.',
  },
  offers: {
    title: 'Active Offers & Discounted Deals',
    subtitle:
      'Limited-time promotional pricing and discounted digital products across workflows, websites, apps, and presentations.',
  },
  n8n_workflows: {
    title: 'n8n Automation Workflows',
    subtitle:
      'Ready-to-import JSON workflow blueprints with webhooks, AI routing, CRM synchronization, and WhatsApp automation.',
  },
  website_development: {
    title: 'Website Development Packages',
    subtitle:
      'Modern SaaS platforms, high-converting storefronts, and consultancy websites engineered with clean code.',
  },
  applications: {
    title: 'Android & Web Applications',
    subtitle:
      'Full-stack mobile and web software tailored for operations, bookings, finance tracking, and client portals.',
  },
  presentations: {
    title: 'Professional Presentations (PPT)',
    subtitle:
      'Investor pitch decks, executive QBR systems, and client proposal templates built for clarity and impact.',
  },
};

export function CatalogPage({ initialCategory = 'all' }: CatalogPageProps) {
  const { products, categories, loading, error } = useApp();
  const { search } = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'discount'>(
    'featured'
  );

  const queryCategory = new URLSearchParams(search).get('category') || '';
  const activeCategory = queryCategory || initialCategory;

  const categoryTabs = useMemo(() => {
    const base = [
      { key: 'all', label: 'All Products', to: '/products' },
      { key: 'offers', label: 'Limited Offers', to: '/offers' },
    ];
    if (categories.length > 0) {
      return [
        ...base,
        ...categories.map((c) => ({
          key: c.slug,
          label: c.name,
          to: CORE_ROUTES[c.slug] || `/products?category=${encodeURIComponent(c.slug)}`,
        })),
      ];
    }
    return [
      ...base,
      { key: 'n8n_workflows', label: 'n8n Workflows', to: '/n8n-workflows' },
      { key: 'website_development', label: 'Website Development', to: '/website-development' },
      { key: 'applications', label: 'Applications', to: '/applications' },
      { key: 'presentations', label: 'Presentations (PPT)', to: '/presentations' },
    ];
  }, [categories]);

  const dynamicCat = categories.find((c) => c.slug === activeCategory);
  const heading = dynamicCat
    ? { title: dynamicCat.name, subtitle: dynamicCat.description || CATEGORY_HEADINGS.all.subtitle }
    : CATEGORY_HEADINGS[activeCategory] || CATEGORY_HEADINGS.all;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (activeCategory === 'offers') {
        const discount = p.effectiveDiscount ?? p.discountPercentage;
        if (discount <= 0 && !p.activeOfferTitle) return false;
      } else if (activeCategory !== 'all' && p.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (Array.isArray(p.features) && p.features.some((f) => f.toLowerCase().includes(q)))
      );
    });

    const sorted = [...list];
    if (sortBy === 'price_asc') {
      sorted.sort(
        (a, b) => (a.effectivePrice ?? a.discountedPrice) - (b.effectivePrice ?? b.discountedPrice)
      );
    } else if (sortBy === 'price_desc') {
      sorted.sort(
        (a, b) => (b.effectivePrice ?? b.discountedPrice) - (a.effectivePrice ?? a.discountedPrice)
      );
    } else if (sortBy === 'discount') {
      sorted.sort(
        (a, b) =>
          (b.effectiveDiscount ?? b.discountPercentage) -
          (a.effectiveDiscount ?? a.discountPercentage)
      );
    }
    return sorted;
  }, [products, activeCategory, searchQuery, sortBy]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-slate-200 pb-8 dark:border-slate-800">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#172554] dark:text-white sm:text-4xl">
          {heading.title}
        </h1>
        <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
          {heading.subtitle}
        </p>

        {/* Category Filter Tabs & Search */}
        <div className="mt-7 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            {categoryTabs.map((tab) => {
              const active = activeCategory === tab.key;
              return (
                <Link
                  key={tab.key}
                  to={tab.to}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 hover:bg-[#F4F7FF] hover:text-[#172554] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-64 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workflows, apps..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <select
              aria-label="Sort products"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'featured' | 'price_asc' | 'price_desc' | 'discount')
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="discount">Biggest Discount</option>
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/60 dark:text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-[440px] animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
            No matching products found
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Try clearing your search query or switching to another category.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="btn-gradient mt-5 rounded-lg px-5 py-2.5 text-xs font-semibold"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}
