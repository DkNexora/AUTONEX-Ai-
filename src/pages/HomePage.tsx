import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Layers,
  MessageCircle,
  Send,
  Smartphone,
  Workflow,
  Globe,
  Presentation,
} from 'lucide-react';
import { Link } from '../lib/router.tsx';
import { useApp } from '../context/AppContext.tsx';
import { ProductCard } from '../components/ProductCard.tsx';
import { CountdownTimer } from '../components/CountdownTimer.tsx';
import { MediaVideoPlayer } from '../components/MediaVideoPlayer.tsx';
import { CustomOrderSection } from '../components/CustomOrderSection.tsx';
import { resolveAssetUrl } from '../lib/assetUrl.ts';
import { createContactMessageInFirestore } from '../lib/firebase-store.ts';

const CATEGORIES = [
  {
    key: 'n8n_workflows',
    title: 'n8n Workflows',
    description: 'Production-tested automation blueprints for CRM sync, AI routing, and WhatsApp bots.',
    to: '/n8n-workflows',
    image: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
    icon: Workflow,
  },
  {
    key: 'website_development',
    title: 'Website Development',
    description: 'High-converting SaaS web platforms, storefronts, and custom agency portals.',
    to: '/website-development',
    image: '/src/assets/images/cat_web_development_1796212537747.jpg',
    icon: Globe,
  },
  {
    key: 'applications',
    title: 'Android & Web Apps',
    description: 'Cross-platform mobile and web applications with clean databases and admin consoles.',
    to: '/applications',
    image: '/src/assets/images/cat_mobile_apps_1796212537727.jpg',
    icon: Smartphone,
  },
  {
    key: 'presentations',
    title: 'Presentations (PPT)',
    description: 'Executive investor pitch decks, QBR templates, and client proposal systems.',
    to: '/presentations',
    image: '/src/assets/images/cat_presentations_1796212538611.jpg',
    icon: Presentation,
  },
];

const TESTIMONIALS = [
  {
    name: 'Rohan Deshmukh',
    role: 'Founder',
    company: 'Veridian Growth Partners, Pune',
    quote:
      'Before deploying the AUTONEX AI n8n Lead Qualification pipeline, our sales team spent 14 hours a week manually sorting inbound forms. Within two days of setup, every qualified lead routed straight to HubSpot and WhatsApp automatically.',
  },
  {
    name: 'Ananya Krishnan',
    role: 'Head of Operations',
    company: 'Kaveri Cloud Logistics, Bengaluru',
    quote:
      'We commissioned a custom Android and web service portal along with a Series-A pitch deck. The clean architecture and transparent milestone delivery helped us launch three weeks ahead of our investor demo.',
  },
  {
    name: 'Siddharth Malhotra',
    role: 'Managing Director',
    company: 'Northstar Advisory, Gurugram',
    quote:
      'The 60-slide Executive QBR deck transformed how we present quarterly unit economics to enterprise clients. Every chart was editable and aligned right out of the box.',
  },
];

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  n8n_workflows: Workflow,
  website_development: Globe,
  applications: Smartphone,
  presentations: Presentation,
};

const CATEGORY_ROUTES: Record<string, string> = {
  n8n_workflows: '/n8n-workflows',
  website_development: '/website-development',
  applications: '/applications',
  presentations: '/presentations',
};

export function HomePage() {
  const {
    settings,
    categories: liveCategories,
    banners,
    monthlyOffers,
    products,
    loading,
    error,
    refreshStorefront,
    notify,
  } = useApp();

  const [showcaseTab, setShowcaseTab] = useState<
    'featured' | 'bestsellers' | 'new' | 'offers'
  >('featured');
  const [bannerIndex, setBannerIndex] = useState(0);
  const [bannerImgLoaded, setBannerImgLoaded] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [failedCatKeys, setFailedCatKeys] = useState<Record<string, boolean>>({});

  const [contactForm, setContactForm] = useState({
    name: '',
    email: '',
    mobile: '',
    subject: 'Custom Digital Product Inquiry',
    message: '',
  });
  const [sendingContact, setSendingContact] = useState(false);

  const activeOffer = monthlyOffers[0] || null;

  const displayCategories = useMemo(() => {
    if (liveCategories.length > 0) {
      return liveCategories.map((c) => ({
        key: c.slug,
        title: c.name,
        description: c.description,
        to: CATEGORY_ROUTES[c.slug] || `/products?category=${encodeURIComponent(c.slug)}`,
        image: c.imageUrl || '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
        icon: CATEGORY_ICONS[c.slug] || Layers,
      }));
    }
    return CATEGORIES;
  }, [liveCategories]);

  // Auto-rotate promotional banners based on configured displayDuration
  useEffect(() => {
    setBannerImgFailed(false);
    setBannerImgLoaded(false);
  }, [bannerIndex, banners]);

  useEffect(() => {
    if (banners.length <= 1) return;
    const current = banners[bannerIndex % banners.length];
    const durationMs = Math.max(3, current?.displayDuration || 6) * 1000;
    const timer = window.setTimeout(() => {
      setBannerIndex((prev) => (prev + 1) % banners.length);
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [banners, bannerIndex]);

  const showcaseProducts = useMemo(() => {
    if (showcaseTab === 'featured') {
      const f = products.filter((p) => p.isFeatured);
      return (f.length > 0 ? f : products).slice(0, 6);
    }
    if (showcaseTab === 'bestsellers') {
      const b = products.filter((p) => p.isBestSeller);
      return (b.length > 0 ? b : products).slice(0, 6);
    }
    if (showcaseTab === 'new') {
      const n = products.filter((p) => p.isNewArrival);
      return (n.length > 0 ? n : products).slice(0, 6);
    }
    const o = products.filter((p) => (p.effectiveDiscount ?? 0) > 0);
    return (o.length > 0 ? o : products).slice(0, 6);
  }, [products, showcaseTab]);

  const digits = settings.whatsappNumber.replace(/\D/g, '') || '918908390970';
  const waNumber = digits.length === 10 ? `91${digits}` : digits;
  const contactWaUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(
    `Hello ${settings.siteName}, I would like to discuss a digital product or custom order.`
  )}`;

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingContact) return;
    setSendingContact(true);
    try {
      await createContactMessageInFirestore(contactForm);
      notify('Your message has been received. Our team will respond shortly.', 'success');
      setContactForm({
        name: '',
        email: '',
        mobile: '',
        subject: 'Custom Digital Product Inquiry',
        message: '',
      });
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to send message.', 'error');
    } finally {
      setSendingContact(false);
    }
  };

  return (
    <div>
      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-blue-100/80 bg-gradient-to-br from-[#F4F7FF] via-white to-[#EEF2FF] dark:border-slate-800 dark:from-[#0B1120] dark:via-[#0F172A] dark:to-[#111827]">
        {/* Animated subtle ambient shapes */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#06B6D4]/12 blur-3xl animate-float-slow dark:bg-[#06B6D4]/15"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-[#7C3AED]/10 blur-3xl animate-float-slow dark:bg-[#7C3AED]/20"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold tracking-wide text-[#2563EB] dark:text-[#38BDF8]">
                <Layers className="h-4 w-4" />
                <span>{settings.siteName} Digital Product Studio</span>
              </div>

              <h1
                className="font-display font-bold tracking-tight text-[#172554] dark:text-white"
                style={{
                  fontSize: 'clamp(2.25rem, 3.8vw, 3.5rem)',
                  lineHeight: 1.12,
                  textWrap: 'balance',
                }}
              >
                {settings.heroHeadline}
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
                {settings.heroSubtitle}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  to="/products"
                  className="btn-gradient inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold whitespace-nowrap shrink-0"
                >
                  <span>Explore Products</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <Link
                  to="/contact"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-[#172554] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-[#38BDF8] dark:hover:text-[#38BDF8] whitespace-nowrap shrink-0"
                >
                  <span>Contact Us</span>
                </Link>

                <a
                  href={contactWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>WhatsApp Owner</span>
                </a>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-200/80 pt-5 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span>n8n Automation Blueprints</span>
                <span aria-hidden="true">·</span>
                <span>Custom Web & Android Apps</span>
                <span aria-hidden="true">·</span>
                <span>Executive PPT Decks</span>
              </div>
            </div>

            {settings.showVideoBanner && (
              <div className="flex items-center lg:col-span-6">
                <div className="w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <MediaVideoPlayer
                    videoUrl={settings.heroVideoUrl}
                    mobileVideoUrl={settings.heroMobileVideoUrl || ''}
                    posterUrl={
                      settings.heroPosterUrl ||
                      '/src/assets/images/hero_automation_banner_1796212537207.jpg'
                    }
                    alt={`${settings.siteName} Automation Showcase`}
                    autoplay={settings.heroVideoAutoplay}
                    loop={settings.heroVideoLoop}
                    muted={settings.heroVideoMuted}
                    showFullscreen={true}
                    className="aspect-[16/9] w-full rounded-xl"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* PROMOTIONAL & MONTHLY OFFER BANNER SECTION */}
      {settings.showMonthlyOffersSection && (banners.length > 0 || activeOffer) && (
        <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:px-8">
          {banners.length > 0 && (
            <div className="relative overflow-hidden rounded-2xl border border-blue-200/70 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111827]">
              {(() => {
                const current = banners[bannerIndex % banners.length];
                const fallbackPromo = '/src/assets/images/promo_monthly_offer_1796212538649.jpg';
                const isVideoBanner =
                  current.mediaType === 'video' &&
                  Boolean((current.mediaUrl || '').trim() || (current.mobileMediaUrl || '').trim());
                const desktopImg =
                  (!isVideoBanner ? current.mediaUrl : '') || current.imageUrl || fallbackPromo;
                const posterImg = current.posterUrl || current.imageUrl || fallbackPromo;

                return (
                  <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
                    <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-7">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#7C3AED] dark:text-[#A78BFA]">
                        {activeOffer ? `${activeOffer.title}` : 'Limited-Time Promotion'}
                      </span>
                      <h2 className="mt-2 font-display text-2xl font-bold text-[#172554] dark:text-white sm:text-3xl">
                        {current.title}
                      </h2>
                      {current.subtitle && (
                        <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                          {current.subtitle}
                        </p>
                      )}
                      {activeOffer?.endsAt && (
                        <div className="mt-4">
                          <CountdownTimer
                            endsAt={activeOffer.endsAt}
                            label="Monthly offer ends in"
                            onExpire={refreshStorefront}
                          />
                        </div>
                      )}
                      <div className="mt-6 flex flex-wrap items-center gap-3">
                        <Link
                          to={current.buttonLink || '/products'}
                          className="btn-gradient inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          <span>{current.buttonText || 'Explore Offers'}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                        {banners.length > 1 && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label="Previous banner"
                              onClick={() =>
                                setBannerIndex(
                                  (prev) => (prev - 1 + banners.length) % banners.length
                                )
                              }
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-[#38BDF8]"
                            >
                              <ChevronLeft className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              aria-label="Next banner"
                              onClick={() => setBannerIndex((prev) => (prev + 1) % banners.length)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-[#38BDF8]"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="relative flex min-h-[220px] sm:min-h-[260px] items-center justify-center overflow-hidden bg-slate-100 dark:bg-slate-900 lg:col-span-5">
                      {isVideoBanner ? (
                        <MediaVideoPlayer
                          videoUrl={current.mediaUrl || ''}
                          mobileVideoUrl={current.mobileMediaUrl || ''}
                          posterUrl={posterImg}
                          alt={current.title}
                          autoplay={current.autoplay ?? true}
                          loop={current.loop ?? true}
                          muted={current.muted ?? true}
                          lazy={false}
                          showFullscreen={true}
                          className="h-full w-full min-h-[240px]"
                        />
                      ) : (
                        <picture className="relative block h-full w-full">
                          {!bannerImgLoaded && !bannerImgFailed && (
                            <div className="absolute inset-0 animate-pulse bg-slate-200 dark:bg-slate-800" />
                          )}
                          {!bannerImgFailed && current.mobileImageUrl && (
                            <source
                              media="(max-width: 767px)"
                              srcSet={resolveAssetUrl(current.mobileImageUrl)}
                            />
                          )}
                          {!bannerImgFailed && current.tabletImageUrl && (
                            <source
                              media="(max-width: 1023px)"
                              srcSet={resolveAssetUrl(current.tabletImageUrl)}
                            />
                          )}
                          <img
                            src={resolveAssetUrl(bannerImgFailed ? fallbackPromo : desktopImg)}
                            alt={current.title}
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onLoad={() => setBannerImgLoaded(true)}
                            onError={() => {
                              if (!bannerImgFailed) setBannerImgFailed(true);
                            }}
                            className="h-full w-full object-cover"
                          />
                        </picture>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </section>
      )}

      {/* FOUR DIGITAL PRODUCT CATEGORIES */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#172554] dark:text-white sm:text-3xl">
              Specialized Digital Product Categories
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-300 sm:text-base">
              Choose ready-to-deploy automation workflows, engineered websites, mobile applications,
              or executive slide decks.
            </p>
          </div>
          <Link
            to="/products"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA] whitespace-nowrap shrink-0"
          >
            <span>Browse All Products</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {displayCategories.map((cat) => {
            const Icon = cat.icon;
            const count = products.filter((p) => p.category === cat.key).length;
            return (
              <Link
                key={cat.key}
                to={cat.to}
                className="group flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-[#111827] dark:hover:border-slate-700"
              >
                <div className="aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-900">
                  {failedCatKeys[cat.key] ? (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2563EB]/10 via-[#06B6D4]/10 to-[#7C3AED]/10 p-4 text-center">
                      <span className="font-display text-sm font-semibold text-[#172554] dark:text-slate-100">
                        {cat.title}
                      </span>
                    </div>
                  ) : (
                    <img
                      src={resolveAssetUrl(cat.image)}
                      alt={cat.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedCatKeys((prev) => ({ ...prev, [cat.key]: true }))
                      }
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  )}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5 text-[#2563EB] dark:text-[#60A5FA]">
                      <Icon className="h-3.5 w-3.5" />
                      <span>Category</span>
                    </span>
                    <span className="font-mono tabular-nums">{count} items</span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-semibold text-[#172554] group-hover:text-[#2563EB] dark:text-slate-100 dark:group-hover:text-[#60A5FA]">
                    {cat.title}
                  </h3>
                  <p className="mt-1.5 flex-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {cat.description}
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                    <span>Explore Category</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* FEATURED / BEST-SELLING / NEW ARRIVALS / LIMITED OFFERS */}
      {settings.showFeaturedSection && (
        <section className="border-y border-slate-200/80 bg-white py-14 dark:border-slate-800 dark:bg-[#0F172A]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#172554] dark:text-white sm:text-3xl">
                  Curated Digital Products
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Every product includes dedicated order tracking and direct WhatsApp owner support.
                </p>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#F4F7FF] p-1 border border-slate-200/70 dark:bg-slate-900 dark:border-slate-800">
                {(
                  [
                    { id: 'featured', label: 'Featured' },
                    { id: 'bestsellers', label: 'Best Sellers' },
                    { id: 'new', label: 'New Arrivals' },
                    { id: 'offers', label: 'Limited Offers' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setShowcaseTab(tab.id)}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      showcaseTab === tab.id
                        ? 'bg-white text-[#2563EB] shadow-sm dark:bg-slate-800 dark:text-[#60A5FA]'
                        : 'text-slate-600 hover:text-[#172554] dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300">
                {error}
              </div>
            )}

            {loading ? (
              <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-[440px] animate-pulse rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                  />
                ))}
              </div>
            ) : showcaseProducts.length === 0 ? (
              <div className="mt-8 rounded-xl border border-slate-200 bg-[#F4F7FF] p-10 text-center dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  No products found in this collection yet.
                </p>
                <Link
                  to="/products"
                  className="btn-gradient mt-4 inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold"
                >
                  View All Products
                </Link>
              </div>
            ) : (
              <div className="mt-8 grid grid-cols-1 gap-7 md:grid-cols-2 lg:grid-cols-3">
                {showcaseProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* CUSTOM ORDER SECTION */}
      <CustomOrderSection />

      {/* CUSTOMER TESTIMONIALS */}
      {settings.showTestimonialsSection && (
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#172554] dark:text-white sm:text-3xl">
              Trusted by Founders & Operations Teams
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 sm:text-base">
              Real implementation outcomes from teams deploying our automation workflows, software,
              and executive decks.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {TESTIMONIALS.map((item) => (
              <blockquote
                key={item.name}
                className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#111827]"
              >
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  “{item.quote}”
                </p>
                <footer className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="font-display text-sm font-semibold text-[#172554] dark:text-slate-100">
                    {item.name}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {item.role} · {item.company}
                  </div>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      {/* CONTACT & WHATSAPP CONCIERGE SECTION */}
      <section className="border-t border-blue-100 bg-gradient-to-br from-[#EEF2FF] via-[#F4F7FF] to-[#E0F2FE] py-14 dark:border-slate-800 dark:from-[#0B1120] dark:via-[#0F172A] dark:to-[#111827]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-5">
              <h2 className="font-display text-2xl font-bold text-[#172554] dark:text-white sm:text-3xl">
                Need a Custom Workflow, App, or Presentation?
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                Send us your project brief or connect directly with the owner on WhatsApp for fast
                scope confirmation and tailored pricing.
              </p>

              <div className="mt-6 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">
                    WhatsApp & Phone:
                  </span>{' '}
                  <span className="font-mono">{settings.contactPhone}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">Email:</span>{' '}
                  <span>{settings.contactEmail}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#172554] dark:text-slate-100">
                    Location:
                  </span>{' '}
                  <span>{settings.contactAddress}</span>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href={contactWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Contact Owner on WhatsApp</span>
                </a>
                <Link
                  to="/order"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-xs font-semibold text-[#172554] hover:border-[#2563EB] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-[#38BDF8] whitespace-nowrap shrink-0"
                >
                  <span>Go to Order Form</span>
                </Link>
              </div>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-[#111827] sm:p-8 lg:col-span-7"
            >
              <h3 className="font-display text-lg font-semibold text-[#172554] dark:text-white">
                Send an Inquiry
              </h3>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={contactForm.name}
                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                    placeholder="Your full name"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={contactForm.email}
                    onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                    placeholder="you@company.com"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Mobile / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={contactForm.mobile}
                    onChange={(e) => setContactForm({ ...contactForm, mobile: e.target.value })}
                    placeholder="+91 9876543210"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-[#38BDF8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Subject *
                  </label>
                  <input
                    type="text"
                    required
                    value={contactForm.subject}
                    onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-[#38BDF8]"
                  />
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Message *
                </label>
                <textarea
                  rows={3}
                  required
                  value={contactForm.message}
                  onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                  placeholder="Describe what you need automated or built..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#172554] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-[#38BDF8]"
                />
              </div>
              <div className="mt-5">
                <button
                  type="submit"
                  disabled={sendingContact}
                  className="btn-gradient inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  <span>{sendingContact ? 'Sending...' : 'Send Message'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
