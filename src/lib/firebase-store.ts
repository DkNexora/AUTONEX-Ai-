import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { convertInrToUsd, convertUsdToInr } from './currency.ts';
import { auth, firestoreDb, handleFirestoreError, OperationType } from './firebase.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  ensureAdminFirestoreProfile,
  mapDocToProduct,
  sanitizeFirestoreSlug,
  syncCatalogProductsToFirestore,
} from './firestore-products.ts';
import type {
  AdminCustomerRecord,
  AdminDashboardStats,
  Banner,
  CategoryRecord,
  ContactMessage,
  MonthlyOffer,
  Order,
  Product,
  UserProfile,
  WebsiteSettings,
} from '../types.ts';

export const DEFAULT_WEBSITE_SETTINGS: WebsiteSettings = {
  id: 1,
  siteName: 'AUTONEX AI',
  logoUrl: '',
  primaryColor: '#2563EB',
  secondaryColor: '#7C3AED',
  accentColor: '#06B6D4',
  whatsappNumber: '918908390970',
  contactEmail: 'support@autonexai.com',
  contactPhone: '+91 8908390970',
  contactAddress: 'Bengaluru, Karnataka, India',
  heroHeadline: 'Automate Your Future With AUTONEX AI',
  heroSubtitle:
    'Discover Premium n8n Workflows, Websites, Applications and Professional Presentations.',
  heroVideoUrl: '',
  heroVideoFileName: '',
  heroVideoSize: 0,
  heroMobileVideoUrl: '',
  heroMobileVideoFileName: '',
  heroMobileVideoSize: 0,
  heroPosterUrl: '/src/assets/images/hero_automation_banner_1796212537207.jpg',
  heroVideoAutoplay: true,
  heroVideoLoop: true,
  heroVideoMuted: true,
  showPromoBanner: true,
  showVideoBanner: true,
  showFeaturedSection: true,
  showMonthlyOffersSection: true,
  showTestimonialsSection: true,
  footerDescription:
    'AUTONEX AI delivers production-grade n8n automation workflows, modern websites, mobile & web applications, and executive presentation decks.',
  socialLinks: {
    linkedin: 'https://linkedin.com',
    youtube: 'https://youtube.com',
    github: 'https://github.com',
    instagram: 'https://instagram.com',
  },
  usdToInrRate: 85,
  exchangeRateSource: 'auto',
  exchangeRateUpdatedAt: null,
};

export const DEFAULT_SEED_CATEGORIES: CategoryRecord[] = [
  {
    id: 1,
    slug: 'n8n_workflows',
    name: 'n8n Workflows',
    description: 'Production-tested automation blueprints for CRM sync, AI routing, and WhatsApp bots.',
    imageUrl: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
    displayOrder: 1,
    isActive: true,
  },
  {
    id: 2,
    slug: 'website_development',
    name: 'Website Development',
    description: 'High-converting SaaS web platforms, storefronts, and custom agency portals.',
    imageUrl: '/src/assets/images/cat_web_development_1796212537747.jpg',
    displayOrder: 2,
    isActive: true,
  },
  {
    id: 3,
    slug: 'applications',
    name: 'Android & Web Apps',
    description: 'Cross-platform mobile and web applications with clean databases and admin consoles.',
    imageUrl: '/src/assets/images/cat_mobile_apps_1796212537727.jpg',
    displayOrder: 3,
    isActive: true,
  },
  {
    id: 4,
    slug: 'presentations',
    name: 'Presentations (PPT)',
    description: 'Executive investor pitch decks, QBR templates, and client proposal systems.',
    imageUrl: '/src/assets/images/cat_presentations_1796212538611.jpg',
    displayOrder: 4,
    isActive: true,
  },
];

function offsetDateIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function getDefaultSeedProducts(): Product[] {
  const startDate = offsetDateIso(0);
  const endDate = offsetDateIso(14);
  return [
    {
      id: 1,
      slug: 'n8n-ai-lead-qualification-crm-sync',
      title: 'AI Lead Qualification & CRM Sync Pipeline',
      category: 'n8n_workflows',
      description:
        'End-to-end n8n automation workflow that captures inbound leads from Meta Ads, Typeform, and website webhooks, enriches company profiles, scores intent with LLM prompts, and syncs qualified prospects directly to HubSpot, Google Sheets, and WhatsApp alerts.',
      baseCurrency: 'INR',
      originalPrice: 4999,
      discountedPrice: 2999,
      discountPercentage: 40,
      imageUrl: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        'Ready-to-import n8n JSON blueprint with documented nodes',
        'Webhook + Google Sheets + HubSpot CRM two-way sync',
        'Automated WhatsApp & Slack instant hot-lead notifications',
        'Error handling branch with retry queue and alert logging',
      ],
      slideCount: null,
      deliveryTime: 'Instant JSON + Setup Guide',
      isActive: true,
      isFeatured: true,
      isNewArrival: false,
      isBestSeller: true,
      offerStartDate: startDate,
      offerEndDate: endDate,
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 2,
      slug: 'n8n-whatsapp-ecommerce-order-assistant',
      title: 'WhatsApp Order Concierge & Invoice Bot',
      category: 'n8n_workflows',
      description:
        'Automate customer order inquiries, generate branded PDF invoices, update inventory trackers, and dispatch status updates automatically via WhatsApp Business Cloud API and n8n.',
      baseCurrency: 'INR',
      originalPrice: 5999,
      discountedPrice: 3999,
      discountPercentage: 33,
      imageUrl: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        'WhatsApp Cloud API webhook trigger and intent routing',
        'Automatic PDF invoice generation and Google Drive archiving',
        'Order status lookup from Cloud Firestore or Airtable',
        'Includes 30-minute walkthrough video and installation notes',
      ],
      slideCount: null,
      deliveryTime: 'Instant JSON + Setup Guide',
      isActive: true,
      isFeatured: true,
      isNewArrival: true,
      isBestSeller: false,
      offerStartDate: startDate,
      offerEndDate: endDate,
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 3,
      slug: 'n8n-multi-channel-content-repurposer',
      title: 'Multi-Channel Content & Video Publisher',
      category: 'n8n_workflows',
      description:
        'Transform YouTube videos, blog articles, or Notion briefs into scheduled LinkedIn posts, X threads, and newsletter drafts using modular n8n orchestration.',
      baseCurrency: 'INR',
      originalPrice: 3999,
      discountedPrice: 2499,
      discountPercentage: 38,
      imageUrl: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        'RSS, YouTube, and Notion database triggers',
        'Structured tone & brand voice prompt templates',
        'Auto-scheduling queue in Notion & Buffer/Social APIs',
        'Modular sub-workflows easy to customize per brand',
      ],
      slideCount: null,
      deliveryTime: 'Instant JSON + Setup Guide',
      isActive: true,
      isFeatured: false,
      isNewArrival: true,
      isBestSeller: true,
      offerStartDate: '',
      offerEndDate: '',
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 4,
      slug: 'saas-conversion-landing-and-dashboard-web',
      title: 'Enterprise SaaS Web Platform & Admin Portal',
      category: 'website_development',
      description:
        'Custom high-converting React + Tailwind CSS web platform engineered for speed, SEO, and lead conversion, complete with responsive landing pages, pricing tables, and Firebase-backed portals.',
      baseCurrency: 'INR',
      originalPrice: 24999,
      discountedPrice: 17999,
      discountPercentage: 28,
      imageUrl: '/src/assets/images/cat_web_development_1796212537747.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        'Custom responsive UI built with React, TypeScript & Tailwind CSS',
        'Cloud Firestore & Firebase Auth integration with role security',
        'SEO metadata, OpenGraph tags, and Core Web Vitals optimization',
        '5-day delivery with source code and deployment assistance',
      ],
      slideCount: null,
      deliveryTime: '5 Business Days',
      isActive: true,
      isFeatured: true,
      isNewArrival: false,
      isBestSeller: true,
      offerStartDate: startDate,
      offerEndDate: endDate,
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 5,
      slug: 'digital-agency-storefront-whatsapp-commerce',
      title: 'High-Speed E-Commerce Storefront with WhatsApp Checkout',
      category: 'website_development',
      description:
        'Modern storefront engineered for digital or physical brands with category filtering, customer accounts, real-time order tracking, and instant WhatsApp order dispatch.',
      baseCurrency: 'INR',
      originalPrice: 19999,
      discountedPrice: 14999,
      discountPercentage: 25,
      imageUrl: '/src/assets/images/cat_web_development_1796212537747.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        'Catalog management dashboard and dynamic offer scheduling',
        'Customer order history portal and CSV order export',
        'Mobile-first navigation bar and sub-second page transitions',
        'Full source code ownership with documentation',
      ],
      slideCount: null,
      deliveryTime: '4 Business Days',
      isActive: true,
      isFeatured: false,
      isNewArrival: true,
      isBestSeller: false,
      offerStartDate: '',
      offerEndDate: '',
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 6,
      slug: 'portfolio-booking-consultancy-website',
      title: 'Executive Consultancy & Booking Website',
      category: 'website_development',
      description:
        'Clean editorial website tailored for AI agencies, consultants, and service studios featuring case studies, service tiers, and automated inquiry capture.',
      baseCurrency: 'INR',
      originalPrice: 14999,
      discountedPrice: 10999,
      discountPercentage: 27,
      imageUrl: '/src/assets/images/cat_web_development_1796212537747.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        'Case study showcase with clean typography and metrics',
        'Interactive contact & discovery call request workflow',
        'Fast static deployment configuration included',
        '2 rounds of design & copy revisions',
      ],
      slideCount: null,
      deliveryTime: '3 Business Days',
      isActive: true,
      isFeatured: false,
      isNewArrival: false,
      isBestSeller: false,
      offerStartDate: '',
      offerEndDate: '',
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 7,
      slug: 'android-field-service-booking-app',
      title: 'Android & Web Service Booking Application',
      category: 'applications',
      description:
        'Cross-platform customer booking and order tracking application with Android APK build + responsive Web portal, push-ready architecture, and real-time admin dispatch console.',
      baseCurrency: 'INR',
      originalPrice: 39999,
      discountedPrice: 29999,
      discountPercentage: 25,
      imageUrl: '/src/assets/images/cat_mobile_apps_1796212537727.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        'Native-feel Android application + synchronized Web dashboard',
        'Customer registration, profile management & live order statuses',
        'Admin management console with customer & revenue analytics',
        'Complete codebase, database rules & deployment guide',
      ],
      slideCount: null,
      deliveryTime: '7–10 Business Days',
      isActive: true,
      isFeatured: true,
      isNewArrival: false,
      isBestSeller: true,
      offerStartDate: startDate,
      offerEndDate: endDate,
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 8,
      slug: 'fintech-expense-ledger-web-mobile-app',
      title: 'Business Finance & Invoice Tracker App',
      category: 'applications',
      description:
        'Streamlined Android and Web application for SMEs to record expenses, generate GST-ready client invoices, and monitor monthly cashflow metrics in real time.',
      baseCurrency: 'INR',
      originalPrice: 32999,
      discountedPrice: 24999,
      discountPercentage: 24,
      imageUrl: '/src/assets/images/cat_mobile_apps_1796212537727.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        'Multi-user authentication with role-based permissions',
        'Automated PDF invoice exports and CSV accounting summaries',
        'Responsive mobile-first layout with offline-friendly caching',
        'Auditable invoice & expense ledger schema',
      ],
      slideCount: null,
      deliveryTime: '7 Business Days',
      isActive: true,
      isFeatured: false,
      isNewArrival: true,
      isBestSeller: false,
      offerStartDate: '',
      offerEndDate: '',
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 9,
      slug: 'custom-ai-client-portal-web-app',
      title: 'Client Operations & Automation Portal Web App',
      category: 'applications',
      description:
        'Dedicated client portal web application where agencies and SaaS teams deliver deliverables, track milestones, and trigger connected n8n automations.',
      baseCurrency: 'INR',
      originalPrice: 27999,
      discountedPrice: 21999,
      discountPercentage: 21,
      imageUrl: '/src/assets/images/cat_mobile_apps_1796212537727.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        'Secure client workspace with project milestone tracking',
        'Webhook integration hooks for n8n and Slack notifications',
        'Role-based Admin & Customer views out of the box',
        'Clean modular TypeScript architecture',
      ],
      slideCount: null,
      deliveryTime: '6 Business Days',
      isActive: true,
      isFeatured: false,
      isNewArrival: false,
      isBestSeller: true,
      offerStartDate: '',
      offerEndDate: '',
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 10,
      slug: 'series-a-saas-investor-pitch-deck-ppt',
      title: 'Series-A SaaS & AI Investor Pitch Deck (45 Slides)',
      category: 'presentations',
      description:
        'Boardroom-grade PowerPoint and Google Slides deck structured around proven venture storytelling: problem framing, product moat, unit economics, GTM roadmap, and financial projections.',
      baseCurrency: 'INR',
      originalPrice: 2999,
      discountedPrice: 1799,
      discountPercentage: 40,
      imageUrl: '/src/assets/images/cat_presentations_1796212538611.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        '45 fully editable 16:9 widescreen slides (.PPTX + Google Slides)',
        'Data-driven Excel-linked charts, TAM/SAM/SOM & cohort tables',
        'Clean Royal Blue & Slate visual hierarchy with master layouts',
        'Includes speaker notes and icon pack for rapid customization',
      ],
      slideCount: 45,
      deliveryTime: 'Instant Download (.PPTX)',
      isActive: true,
      isFeatured: true,
      isNewArrival: false,
      isBestSeller: true,
      offerStartDate: startDate,
      offerEndDate: endDate,
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 11,
      slug: 'enterprise-quarterly-business-review-ppt',
      title: 'Executive QBR & Strategy Report Deck (60 Slides)',
      category: 'presentations',
      description:
        'Comprehensive executive presentation system built for quarterly business reviews, KPI scorecards, operational roadmaps, and stakeholder alignment.',
      baseCurrency: 'INR',
      originalPrice: 3499,
      discountedPrice: 2299,
      discountPercentage: 34,
      imageUrl: '/src/assets/images/cat_presentations_1796212538611.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        '60 modular slides with executive summary and KPI dashboards',
        'Custom vector maps, Gantt timelines, and risk matrices',
        'Color-themed master templates for effortless rebranding',
        'Print-ready PDF + editable PowerPoint package',
      ],
      slideCount: 60,
      deliveryTime: 'Instant Download (.PPTX)',
      isActive: true,
      isFeatured: false,
      isNewArrival: true,
      isBestSeller: false,
      offerStartDate: '',
      offerEndDate: '',
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
    {
      id: 12,
      slug: 'ai-agency-client-proposal-deck-ppt',
      title: 'Automation Agency Client Proposal & Audit Deck (32 Slides)',
      category: 'presentations',
      description:
        'Win high-ticket automation and software retainers with a crisp proposal deck covering workflow audit findings, ROI calculations, implementation timeline, and pricing tiers.',
      baseCurrency: 'INR',
      originalPrice: 2499,
      discountedPrice: 1499,
      discountPercentage: 40,
      imageUrl: '/src/assets/images/cat_presentations_1796212538611.jpg',
      demoVideoUrl: '',
      demoPreviewUrl: '',
      features: [
        '32 conversion-focused slides tailored for tech agencies',
        'Editable ROI & hours-saved calculator visual blocks',
        'System architecture diagram components included',
        '100% vector graphics and crisp typography',
      ],
      slideCount: 32,
      deliveryTime: 'Instant Download (.PPTX)',
      isActive: true,
      isFeatured: false,
      isNewArrival: true,
      isBestSeller: true,
      offerStartDate: '',
      offerEndDate: '',
      offerStartTime: '00:00',
      offerEndTime: '23:59',
    },
  ];
}

export const DEFAULT_SEED_BANNERS: Banner[] = [
  {
    id: 1,
    title: 'Monthly Automation Suite Offer — Up to 40% Off',
    subtitle:
      'Deploy production-tested n8n workflows, custom SaaS web builds, and executive pitch decks this month.',
    imageUrl: '/src/assets/images/promo_monthly_offer_1796212538649.jpg',
    tabletImageUrl: '',
    mobileImageUrl: '',
    mediaType: 'image',
    mediaUrl: '/src/assets/images/promo_monthly_offer_1796212538649.jpg',
    mobileMediaUrl: '',
    posterUrl: '',
    autoplay: true,
    muted: true,
    loop: true,
    displayOrder: 1,
    buttonText: 'Claim Monthly Offer',
    buttonLink: '/products',
    displayDuration: 6,
    startDate: '',
    endDate: '',
    isActive: true,
    bannerType: 'promotional',
  },
];

export function getDefaultSeedOffers(): MonthlyOffer[] {
  const startDate = offsetDateIso(0);
  const endDate = offsetDateIso(20);
  return [
    {
      id: 1,
      title: 'Monthly Launch Advantage — Save Up to 40%',
      subtitle:
        'Limited-time monthly pricing across flagship n8n workflows, web builds, applications, and pitch decks.',
      discountPercentage: 40,
      startDate,
      endDate,
      startTime: '00:00',
      endTime: '23:59',
      bannerImageUrl: '/src/assets/images/promo_monthly_offer_1796212538649.jpg',
      targetCategory: 'all',
      isActive: true,
      windowActive: true,
      endsAt: `${endDate}T23:59:59`,
    },
  ];
}

function timestampToIso(value: unknown, fallback?: string): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string' && value.trim()) return value;
  return fallback || new Date().toISOString();
}

function hashDocId(docId: string): number {
  const num = Math.abs(
    Array.from(docId).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 1)
  );
  return num || 1;
}

function computeOfferWindowState(
  startDate: string,
  endDate: string,
  startTime = '00:00',
  endTime = '23:59'
): { windowActive: boolean; endsAt: string | null } {
  const now = Date.now();
  const sTime = startTime || '00:00';
  const eTime = endTime || '23:59';

  if (startDate) {
    const startMs = Date.parse(`${startDate}T${sTime}:00`);
    if (Number.isFinite(startMs) && now < startMs) {
      return { windowActive: false, endsAt: null };
    }
  }
  if (endDate) {
    const endIso = `${endDate}T${eTime}:59`;
    const endMs = Date.parse(endIso);
    if (Number.isFinite(endMs)) {
      if (now > endMs) {
        return { windowActive: false, endsAt: null };
      }
      return { windowActive: true, endsAt: endIso };
    }
  }
  return { windowActive: true, endsAt: null };
}

function mapDocToWebsiteSettings(data: DocumentData | undefined): WebsiteSettings {
  if (!data) return { ...DEFAULT_WEBSITE_SETTINGS };
  return {
    id: 1,
    siteName: String(data.siteName || DEFAULT_WEBSITE_SETTINGS.siteName),
    logoUrl: String(data.logoUrl || ''),
    primaryColor: String(data.primaryColor || DEFAULT_WEBSITE_SETTINGS.primaryColor),
    secondaryColor: String(data.secondaryColor || DEFAULT_WEBSITE_SETTINGS.secondaryColor),
    accentColor: String(data.accentColor || DEFAULT_WEBSITE_SETTINGS.accentColor),
    whatsappNumber: String(data.whatsappNumber || DEFAULT_WEBSITE_SETTINGS.whatsappNumber),
    contactEmail: String(data.contactEmail || DEFAULT_WEBSITE_SETTINGS.contactEmail),
    contactPhone: String(data.contactPhone || DEFAULT_WEBSITE_SETTINGS.contactPhone),
    contactAddress: String(data.contactAddress || DEFAULT_WEBSITE_SETTINGS.contactAddress),
    heroHeadline: String(data.heroHeadline || DEFAULT_WEBSITE_SETTINGS.heroHeadline),
    heroSubtitle: String(data.heroSubtitle || DEFAULT_WEBSITE_SETTINGS.heroSubtitle),
    heroVideoUrl: String(data.heroVideoUrl || ''),
    heroVideoFileName: String(data.heroVideoFileName || ''),
    heroVideoSize: Number(data.heroVideoSize) || 0,
    heroMobileVideoUrl: String(data.heroMobileVideoUrl || ''),
    heroMobileVideoFileName: String(data.heroMobileVideoFileName || ''),
    heroMobileVideoSize: Number(data.heroMobileVideoSize) || 0,
    heroPosterUrl: String(data.heroPosterUrl || DEFAULT_WEBSITE_SETTINGS.heroPosterUrl),
    heroVideoAutoplay:
      data.heroVideoAutoplay !== undefined ? Boolean(data.heroVideoAutoplay) : true,
    heroVideoLoop: data.heroVideoLoop !== undefined ? Boolean(data.heroVideoLoop) : true,
    heroVideoMuted: data.heroVideoMuted !== undefined ? Boolean(data.heroVideoMuted) : true,
    showPromoBanner: data.showPromoBanner !== undefined ? Boolean(data.showPromoBanner) : true,
    showVideoBanner: data.showVideoBanner !== undefined ? Boolean(data.showVideoBanner) : true,
    showFeaturedSection:
      data.showFeaturedSection !== undefined ? Boolean(data.showFeaturedSection) : true,
    showMonthlyOffersSection:
      data.showMonthlyOffersSection !== undefined
        ? Boolean(data.showMonthlyOffersSection)
        : true,
    showTestimonialsSection:
      data.showTestimonialsSection !== undefined ? Boolean(data.showTestimonialsSection) : true,
    footerDescription: String(data.footerDescription || DEFAULT_WEBSITE_SETTINGS.footerDescription),
    socialLinks: {
      twitter: String(data.socialLinks?.twitter || ''),
      linkedin: String(data.socialLinks?.linkedin || 'https://linkedin.com'),
      github: String(data.socialLinks?.github || 'https://github.com'),
      youtube: String(data.socialLinks?.youtube || 'https://youtube.com'),
      instagram: String(data.socialLinks?.instagram || 'https://instagram.com'),
    },
    usdToInrRate:
      typeof data.usdToInrRate === 'number' && data.usdToInrRate > 0 ? data.usdToInrRate : 85,
    exchangeRateSource: data.exchangeRateSource === 'manual' ? 'manual' : 'auto',
    exchangeRateUpdatedAt:
      typeof data.exchangeRateUpdatedAt === 'string' ? data.exchangeRateUpdatedAt : null,
  };
}

function buildValidatedWebsiteSettingsPayload(input: Partial<WebsiteSettings>) {
  const s = { ...DEFAULT_WEBSITE_SETTINGS, ...input };
  const socialLinks: Record<string, string> = {};
  if (s.socialLinks?.twitter) socialLinks.twitter = String(s.socialLinks.twitter).slice(0, 500);
  if (s.socialLinks?.instagram)
    socialLinks.instagram = String(s.socialLinks.instagram).slice(0, 500);
  if (s.socialLinks?.linkedin) socialLinks.linkedin = String(s.socialLinks.linkedin).slice(0, 500);
  if (s.socialLinks?.youtube) socialLinks.youtube = String(s.socialLinks.youtube).slice(0, 500);
  if (s.socialLinks?.github) socialLinks.github = String(s.socialLinks.github).slice(0, 500);

  return {
    siteName: String(s.siteName || 'AUTONEX AI').trim().slice(0, 120) || 'AUTONEX AI',
    logoUrl: String(s.logoUrl || '').slice(0, 1500),
    primaryColor: String(s.primaryColor || '#2563EB').slice(0, 40),
    secondaryColor: String(s.secondaryColor || '#7C3AED').slice(0, 40),
    accentColor: String(s.accentColor || '#06B6D4').slice(0, 40),
    whatsappNumber: String(s.whatsappNumber || '918908390970').trim().slice(0, 40) || '918908390970',
    contactEmail: String(s.contactEmail || 'support@autonexai.com').slice(0, 200),
    contactPhone: String(s.contactPhone || '+91 8908390970').slice(0, 40),
    contactAddress: String(s.contactAddress || 'Bengaluru, Karnataka, India').slice(0, 300),
    heroHeadline:
      String(s.heroHeadline || DEFAULT_WEBSITE_SETTINGS.heroHeadline).trim().slice(0, 240) ||
      'AUTONEX AI',
    heroSubtitle: String(s.heroSubtitle || '').slice(0, 1000),
    heroVideoUrl: String(s.heroVideoUrl || '').slice(0, 1500),
    heroVideoFileName: String(s.heroVideoFileName || '').slice(0, 260),
    heroVideoSize: Math.max(0, Math.round(Number(s.heroVideoSize) || 0)),
    heroMobileVideoUrl: String(s.heroMobileVideoUrl || '').slice(0, 1500),
    heroMobileVideoFileName: String(s.heroMobileVideoFileName || '').slice(0, 260),
    heroMobileVideoSize: Math.max(0, Math.round(Number(s.heroMobileVideoSize) || 0)),
    heroPosterUrl: String(s.heroPosterUrl || '').slice(0, 1500),
    heroVideoAutoplay: Boolean(s.heroVideoAutoplay),
    heroVideoLoop: Boolean(s.heroVideoLoop),
    heroVideoMuted: Boolean(s.heroVideoMuted),
    showPromoBanner: Boolean(s.showPromoBanner),
    showVideoBanner: Boolean(s.showVideoBanner),
    showFeaturedSection: Boolean(s.showFeaturedSection),
    showMonthlyOffersSection: Boolean(s.showMonthlyOffersSection),
    showTestimonialsSection: Boolean(s.showTestimonialsSection),
    footerDescription: String(s.footerDescription || '').slice(0, 1000),
    socialLinks,
    usdToInrRate: Math.min(10000, Math.max(1, Number(s.usdToInrRate) || 85)),
    exchangeRateSource: s.exchangeRateSource === 'manual' ? 'manual' : 'auto',
    exchangeRateUpdatedAt:
      s.exchangeRateUpdatedAt === null || s.exchangeRateUpdatedAt === undefined
        ? null
        : String(s.exchangeRateUpdatedAt).slice(0, 80),
  };
}

function mapDocToCategory(docId: string, data: DocumentData): CategoryRecord & { firestoreId: string } {
  return {
    id: Number(data.numericId) || hashDocId(docId),
    slug: String(data.slug || docId),
    name: String(data.name || 'Category'),
    description: String(data.description || ''),
    imageUrl: String(data.imageUrl || ''),
    displayOrder: Number(data.displayOrder) || 0,
    isActive: data.isActive !== false,
    firestoreId: docId,
  };
}

export function mapDocToBanner(docId: string, data: DocumentData): Banner & { firestoreId: string } {
  const numericId = Number(data.numericId) || hashDocId(docId);
  const mediaType: 'image' | 'video' = data.mediaType === 'video' ? 'video' : 'image';
  const imageUrl = String(data.imageUrl || '');
  const mobileImageUrl = String(data.mobileImageUrl || '');
  const mediaUrl = String(data.mediaUrl || '').trim() || (mediaType === 'image' ? imageUrl : '');
  const mobileMediaUrl =
    String(data.mobileMediaUrl || '').trim() || (mediaType === 'image' ? mobileImageUrl : '');
  const posterUrl = String(data.posterUrl || '').trim() || (mediaType === 'video' ? imageUrl : '');

  return {
    id: numericId,
    title: String(data.title || 'Banner'),
    subtitle: String(data.subtitle || ''),
    imageUrl,
    tabletImageUrl: String(data.tabletImageUrl || ''),
    mobileImageUrl,
    mediaType,
    mediaUrl,
    mobileMediaUrl,
    posterUrl,
    autoplay: data.autoplay !== undefined ? Boolean(data.autoplay) : true,
    muted: data.muted !== undefined ? Boolean(data.muted) : true,
    loop: data.loop !== undefined ? Boolean(data.loop) : true,
    displayOrder:
      typeof data.displayOrder === 'number' && Number.isFinite(data.displayOrder)
        ? data.displayOrder
        : numericId,
    buttonText: String(data.buttonText || 'Explore'),
    buttonLink: String(data.buttonLink || '/products'),
    displayDuration: Math.max(1, Math.min(60, Number(data.displayDuration) || 5)),
    startDate: String(data.startDate || ''),
    endDate: String(data.endDate || ''),
    isActive: data.isActive !== false,
    bannerType: String(data.bannerType || 'promotional'),
    firestoreId: docId,
  };
}

function mapDocToOffer(docId: string, data: DocumentData): MonthlyOffer & { firestoreId: string } {
  const startDate = String(data.startDate || '');
  const endDate = String(data.endDate || '');
  const startTime = String(data.startTime || '00:00');
  const endTime = String(data.endTime || '23:59');
  const { windowActive, endsAt } = computeOfferWindowState(startDate, endDate, startTime, endTime);

  return {
    id: Number(data.numericId) || hashDocId(docId),
    title: String(data.title || 'Special Offer'),
    subtitle: String(data.subtitle || ''),
    discountPercentage: Math.max(0, Math.min(100, Number(data.discountPercentage) || 0)),
    startDate,
    endDate,
    startTime,
    endTime,
    bannerImageUrl: String(data.bannerImageUrl || ''),
    targetCategory: String(data.targetCategory || 'all'),
    isActive: data.isActive !== false,
    windowActive,
    endsAt,
    firestoreId: docId,
  };
}

function mapDocToUserProfile(docId: string, data: DocumentData): UserProfile {
  return {
    id: Number(data.numericId) || hashDocId(docId),
    uid: String(data.uid || docId),
    email: String(data.email || ''),
    fullName: String(data.fullName || ''),
    mobileNumber: String(data.mobileNumber || ''),
    whatsappNumber: String(data.whatsappNumber || ''),
    fullAddress: String(data.fullAddress || ''),
    city: String(data.city || ''),
    state: String(data.state || ''),
    pinCode: String(data.pinCode || ''),
    role: 'customer',
    isBlocked: Boolean(data.isBlocked),
    createdAt: timestampToIso(data.createdAt),
  };
}

function mapDocToOrder(docId: string, data: DocumentData): Order & { firestoreId: string } {
  return {
    id: Number(data.numericId) || hashDocId(docId),
    orderNumber: String(data.orderNumber || docId),
    userId: data.userUid ? hashDocId(String(data.userUid)) : null,
    productId: typeof data.productId === 'number' ? data.productId : null,
    productTitle: String(data.productTitle || 'Digital Product'),
    productCategory: String(data.productCategory || 'n8n_workflows'),
    productPrice: Number(data.productPrice) || 0,
    productPriceInr: Number(data.productPriceInr) || Number(data.productPrice) || 0,
    productPriceUsd: Number(data.productPriceUsd) || 0,
    exchangeRateUsed: Number(data.exchangeRateUsed) || 85,
    paidAmount: Number(data.paidAmount) || 0,
    fullName: String(data.fullName || ''),
    mobileNumber: String(data.mobileNumber || ''),
    whatsappNumber: String(data.whatsappNumber || ''),
    email: String(data.email || ''),
    fullAddress: String(data.fullAddress || ''),
    city: String(data.city || ''),
    state: String(data.state || ''),
    pinCode: String(data.pinCode || ''),
    additionalRequirements: String(data.additionalRequirements || ''),
    status: String(data.status || 'Pending'),
    adminNotes: String(data.adminNotes || ''),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    firestoreId: docId,
  };
}

function mapDocToContactMessage(docId: string, data: DocumentData): ContactMessage & { firestoreId: string } {
  return {
    id: Number(data.numericId) || hashDocId(docId),
    name: String(data.name || ''),
    email: String(data.email || ''),
    mobile: String(data.mobile || ''),
    subject: String(data.subject || ''),
    message: String(data.message || ''),
    createdAt: timestampToIso(data.createdAt),
    firestoreId: docId,
  };
}

export function applyEffectiveOffersToProducts(
  rawProducts: Product[],
  offers: MonthlyOffer[],
  rate: number
): Product[] {
  const safeRate = rate > 0 ? rate : 85;
  const activeOffers = offers.filter((o) => o.isActive && o.windowActive !== false);

  return rawProducts.map((product) => {
    const productWindow = computeOfferWindowState(
      product.offerStartDate,
      product.offerEndDate,
      product.offerStartTime,
      product.offerEndTime
    );
    const matchingOffer = activeOffers.find(
      (o) => o.targetCategory === 'all' || o.targetCategory === product.category
    );

    const baseOrigInr =
      product.baseCurrency === 'USD' && product.originalPriceUsd
        ? convertUsdToInr(product.originalPriceUsd, safeRate)
        : product.originalPrice;
    const baseDiscInr =
      product.baseCurrency === 'USD' && product.discountedPriceUsd
        ? convertUsdToInr(product.discountedPriceUsd, safeRate)
        : product.discountedPrice;

    const basePct =
      baseOrigInr > 0 ? Math.max(0, Math.round(((baseOrigInr - baseDiscInr) / baseOrigInr) * 100)) : 0;

    let effectivePct = product.discountPercentage || basePct;
    let effectiveInr = baseDiscInr;
    let endsAt: string | null = productWindow.endsAt;
    let activeOfferTitle: string | null = null;

    if (matchingOffer && matchingOffer.discountPercentage > effectivePct) {
      effectivePct = matchingOffer.discountPercentage;
      effectiveInr = Math.round(baseOrigInr * (1 - effectivePct / 100));
      endsAt = matchingOffer.endsAt || endsAt;
      activeOfferTitle = matchingOffer.title;
    }

    const effectiveUsd =
      product.baseCurrency === 'USD' && product.discountedPriceUsd && effectivePct === basePct
        ? product.discountedPriceUsd
        : convertInrToUsd(effectiveInr, safeRate);

    return {
      ...product,
      originalPriceInr: baseOrigInr,
      originalPriceUsd: product.originalPriceUsd ?? convertInrToUsd(baseOrigInr, safeRate),
      effectivePrice: effectiveInr,
      effectivePriceInr: effectiveInr,
      effectivePriceUsd: effectiveUsd,
      exchangeRate: safeRate,
      effectiveDiscount: effectivePct,
      offerEndsAt: endsAt,
      activeOfferTitle,
    };
  });
}

/**
 * Fetches storefront settings, active categories, active products, active banners, and active monthly offers
 * directly from Cloud Firestore. Falls back cleanly to built-in catalog defaults if the collections are not yet seeded.
 */
export async function fetchStorefrontFromFirestore(): Promise<{
  settings: WebsiteSettings;
  categories: CategoryRecord[];
  products: Product[];
  banners: Banner[];
  monthlyOffers: MonthlyOffer[];
  fromFirestore: boolean;
}> {
  if (!firestoreDb) {
    const settings = { ...DEFAULT_WEBSITE_SETTINGS };
    const offers = getDefaultSeedOffers();
    return {
      settings,
      categories: DEFAULT_SEED_CATEGORIES,
      products: applyEffectiveOffersToProducts(getDefaultSeedProducts(), offers, settings.usdToInrRate),
      banners: DEFAULT_SEED_BANNERS,
      monthlyOffers: offers,
      fromFirestore: false,
    };
  }

  const [settingsRes, catsRes, prodsRes, bannersRes, offersRes] = await Promise.allSettled([
    getDoc(doc(firestoreDb, 'settings', 'site')),
    getDocs(query(collection(firestoreDb, 'categories'), where('isActive', '==', true))),
    getDocs(query(collection(firestoreDb, 'products'), where('isActive', '==', true))),
    getDocs(query(collection(firestoreDb, 'banners'), where('isActive', '==', true))),
    getDocs(query(collection(firestoreDb, 'offers'), where('isActive', '==', true))),
  ]);

  const settings =
    settingsRes.status === 'fulfilled' && settingsRes.value.exists()
      ? mapDocToWebsiteSettings(settingsRes.value.data())
      : { ...DEFAULT_WEBSITE_SETTINGS };

  const cats =
    catsRes.status === 'fulfilled' && !catsRes.value.empty
      ? catsRes.value.docs
          .map((d) => mapDocToCategory(d.id, d.data()))
          .sort((a, b) => a.displayOrder - b.displayOrder)
      : DEFAULT_SEED_CATEGORIES;

  const offersList =
    offersRes.status === 'fulfilled' && !offersRes.value.empty
      ? offersRes.value.docs
          .map((d) => mapDocToOffer(d.id, d.data()))
          .filter((o) => o.windowActive !== false)
      : getDefaultSeedOffers();

  const rawProducts =
    prodsRes.status === 'fulfilled' && !prodsRes.value.empty
      ? prodsRes.value.docs
          .map((d) => mapDocToProduct(d.id, d.data(), settings.usdToInrRate))
          .sort((a, b) => a.id - b.id)
      : getDefaultSeedProducts();

  const bannersList =
    bannersRes.status === 'fulfilled' && !bannersRes.value.empty
      ? bannersRes.value.docs
          .map((d) => mapDocToBanner(d.id, d.data()))
          .sort((a, b) => (a.displayOrder ?? a.id) - (b.displayOrder ?? b.id) || a.id - b.id)
      : DEFAULT_SEED_BANNERS;

  const productsWithOffers = applyEffectiveOffersToProducts(
    rawProducts,
    offersList,
    settings.usdToInrRate
  );

  return {
    settings,
    categories: cats,
    products: productsWithOffers,
    banners: bannersList,
    monthlyOffers: offersList,
    fromFirestore:
      (prodsRes.status === 'fulfilled' && !prodsRes.value.empty) ||
      (settingsRes.status === 'fulfilled' && settingsRes.value.exists()),
  };
}

/**
 * Idempotently seeds settings, categories, default products, banners, and offers to Firestore
 * when an authorized admin signs in and collections are empty.
 */
export async function bootstrapInitialStorefrontToFirestore(): Promise<void> {
  if (!firestoreDb || !auth?.currentUser || !auth.currentUser.emailVerified) return;
  const email = (auth.currentUser.email || '').toLowerCase().trim();
  if (email !== BOOTSTRAPPED_ADMIN_EMAIL) return;

  await ensureAdminFirestoreProfile();

  const settingsRef = doc(firestoreDb, 'settings', 'site');
  const settingsSnap = await getDoc(settingsRef).catch((err) => {
    handleFirestoreError(err, OperationType.GET, 'settings/site');
  });
  if (settingsSnap && !settingsSnap.exists()) {
    const payload = buildValidatedWebsiteSettingsPayload(DEFAULT_WEBSITE_SETTINGS);
    await setDoc(settingsRef, { ...payload, updatedAt: serverTimestamp() }).catch((err) => {
      handleFirestoreError(err, OperationType.CREATE, 'settings/site');
    });
  }

  const catsSnap = await getDocs(collection(firestoreDb, 'categories')).catch(() => null);
  if (catsSnap && catsSnap.empty) {
    for (const cat of DEFAULT_SEED_CATEGORIES) {
      const safeSlug = sanitizeFirestoreSlug(cat.slug, cat.id);
      await setDoc(doc(firestoreDb, 'categories', safeSlug), {
        numericId: cat.id,
        slug: safeSlug,
        name: cat.name.slice(0, 120),
        description: cat.description.slice(0, 1000),
        imageUrl: cat.imageUrl.slice(0, 1500),
        displayOrder: cat.displayOrder,
        isActive: cat.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(err, OperationType.CREATE, `categories/${safeSlug}`);
      });
    }
  }

  const prodsSnap = await getDocs(collection(firestoreDb, 'products')).catch(() => null);
  if (prodsSnap && prodsSnap.empty) {
    await syncCatalogProductsToFirestore(getDefaultSeedProducts());
  }

  const bannersSnap = await getDocs(collection(firestoreDb, 'banners')).catch(() => null);
  if (bannersSnap && bannersSnap.empty) {
    for (const banner of DEFAULT_SEED_BANNERS) {
      const docId = `banner-${banner.id}`;
      await setDoc(doc(firestoreDb, 'banners', docId), {
        numericId: banner.id,
        title: banner.title.slice(0, 160),
        subtitle: banner.subtitle.slice(0, 500),
        imageUrl: banner.imageUrl.slice(0, 1500),
        tabletImageUrl: (banner.tabletImageUrl || '').slice(0, 1500),
        mobileImageUrl: (banner.mobileImageUrl || '').slice(0, 1500),
        mediaType: banner.mediaType === 'video' ? 'video' : 'image',
        mediaUrl: (banner.mediaUrl || banner.imageUrl || '').slice(0, 1500),
        mobileMediaUrl: (banner.mobileMediaUrl || banner.mobileImageUrl || '').slice(0, 1500),
        posterUrl: (banner.posterUrl || '').slice(0, 1500),
        autoplay: banner.autoplay !== false,
        muted: banner.muted !== false,
        loop: banner.loop !== false,
        displayOrder: banner.displayOrder ?? banner.id,
        buttonText: banner.buttonText.slice(0, 80),
        buttonLink: banner.buttonLink.slice(0, 500),
        displayDuration: Math.max(1, Math.min(60, banner.displayDuration || 6)),
        startDate: banner.startDate || '',
        endDate: banner.endDate || '',
        isActive: banner.isActive,
        bannerType: banner.bannerType || 'promotional',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(err, OperationType.CREATE, `banners/${docId}`);
      });
    }
  }

  const offersSnap = await getDocs(collection(firestoreDb, 'offers')).catch(() => null);
  if (offersSnap && offersSnap.empty) {
    for (const offer of getDefaultSeedOffers()) {
      const docId = `offer-${offer.id}`;
      await setDoc(doc(firestoreDb, 'offers', docId), {
        numericId: offer.id,
        title: offer.title.slice(0, 160),
        subtitle: offer.subtitle.slice(0, 1000),
        discountPercentage: offer.discountPercentage,
        startDate: offer.startDate,
        endDate: offer.endDate,
        startTime: offer.startTime,
        endTime: offer.endTime,
        bannerImageUrl: offer.bannerImageUrl.slice(0, 1500),
        targetCategory: offer.targetCategory.slice(0, 80),
        isActive: offer.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(err, OperationType.CREATE, `offers/${docId}`);
      });
    }
  }
}

// ---------- CUSTOMER PROFILE & ORDERS ----------

export async function getOrCreateCustomerProfileFromFirebaseUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
}): Promise<UserProfile> {
  if (!firestoreDb) {
    throw new Error('Cloud Firestore is not initialized.');
  }
  const path = `users/${params.uid}`;
  const docRef = doc(firestoreDb, 'users', params.uid);
  const snap = await getDoc(docRef).catch((err) => {
    handleFirestoreError(err, OperationType.GET, path);
  });

  if (snap && snap.exists()) {
    return mapDocToUserProfile(snap.id, snap.data());
  }

  const cleanEmail = params.email.trim().toLowerCase().slice(0, 200);
  const numericId = hashDocId(params.uid);
  const payload = {
    numericId,
    uid: params.uid,
    email: cleanEmail,
    fullName: (params.displayName || '').trim().slice(0, 150),
    mobileNumber: '',
    whatsappNumber: '',
    fullAddress: '',
    city: '',
    state: '',
    pinCode: '',
    role: 'customer',
    isBlocked: false,
  };

  try {
    await setDoc(docRef, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ...payload,
      id: numericId,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCustomerProfileInFirestore(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      'fullName' | 'mobileNumber' | 'whatsappNumber' | 'fullAddress' | 'city' | 'state' | 'pinCode'
    >
  >
): Promise<UserProfile> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');
  const path = `users/${uid}`;
  const docRef = doc(firestoreDb, 'users', uid);

  const patch = {
    fullName: String(updates.fullName || '').trim().slice(0, 150),
    mobileNumber: String(updates.mobileNumber || '').trim().slice(0, 40),
    whatsappNumber: String(updates.whatsappNumber || '').trim().slice(0, 40),
    fullAddress: String(updates.fullAddress || '').trim().slice(0, 500),
    city: String(updates.city || '').trim().slice(0, 120),
    state: String(updates.state || '').trim().slice(0, 120),
    pinCode: String(updates.pinCode || '').trim().slice(0, 20),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(docRef, patch);
    const updated = await getDoc(docRef);
    return mapDocToUserProfile(updated.id, updated.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCustomerOrdersFromFirestore(uid: string): Promise<Order[]> {
  if (!firestoreDb || !uid) return [];
  const path = 'orders';
  try {
    const q = query(collection(firestoreDb, path), where('userUid', '==', uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToOrder(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function placeOrderInFirestore(input: {
  productId: number | null;
  productTitle: string;
  productCategory: string;
  productPriceInr: number;
  productPriceUsd: number;
  exchangeRateUsed: number;
  fullName: string;
  mobileNumber: string;
  whatsappNumber: string;
  email: string;
  fullAddress: string;
  city: string;
  state: string;
  pinCode: string;
  additionalRequirements: string;
}): Promise<{ order: Order }> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');

  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = Math.random().toString(36).slice(2, 6).toUpperCase();
  const orderNumber = `ANX-${datePart}-${randPart}`;
  const docId = orderNumber.toLowerCase();
  const numericId = Math.floor(Date.now() % 2000000000) || 1;
  const userUid = auth?.currentUser?.uid || null;

  const rate = input.exchangeRateUsed > 0 ? input.exchangeRateUsed : 85;
  const inr = Math.max(0, Number(input.productPriceInr) || 0);
  const usd = Math.max(0, Number(input.productPriceUsd) || convertInrToUsd(inr, rate));

  const payload = {
    numericId,
    orderNumber,
    userUid,
    productId: input.productId !== null ? Math.max(0, Math.round(input.productId)) : null,
    productTitle: String(input.productTitle || 'Digital Product').trim().slice(0, 200),
    productCategory: String(input.productCategory || 'n8n_workflows').trim().slice(0, 80),
    productPrice: inr,
    productPriceInr: inr,
    productPriceUsd: usd,
    exchangeRateUsed: rate,
    paidAmount: 0,
    fullName: String(input.fullName || '').trim().slice(0, 150),
    mobileNumber: String(input.mobileNumber || '').trim().slice(0, 40),
    whatsappNumber: String(input.whatsappNumber || input.mobileNumber || '').trim().slice(0, 40),
    email: String(input.email || '').trim().toLowerCase().slice(0, 200),
    fullAddress: String(input.fullAddress || '').trim().slice(0, 500),
    city: String(input.city || '').trim().slice(0, 120),
    state: String(input.state || '').trim().slice(0, 120),
    pinCode: String(input.pinCode || '').trim().slice(0, 20),
    additionalRequirements: String(input.additionalRequirements || '').trim().slice(0, 2000),
    status: 'Pending',
    adminNotes: '',
  };

  const docPath = `orders/${docId}`;
  try {
    await setDoc(doc(firestoreDb, 'orders', docId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    return {
      order: {
        id: numericId,
        orderNumber,
        userId: userUid ? hashDocId(userUid) : null,
        productId: payload.productId,
        productTitle: payload.productTitle,
        productCategory: payload.productCategory,
        productPrice: payload.productPrice,
        productPriceInr: payload.productPriceInr,
        productPriceUsd: payload.productPriceUsd,
        exchangeRateUsed: payload.exchangeRateUsed,
        paidAmount: 0,
        fullName: payload.fullName,
        mobileNumber: payload.mobileNumber,
        whatsappNumber: payload.whatsappNumber,
        email: payload.email,
        fullAddress: payload.fullAddress,
        city: payload.city,
        state: payload.state,
        pinCode: payload.pinCode,
        additionalRequirements: payload.additionalRequirements,
        status: 'Pending',
        adminNotes: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function createCustomOrderInFirestore(input: {
  fullName: string;
  mobileNumber: string;
  whatsappNumber: string;
  email: string;
  category: string;
  projectTitle: string;
  requirements: string;
  budgetRange: string;
  deliveryDeadline: string;
}): Promise<{ orderCode: string }> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = Math.random().toString(36).slice(2, 6).toUpperCase();
  const orderCode = `CUST-${datePart}-${randPart}`;
  const docId = orderCode.toLowerCase();
  const docPath = `customOrders/${docId}`;

  try {
    await setDoc(doc(firestoreDb, 'customOrders', docId), {
      orderCode,
      fullName: String(input.fullName || '').trim().slice(0, 150),
      mobileNumber: String(input.mobileNumber || '').trim().slice(0, 40),
      whatsappNumber: String(input.whatsappNumber || '').trim().slice(0, 40),
      email: String(input.email || '').trim().slice(0, 200),
      category: String(input.category || 'Custom Digital Solution').trim().slice(0, 120),
      projectTitle: String(input.projectTitle || '').trim().slice(0, 200),
      requirements: String(input.requirements || '').trim().slice(0, 5000),
      budgetRange: String(input.budgetRange || '').trim().slice(0, 100),
      deliveryDeadline: String(input.deliveryDeadline || '').trim().slice(0, 100),
      status: 'Pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { orderCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function createContactMessageInFirestore(input: {
  name: string;
  email: string;
  mobile: string;
  subject: string;
  message: string;
}): Promise<void> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');
  const docId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const docPath = `contactMessages/${docId}`;
  const numericId = Math.floor(Date.now() % 2000000000) || 1;

  try {
    await setDoc(doc(firestoreDb, 'contactMessages', docId), {
      numericId,
      name: String(input.name || '').trim().slice(0, 150),
      email: String(input.email || '').trim().toLowerCase().slice(0, 200),
      mobile: String(input.mobile || '').trim().slice(0, 40),
      subject: String(input.subject || '').trim().slice(0, 200),
      message: String(input.message || '').trim().slice(0, 5000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

// ---------- ADMIN CRUD SERVICES ----------

export async function fetchAdminCategoriesFromFirestore(): Promise<
  Array<CategoryRecord & { firestoreId: string }>
> {
  if (!firestoreDb) return [];
  const path = 'categories';
  try {
    const snap = await getDocs(collection(firestoreDb, path));
    return snap.docs
      .map((d) => mapDocToCategory(d.id, d.data()))
      .sort((a, b) => a.displayOrder - b.displayOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCategoryToFirestore(
  input: Omit<CategoryRecord, 'id'> & { id?: number; firestoreId?: string }
): Promise<CategoryRecord & { firestoreId: string }> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');
  await ensureAdminFirestoreProfile();

  const numericId = input.id && input.id > 0 ? Math.round(input.id) : Math.floor(Date.now() % 2000000000);
  const slug = sanitizeFirestoreSlug(input.slug || input.name, numericId);
  const docId = input.firestoreId ? sanitizeFirestoreSlug(input.firestoreId, numericId) : slug;
  const docPath = `categories/${docId}`;
  const docRef = doc(firestoreDb, 'categories', docId);

  const existingSnap = await getDoc(docRef).catch((err) => {
    handleFirestoreError(err, OperationType.GET, docPath);
  });

  const fields = {
    slug,
    name: String(input.name || '').trim().slice(0, 120),
    description: String(input.description || '').trim().slice(0, 1000),
    imageUrl: String(input.imageUrl || '').trim().slice(0, 1500),
    displayOrder: Math.max(0, Math.min(10000, Math.round(Number(input.displayOrder) || 0))),
    isActive: Boolean(input.isActive),
  };

  if (existingSnap && existingSnap.exists()) {
    try {
      await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
      return mapDocToCategory(docId, { ...existingSnap.data(), ...fields });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    try {
      await setDoc(docRef, {
        numericId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return mapDocToCategory(docId, { numericId, ...fields });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }
}

export async function deleteCategoryFromFirestore(docIdOrSlug: string): Promise<void> {
  if (!firestoreDb) return;
  const safeId = sanitizeFirestoreSlug(docIdOrSlug);
  const docPath = `categories/${safeId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'categories', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function fetchAdminBannersFromFirestore(): Promise<
  Array<Banner & { firestoreId: string }>
> {
  if (!firestoreDb) return [];
  const path = 'banners';
  try {
    const snap = await getDocs(collection(firestoreDb, path));
    return snap.docs
      .map((d) => mapDocToBanner(d.id, d.data()))
      .sort((a, b) => (a.displayOrder ?? a.id) - (b.displayOrder ?? b.id) || a.id - b.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveBannerToFirestore(
  input: Omit<Banner, 'id'> & { id?: number; firestoreId?: string }
): Promise<Banner & { firestoreId: string }> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');
  await ensureAdminFirestoreProfile();

  const numericId = input.id && input.id > 0 ? Math.round(input.id) : Math.floor(Date.now() % 2000000000);
  const docId = input.firestoreId
    ? sanitizeFirestoreSlug(input.firestoreId, numericId)
    : `banner-${numericId}`;
  const docPath = `banners/${docId}`;
  const docRef = doc(firestoreDb, 'banners', docId);

  const existingSnap = await getDoc(docRef).catch((err) => {
    handleFirestoreError(err, OperationType.GET, docPath);
  });

  const mediaType: 'image' | 'video' = input.mediaType === 'video' ? 'video' : 'image';
  const rawPoster = String(input.posterUrl || '').trim().slice(0, 1500);
  const rawImage = String(input.imageUrl || '').trim().slice(0, 1500);
  const rawMedia = String(input.mediaUrl || '').trim().slice(0, 1500);
  const rawMobileImage = String(input.mobileImageUrl || '').trim().slice(0, 1500);
  const rawMobileMedia = String(input.mobileMediaUrl || '').trim().slice(0, 1500);

  const resolvedImageUrl =
    mediaType === 'video' ? rawPoster || rawImage : rawImage || rawMedia;
  const resolvedMediaUrl = mediaType === 'video' ? rawMedia : resolvedImageUrl;
  const resolvedMobileImageUrl = mediaType === 'image' ? rawMobileImage || rawMobileMedia : rawMobileImage;
  const resolvedMobileMediaUrl =
    mediaType === 'video' ? rawMobileMedia : resolvedMobileImageUrl;

  const fields = {
    title: String(input.title || '').trim().slice(0, 160),
    subtitle: String(input.subtitle || '').trim().slice(0, 500),
    imageUrl: resolvedImageUrl,
    tabletImageUrl: String(input.tabletImageUrl || '').trim().slice(0, 1500),
    mobileImageUrl: resolvedMobileImageUrl,
    mediaType,
    mediaUrl: resolvedMediaUrl,
    mobileMediaUrl: resolvedMobileMediaUrl,
    posterUrl: rawPoster,
    autoplay: input.autoplay !== undefined ? Boolean(input.autoplay) : true,
    muted: input.muted !== undefined ? Boolean(input.muted) : true,
    loop: input.loop !== undefined ? Boolean(input.loop) : true,
    displayOrder: Math.max(
      0,
      Math.min(10000, Math.round(Number(input.displayOrder ?? 1) || 0))
    ),
    buttonText: String(input.buttonText || 'Explore').trim().slice(0, 80),
    buttonLink: String(input.buttonLink || '/products').trim().slice(0, 500),
    displayDuration: Math.max(1, Math.min(60, Math.round(Number(input.displayDuration) || 5))),
    startDate: String(input.startDate || '').slice(0, 40),
    endDate: String(input.endDate || '').slice(0, 40),
    isActive: Boolean(input.isActive),
    bannerType: String(input.bannerType || 'promotional').slice(0, 40),
  };

  if (existingSnap && existingSnap.exists()) {
    try {
      await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
      return mapDocToBanner(docId, { ...existingSnap.data(), ...fields });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    try {
      await setDoc(docRef, {
        numericId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return mapDocToBanner(docId, { numericId, ...fields });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }
}

export async function deleteBannerFromFirestore(docId: string): Promise<void> {
  if (!firestoreDb) return;
  const safeId = sanitizeFirestoreSlug(docId);
  const docPath = `banners/${safeId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'banners', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function fetchAdminOffersFromFirestore(): Promise<
  Array<MonthlyOffer & { firestoreId: string }>
> {
  if (!firestoreDb) return [];
  const path = 'offers';
  try {
    const snap = await getDocs(collection(firestoreDb, path));
    return snap.docs.map((d) => mapDocToOffer(d.id, d.data())).sort((a, b) => a.id - b.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveOfferToFirestore(
  input: Omit<MonthlyOffer, 'id'> & { id?: number; firestoreId?: string }
): Promise<MonthlyOffer & { firestoreId: string }> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');
  await ensureAdminFirestoreProfile();

  const numericId = input.id && input.id > 0 ? Math.round(input.id) : Math.floor(Date.now() % 2000000000);
  const docId = input.firestoreId
    ? sanitizeFirestoreSlug(input.firestoreId, numericId)
    : `offer-${numericId}`;
  const docPath = `offers/${docId}`;
  const docRef = doc(firestoreDb, 'offers', docId);

  const existingSnap = await getDoc(docRef).catch((err) => {
    handleFirestoreError(err, OperationType.GET, docPath);
  });

  const fields = {
    title: String(input.title || '').trim().slice(0, 160),
    subtitle: String(input.subtitle || '').trim().slice(0, 1000),
    discountPercentage: Math.max(0, Math.min(100, Math.round(Number(input.discountPercentage) || 0))),
    startDate: String(input.startDate || '').slice(0, 40),
    endDate: String(input.endDate || '').slice(0, 40),
    startTime: String(input.startTime || '00:00').slice(0, 20),
    endTime: String(input.endTime || '23:59').slice(0, 20),
    bannerImageUrl: String(input.bannerImageUrl || '').slice(0, 1500),
    targetCategory: String(input.targetCategory || 'all').slice(0, 80) || 'all',
    isActive: Boolean(input.isActive),
  };

  if (existingSnap && existingSnap.exists()) {
    try {
      await updateDoc(docRef, { ...fields, updatedAt: serverTimestamp() });
      return mapDocToOffer(docId, { ...existingSnap.data(), ...fields });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, docPath);
    }
  } else {
    try {
      await setDoc(docRef, {
        numericId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return mapDocToOffer(docId, { numericId, ...fields });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
  }
}

export async function deleteOfferFromFirestore(docId: string): Promise<void> {
  if (!firestoreDb) return;
  const safeId = sanitizeFirestoreSlug(docId);
  const docPath = `offers/${safeId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'offers', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function saveWebsiteSettingsToFirestore(
  input: Partial<WebsiteSettings>
): Promise<WebsiteSettings> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');
  await ensureAdminFirestoreProfile();

  const docPath = 'settings/site';
  const docRef = doc(firestoreDb, 'settings', 'site');
  const current = await getDoc(docRef).catch((err) => {
    handleFirestoreError(err, OperationType.GET, docPath);
  });
  const base = current && current.exists() ? mapDocToWebsiteSettings(current.data()) : DEFAULT_WEBSITE_SETTINGS;
  const payload = buildValidatedWebsiteSettingsPayload({ ...base, ...input });

  try {
    await setDoc(docRef, { ...payload, updatedAt: serverTimestamp() });
    return { id: 1, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function refreshLiveUsdToInrRateInFirestore(): Promise<WebsiteSettings> {
  const res = await fetch('https://open.er-api.com/v6/latest/USD');
  if (!res.ok) {
    throw new Error('Could not reach live exchange rate provider.');
  }
  const data = (await res.json()) as { rates?: { INR?: number } };
  const inrRate = Number(data?.rates?.INR);
  if (!Number.isFinite(inrRate) || inrRate <= 1) {
    throw new Error('Live exchange rate response was invalid.');
  }
  return await saveWebsiteSettingsToFirestore({
    usdToInrRate: Math.round(inrRate * 100) / 100,
    exchangeRateSource: 'auto',
    exchangeRateUpdatedAt: new Date().toISOString(),
  });
}

export async function fetchAdminOrdersFromFirestore(): Promise<
  Array<Order & { firestoreId: string }>
> {
  if (!firestoreDb) return [];
  const path = 'orders';
  try {
    const snap = await getDocs(collection(firestoreDb, path));
    return snap.docs
      .map((d) => mapDocToOrder(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateOrderInFirestore(
  firestoreIdOrNumber: string,
  updates: { status?: string; paidAmount?: number; adminNotes?: string }
): Promise<Order & { firestoreId: string }> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');
  await ensureAdminFirestoreProfile();
  const safeId = sanitizeFirestoreSlug(firestoreIdOrNumber);
  const docPath = `orders/${safeId}`;
  const docRef = doc(firestoreDb, 'orders', safeId);

  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.status !== undefined) patch.status = String(updates.status).slice(0, 40);
  if (updates.paidAmount !== undefined) {
    patch.paidAmount = Math.max(0, Number(updates.paidAmount) || 0);
  }
  if (updates.adminNotes !== undefined) {
    patch.adminNotes = String(updates.adminNotes || '').slice(0, 2000);
  }

  try {
    await updateDoc(docRef, patch);
    const snap = await getDoc(docRef);
    return mapDocToOrder(safeId, snap.data() || patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteOrderFromFirestore(firestoreIdOrNumber: string): Promise<void> {
  if (!firestoreDb) return;
  const safeId = sanitizeFirestoreSlug(firestoreIdOrNumber);
  const docPath = `orders/${safeId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'orders', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function fetchAdminCustomersWithOrdersFromFirestore(): Promise<AdminCustomerRecord[]> {
  if (!firestoreDb) return [];
  try {
    const [usersSnap, ordersSnap] = await Promise.all([
      getDocs(collection(firestoreDb, 'users')),
      getDocs(collection(firestoreDb, 'orders')),
    ]);
    const ordersByUid = new Map<string, Order[]>();
    for (const d of ordersSnap.docs) {
      const raw = d.data();
      const uid = typeof raw.userUid === 'string' ? raw.userUid : '';
      if (!uid) continue;
      const mapped = mapDocToOrder(d.id, raw);
      const list = ordersByUid.get(uid) || [];
      list.push(mapped);
      ordersByUid.set(uid, list);
    }

    return usersSnap.docs
      .map((d) => {
        const profile = mapDocToUserProfile(d.id, d.data());
        return {
          ...profile,
          orders: (ordersByUid.get(profile.uid) || []).sort(
            (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
          ),
        };
      })
      .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function toggleCustomerBlockInFirestore(
  uid: string,
  isBlocked: boolean
): Promise<void> {
  if (!firestoreDb) throw new Error('Cloud Firestore is not initialized.');
  await ensureAdminFirestoreProfile();
  const docPath = `users/${uid}`;
  try {
    await updateDoc(doc(firestoreDb, 'users', uid), {
      isBlocked: Boolean(isBlocked),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function fetchAdminContactMessagesFromFirestore(): Promise<
  Array<ContactMessage & { firestoreId: string }>
> {
  if (!firestoreDb) return [];
  const path = 'contactMessages';
  try {
    const snap = await getDocs(collection(firestoreDb, path));
    return snap.docs
      .map((d) => mapDocToContactMessage(d.id, d.data()))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteContactMessageFromFirestore(firestoreId: string): Promise<void> {
  if (!firestoreDb) return;
  const safeId = sanitizeFirestoreSlug(firestoreId);
  try {
    await deleteDoc(doc(firestoreDb, 'contactMessages', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `contactMessages/${safeId}`);
  }
}

export async function computeAdminDashboardStatsFromFirestore(
  rate = 85
): Promise<{ stats: AdminDashboardStats; messages: ContactMessage[] }> {
  if (!firestoreDb) {
    throw new Error('Cloud Firestore is not initialized.');
  }

  const [productsSnap, ordersSnap, usersSnap, msgsSnap] = await Promise.all([
    getDocs(collection(firestoreDb, 'products')).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'products')
    ),
    getDocs(collection(firestoreDb, 'orders')).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'orders')
    ),
    getDocs(collection(firestoreDb, 'users')).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'users')
    ),
    getDocs(collection(firestoreDb, 'contactMessages')).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'contactMessages')
    ),
  ]);

  const productsList = productsSnap.docs.map((d) => mapDocToProduct(d.id, d.data(), rate));
  const ordersList = ordersSnap.docs
    .map((d) => mapDocToOrder(d.id, d.data()))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const usersList = usersSnap.docs
    .map((d) => mapDocToUserProfile(d.id, d.data()))
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
  const messages = msgsSnap.docs
    .map((d) => mapDocToContactMessage(d.id, d.data()))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  let pendingOrders = 0;
  let confirmedOrders = 0;
  let inProgressOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let totalRevenue = 0;

  for (const o of ordersList) {
    if (o.status === 'Pending') pendingOrders += 1;
    else if (o.status === 'Confirmed') confirmedOrders += 1;
    else if (o.status === 'In Progress') inProgressOrders += 1;
    else if (o.status === 'Completed') completedOrders += 1;
    else if (o.status === 'Cancelled') cancelledOrders += 1;
    if (o.status !== 'Cancelled') {
      totalRevenue += Number(o.paidAmount) || 0;
    }
  }

  // Last 6 months analytics buckets
  const now = new Date();
  const buckets: Array<{ key: string; label: string; ordersCount: number; revenue: number }> = [];
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const label = dt.toLocaleString('en-US', { month: 'short' });
    buckets.push({ key, label, ordersCount: 0, revenue: 0 });
  }
  const bucketMap = new Map(buckets.map((b) => [b.key, b]));
  for (const o of ordersList) {
    const key = String(o.createdAt || '').slice(0, 7);
    const bucket = bucketMap.get(key);
    if (bucket) {
      bucket.ordersCount += 1;
      if (o.status !== 'Cancelled') {
        bucket.revenue += Number(o.paidAmount) || 0;
      }
    }
  }

  const orderCountByProd = new Map<number, { count: number; rev: number }>();
  for (const o of ordersList) {
    if (!o.productId || o.status === 'Cancelled') continue;
    const prev = orderCountByProd.get(o.productId) || { count: 0, rev: 0 };
    prev.count += 1;
    prev.rev += Number(o.paidAmount) || Number(o.productPrice) || 0;
    orderCountByProd.set(o.productId, prev);
  }

  const popularProducts = productsList
    .map((p) => {
      const agg = orderCountByProd.get(p.id) || { count: 0, rev: 0 };
      return {
        id: p.id,
        title: p.title,
        category: p.category,
        price: p.discountedPrice,
        priceUsd: p.discountedPriceUsd ?? convertInrToUsd(p.discountedPrice, rate),
        imageUrl: p.imageUrl,
        thumbnailUrl: p.thumbnailUrl || p.imageUrl,
        orderCount: agg.count,
        revenue: agg.rev,
        isFeatured: p.isFeatured,
      };
    })
    .sort((a, b) => b.orderCount - a.orderCount || (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0))
    .slice(0, 5);

  return {
    stats: {
      totalProducts: productsList.length,
      totalOrders: ordersList.length,
      totalCustomers: usersList.length,
      pendingOrders,
      confirmedOrders,
      inProgressOrders,
      completedOrders,
      cancelledOrders,
      totalRevenue,
      recentOrders: ordersList.slice(0, 8),
      monthlyAnalytics: buckets,
      latestCustomers: usersList.slice(0, 6),
      popularProducts,
    },
    messages,
  };
}

export function downloadOrdersCsv(ordersList: Order[]): void {
  const escape = (val: unknown) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const headers = [
    'Order Number',
    'Date',
    'Status',
    'Customer Name',
    'Mobile',
    'WhatsApp',
    'Email',
    'Product Title',
    'Category',
    'Price (INR)',
    'Price (USD)',
    'Paid Amount (INR)',
    'City',
    'State',
    'Pin Code',
    'Requirements',
    'Admin Notes',
  ];
  const rows = ordersList.map((o) =>
    [
      o.orderNumber,
      o.createdAt,
      o.status,
      o.fullName,
      o.mobileNumber,
      o.whatsappNumber,
      o.email,
      o.productTitle,
      o.productCategory,
      o.productPriceInr ?? o.productPrice,
      o.productPriceUsd ?? '',
      o.paidAmount,
      o.city,
      o.state,
      o.pinCode,
      o.additionalRequirements,
      o.adminNotes,
    ]
      .map(escape)
      .join(',')
  );
  const csv = [headers.map(escape).join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `autonex-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function fetchAdminProfileFromFirestore(uid: string): Promise<{
  fullName: string;
  email: string;
}> {
  if (!firestoreDb || !uid) {
    return { fullName: 'AUTONEX AI Administrator', email: BOOTSTRAPPED_ADMIN_EMAIL };
  }
  const docPath = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(firestoreDb, 'admins', uid));
    if (!snap.exists()) {
      return {
        fullName: auth?.currentUser?.displayName || 'AUTONEX AI Administrator',
        email: auth?.currentUser?.email || BOOTSTRAPPED_ADMIN_EMAIL,
      };
    }
    const data = snap.data();
    return {
      fullName: String(data.fullName || 'AUTONEX AI Administrator'),
      email: String(data.email || BOOTSTRAPPED_ADMIN_EMAIL),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

export async function updateAdminProfileInFirestore(
  uid: string,
  fullName: string
): Promise<{ fullName: string; email: string }> {
  if (!firestoreDb || !uid) {
    throw new Error('Cloud Firestore is not initialized.');
  }
  await ensureAdminFirestoreProfile();
  const cleanName = String(fullName || '').trim().slice(0, 150) || 'AUTONEX AI Administrator';
  const docPath = `admins/${uid}`;
  const ref = doc(firestoreDb, 'admins', uid);
  try {
    await updateDoc(ref, {
      fullName: cleanName,
      updatedAt: serverTimestamp(),
    });
    const updated = await getDoc(ref);
    const data = updated.data() || {};
    return {
      fullName: String(data.fullName || cleanName),
      email: String(data.email || BOOTSTRAPPED_ADMIN_EMAIL),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

