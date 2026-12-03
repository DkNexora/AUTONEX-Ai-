import { asc, and, desc, eq, gt, ilike, isNull, lt, or, sql } from 'drizzle-orm';
import { db, formatSafeDbError } from './index.ts';
import {
  banners,
  categories,
  contactMessages,
  customOrders,
  monthlyOffers,
  orders,
  passwordResetTokens,
  products,
  sessions,
  users,
  websiteSettings,
  type SocialLinks,
} from './schema.ts';

export class DatabaseUnavailableError extends Error {
  readonly statusCode = 503;
  readonly diagnosticCode: string;

  constructor(
    message = 'Database temporarily unavailable. Please try again.',
    options?: { cause?: unknown; diagnosticCode?: string }
  ) {
    super(message, { cause: options?.cause });
    this.name = 'DatabaseUnavailableError';
    this.diagnosticCode = options?.diagnosticCode || 'DB_UNAVAILABLE';
  }
}

function dbError(message: string, error: unknown): Error {
  const diag = formatSafeDbError(error);
  console.error(`${message} [${diag.code}] ${diag.reason}`);
  if (diag.isConnectivityError) {
    return new DatabaseUnavailableError('Database temporarily unavailable. Please try again.', {
      cause: error,
      diagnosticCode: diag.code,
    });
  }
  return new Error('Database operation failed. Please try again later.', { cause: error });
}

export async function getOrCreateWebsiteSettings() {
  try {
    const existing = await db.select().from(websiteSettings).limit(1);
    if (existing.length > 0) {
      return existing[0];
    }
    const inserted = await db
      .insert(websiteSettings)
      .values({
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
        adminName: 'AUTONEX AI Administrator',
        adminEmail: (process.env.ADMIN_EMAIL || 'deepakdas2357937738@gmail.com').toLowerCase().trim(),
        adminPasswordHash: '',
      })
      .returning();
    return inserted[0];
  } catch (error) {
    throw dbError('Failed to fetch or initialize website settings:', error);
  }
}

let catalogBootstrapped = false;

export async function ensureInitialCatalog() {
  if (catalogBootstrapped) return;
  try {
    await getOrCreateWebsiteSettings();
    const existingCats = await db.select({ id: categories.id }).from(categories).limit(1);
    if (existingCats.length === 0) {
      await db.insert(categories).values([
        {
          slug: 'n8n_workflows',
          name: 'n8n Workflows',
          description:
            'Production-tested automation blueprints for CRM sync, AI routing, and WhatsApp bots.',
          imageUrl: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
          displayOrder: 1,
          isActive: true,
        },
        {
          slug: 'website_development',
          name: 'Website Development',
          description:
            'High-converting SaaS web platforms, storefronts, and custom agency portals.',
          imageUrl: '/src/assets/images/cat_web_development_1796212537747.jpg',
          displayOrder: 2,
          isActive: true,
        },
        {
          slug: 'applications',
          name: 'Android & Web Apps',
          description:
            'Cross-platform mobile and web applications with clean databases and admin consoles.',
          imageUrl: '/src/assets/images/cat_mobile_apps_1796212537727.jpg',
          displayOrder: 3,
          isActive: true,
        },
        {
          slug: 'presentations',
          name: 'Presentations (PPT)',
          description: 'Executive investor pitch decks, QBR templates, and client proposal systems.',
          imageUrl: '/src/assets/images/cat_presentations_1796212538611.jpg',
          displayOrder: 4,
          isActive: true,
        },
      ]);
    }
    const existingProducts = await db.select({ id: products.id }).from(products).limit(1);
    if (existingProducts.length === 0) {
      const today = new Date();
      const startDate = today.toISOString().slice(0, 10);
      const endDateObj = new Date(today.getTime() + 14 * 24 * 60 * 60 * 1000);
      const endDate = endDateObj.toISOString().slice(0, 10);

      await db.insert(products).values([
        {
          slug: 'n8n-ai-lead-qualification-crm-sync',
          title: 'AI Lead Qualification & CRM Sync Pipeline',
          category: 'n8n_workflows',
          description:
            'End-to-end n8n automation workflow that captures inbound leads from Meta Ads, Typeform, and website webhooks, enriches company profiles, scores intent with LLM prompts, and syncs qualified prospects directly to HubSpot, Google Sheets, and WhatsApp alerts.',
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
          slug: 'n8n-whatsapp-ecommerce-order-assistant',
          title: 'WhatsApp Order Concierge & Invoice Bot',
          category: 'n8n_workflows',
          description:
            'Automate customer order inquiries, generate branded PDF invoices, update inventory trackers, and dispatch status updates automatically via WhatsApp Business Cloud API and n8n.',
          originalPrice: 5999,
          discountedPrice: 3999,
          discountPercentage: 33,
          imageUrl: '/src/assets/images/cat_n8n_workflows_1796212536522.jpg',
          demoVideoUrl: '',
          demoPreviewUrl: '',
          features: [
            'WhatsApp Cloud API webhook trigger and intent routing',
            'Automatic PDF invoice generation and Google Drive archiving',
            'Order status lookup from PostgreSQL or Airtable',
            'Includes 30-minute walkthrough video and installation notes',
          ],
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
          slug: 'n8n-multi-channel-content-repurposer',
          title: 'Multi-Channel Content & Video Publisher',
          category: 'n8n_workflows',
          description:
            'Transform YouTube videos, blog articles, or Notion briefs into scheduled LinkedIn posts, X threads, and newsletter drafts using modular n8n orchestration.',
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
          slug: 'saas-conversion-landing-and-dashboard-web',
          title: 'Enterprise SaaS Web Platform & Admin Portal',
          category: 'website_development',
          description:
            'Custom high-converting React + Tailwind CSS web platform engineered for speed, SEO, and lead conversion, complete with responsive landing pages, pricing tables, and CMS-ready backend APIs.',
          originalPrice: 24999,
          discountedPrice: 17999,
          discountPercentage: 28,
          imageUrl: '/src/assets/images/cat_web_development_1796212537747.jpg',
          demoVideoUrl: '',
          demoPreviewUrl: '',
          features: [
            'Custom responsive UI built with React, TypeScript & Tailwind CSS',
            'PostgreSQL or REST API backend with authentication',
            'SEO metadata, OpenGraph tags, and Core Web Vitals optimization',
            '5-day delivery with source code and deployment assistance',
          ],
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
          slug: 'digital-agency-storefront-whatsapp-commerce',
          title: 'High-Speed E-Commerce Storefront with WhatsApp Checkout',
          category: 'website_development',
          description:
            'Modern storefront engineered for digital or physical brands with category filtering, customer accounts, real-time order tracking, and instant WhatsApp order dispatch.',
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
          slug: 'portfolio-booking-consultancy-website',
          title: 'Executive Consultancy & Booking Website',
          category: 'website_development',
          description:
            'Clean editorial website tailored for AI agencies, consultants, and service studios featuring case studies, service tiers, and automated inquiry capture.',
          originalPrice: 14999,
          discountedPrice: 10999,
          discountPercentage: 27,
          imageUrl: '/src/assets/images/cat_web_development_1796212537747.jpg',
          demoVideoUrl: '',
          demoPreviewUrl: '',
          features: [
            'Case study showcase with clean typography and metrics',
            'Interactive contact & discovery call request workflow',
            'Fast static/SSR deployment configuration included',
            '2 rounds of design & copy revisions',
          ],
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
          slug: 'android-field-service-booking-app',
          title: 'Android & Web Service Booking Application',
          category: 'applications',
          description:
            'Cross-platform customer booking and order tracking application with Android APK build + responsive Web portal, push-ready architecture, and real-time admin dispatch console.',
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
            'Complete codebase, database schema & deployment guide',
          ],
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
          slug: 'fintech-expense-ledger-web-mobile-app',
          title: 'Business Finance & Invoice Tracker App',
          category: 'applications',
          description:
            'Streamlined Android and Web application for SMEs to record expenses, generate GST-ready client invoices, and monitor monthly cashflow metrics in real time.',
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
            'PostgreSQL relational schema for auditable ledgers',
          ],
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
          slug: 'custom-ai-client-portal-web-app',
          title: 'Client Operations & Automation Portal Web App',
          category: 'applications',
          description:
            'Dedicated client portal web application where agencies and SaaS teams deliver deliverables, track milestones, and trigger connected n8n automations.',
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
          slug: 'series-a-saas-investor-pitch-deck-ppt',
          title: 'Series-A SaaS & AI Investor Pitch Deck (45 Slides)',
          category: 'presentations',
          description:
            'Boardroom-grade PowerPoint and Google Slides deck structured around proven venture storytelling: problem framing, product moat, unit economics, GTM roadmap, and financial projections.',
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
          slug: 'enterprise-quarterly-business-review-ppt',
          title: 'Executive QBR & Strategy Report Deck (60 Slides)',
          category: 'presentations',
          description:
            'Comprehensive executive presentation system built for quarterly business reviews, KPI scorecards, operational roadmaps, and stakeholder alignment.',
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
          slug: 'ai-agency-client-proposal-deck-ppt',
          title: 'Automation Agency Client Proposal & Audit Deck (32 Slides)',
          category: 'presentations',
          description:
            'Win high-ticket automation and software retainers with a crisp proposal deck covering workflow audit findings, ROI calculations, implementation timeline, and pricing tiers.',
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
      ]);
    }

    const existingBanners = await db.select({ id: banners.id }).from(banners).limit(1);
    if (existingBanners.length === 0) {
      await db.insert(banners).values([
        {
          title: 'Monthly Automation Suite Offer — Up to 40% Off',
          subtitle:
            'Deploy production-tested n8n workflows, custom SaaS web builds, and executive pitch decks this month.',
          imageUrl: '/src/assets/images/promo_monthly_offer_1796212538649.jpg',
          buttonText: 'Claim Monthly Offer',
          buttonLink: '/products',
          displayDuration: 6,
          startDate: '',
          endDate: '',
          isActive: true,
          bannerType: 'promotional',
        },
      ]);
    }

    const existingOffers = await db.select({ id: monthlyOffers.id }).from(monthlyOffers).limit(1);
    if (existingOffers.length === 0) {
      const today = new Date();
      const startDate = today.toISOString().slice(0, 10);
      const endDateObj = new Date(today.getTime() + 20 * 24 * 60 * 60 * 1000);
      const endDate = endDateObj.toISOString().slice(0, 10);

      await db.insert(monthlyOffers).values([
        {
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
        },
      ]);
    }

    catalogBootstrapped = true;
  } catch (error) {
    throw dbError('Failed to bootstrap initial catalog:', error);
  }
}

export async function getUserByUid(uid: string) {
  try {
    const res = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to fetch user by uid:', error);
  }
}

export async function getUserByEmail(email: string) {
  try {
    const res = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase().trim()))
      .limit(1);
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to fetch user by email:', error);
  }
}

export async function getUserById(id: number) {
  try {
    const res = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to fetch user by id:', error);
  }
}

export async function upsertFirebaseUser(params: {
  uid: string;
  email: string;
  fullName?: string;
  role?: 'customer' | 'admin';
}) {
  try {
    const normalizedEmail = params.email.toLowerCase().trim();
    const existingByEmail = await getUserByEmail(normalizedEmail);
    if (existingByEmail && existingByEmail.uid !== params.uid) {
      const updated = await db
        .update(users)
        .set({
          uid: params.uid,
          role: params.role === 'admin' ? 'admin' : existingByEmail.role,
          fullName: existingByEmail.fullName || params.fullName || '',
          updatedAt: new Date(),
        })
        .where(eq(users.id, existingByEmail.id))
        .returning();
      return updated[0];
    }

    const res = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: normalizedEmail,
        fullName: params.fullName || '',
        role: params.role || 'customer',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          ...(params.role === 'admin' ? { role: 'admin' } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to upsert Firebase user:', error);
  }
}

export async function createCustomerAccount(data: {
  uid: string;
  email: string;
  passwordHash: string;
  fullName: string;
  mobileNumber: string;
  whatsappNumber: string;
  fullAddress: string;
  city: string;
  state: string;
  pinCode: string;
}) {
  try {
    const res = await db
      .insert(users)
      .values({
        uid: data.uid,
        email: data.email.toLowerCase().trim(),
        passwordHash: data.passwordHash,
        fullName: data.fullName,
        mobileNumber: data.mobileNumber,
        whatsappNumber: data.whatsappNumber,
        fullAddress: data.fullAddress,
        city: data.city,
        state: data.state,
        pinCode: data.pinCode,
        role: 'customer',
      })
      .returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to create customer account:', error);
  }
}

export async function updateCustomerProfile(
  userId: number,
  data: {
    fullName: string;
    mobileNumber: string;
    whatsappNumber: string;
    fullAddress: string;
    city: string;
    state: string;
    pinCode: string;
  }
) {
  try {
    const res = await db
      .update(users)
      .set({
        fullName: data.fullName,
        mobileNumber: data.mobileNumber,
        whatsappNumber: data.whatsappNumber,
        fullAddress: data.fullAddress,
        city: data.city,
        state: data.state,
        pinCode: data.pinCode,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to update customer profile:', error);
  }
}

export async function updateUserPassword(
  userId: number,
  passwordHash: string,
  mustChangePassword = false
) {
  try {
    const res = await db
      .update(users)
      .set({
        passwordHash,
        mustChangePassword,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to update user password:', error);
  }
}

export async function getAdminUserByEmail(email: string) {
  try {
    const res = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email.toLowerCase().trim()), eq(users.role, 'admin')))
      .limit(1);
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to fetch admin user:', error);
  }
}

export async function ensureAdminAccountBootstrapped(hashFn: (pw: string) => string) {
  try {
    const settings = await getOrCreateWebsiteSettings();
    const configuredEmail = (
      process.env.ADMIN_EMAIL ||
      settings.adminEmail ||
      'deepakdas2357937738@gmail.com'
    )
      .toLowerCase()
      .trim();

    let adminUser = await getUserByEmail(configuredEmail);
    const hasEnvPasscode = Boolean((process.env.ADMIN_PASSCODE || '').trim());
    const envInitialPw = (
      process.env.ADMIN_INITIAL_PASSWORD ||
      process.env.ADMIN_PASSCODE ||
      ''
    ).trim();

    if (!adminUser) {
      const initialHash = envInitialPw
        ? hashFn(envInitialPw)
        : settings.adminPasswordHash || null;
      const inserted = await db
        .insert(users)
        .values({
          uid: `admin_${configuredEmail}`,
          email: configuredEmail,
          passwordHash: initialHash,
          fullName: settings.adminName || 'AUTONEX AI Administrator',
          role: 'admin',
          mustChangePassword: Boolean(envInitialPw && !hasEnvPasscode && !settings.adminPasswordHash),
        })
        .returning();
      adminUser = inserted[0];
      if (initialHash && !settings.adminPasswordHash) {
        await db
          .update(websiteSettings)
          .set({ adminPasswordHash: initialHash, adminEmail: configuredEmail, updatedAt: new Date() })
          .where(eq(websiteSettings.id, settings.id));
      }
    } else {
      // Sync existing admin user row with website_settings without overwriting existing password unless unset
      const updates: Partial<typeof users.$inferInsert> = {};
      if (adminUser.role !== 'admin') {
        updates.role = 'admin';
      }
      if (!adminUser.passwordHash && settings.adminPasswordHash) {
        updates.passwordHash = settings.adminPasswordHash;
      } else if (!adminUser.passwordHash && envInitialPw) {
        const hashed = hashFn(envInitialPw);
        updates.passwordHash = hashed;
        if (!hasEnvPasscode) {
          updates.mustChangePassword = true;
        }
        await db
          .update(websiteSettings)
          .set({ adminPasswordHash: hashed, adminEmail: configuredEmail, updatedAt: new Date() })
          .where(eq(websiteSettings.id, settings.id));
      } else if (adminUser.passwordHash && !settings.adminPasswordHash) {
        await db
          .update(websiteSettings)
          .set({ adminPasswordHash: adminUser.passwordHash, updatedAt: new Date() })
          .where(eq(websiteSettings.id, settings.id));
      }
      if (Object.keys(updates).length > 0) {
        const updated = await db
          .update(users)
          .set({ ...updates, updatedAt: new Date() })
          .where(eq(users.id, adminUser.id))
          .returning();
        adminUser = updated[0];
      }
    }

    return adminUser;
  } catch (error) {
    throw dbError('Failed to bootstrap administrator account:', error);
  }
}

export async function createDbSession(input: {
  tokenHash: string;
  userId: number | null;
  role: 'customer' | 'admin';
  email: string;
  expiresAt: Date;
}) {
  try {
    // Prune expired sessions opportunistically
    await db.delete(sessions).where(lt(sessions.expiresAt, new Date())).catch(() => {});
    const res = await db
      .insert(sessions)
      .values({
        tokenHash: input.tokenHash,
        userId: input.userId,
        role: input.role,
        email: input.email.toLowerCase().trim(),
        expiresAt: input.expiresAt,
      })
      .returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to create session:', error);
  }
}

export async function getDbSessionByTokenHash(tokenHash: string) {
  try {
    const res = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
      .limit(1);
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to verify session:', error);
  }
}

export async function updateDbSessionExpiry(sessionId: number, expiresAt: Date) {
  try {
    await db
      .update(sessions)
      .set({ expiresAt })
      .where(eq(sessions.id, sessionId));
  } catch (error) {
    throw dbError('Failed to renew session expiration:', error);
  }
}

export async function deleteDbSessionByTokenHash(tokenHash: string) {
  try {
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  } catch (error) {
    throw dbError('Failed to revoke session:', error);
  }
}

export async function deleteUserSessions(userId: number) {
  try {
    await db.delete(sessions).where(eq(sessions.userId, userId));
  } catch (error) {
    throw dbError('Failed to revoke user sessions:', error);
  }
}

export async function createPasswordResetToken(input: {
  email: string;
  tokenHash: string;
  scope: 'customer' | 'admin';
  expiresAt: Date;
}) {
  try {
    const res = await db
      .insert(passwordResetTokens)
      .values({
        email: input.email.toLowerCase().trim(),
        tokenHash: input.tokenHash,
        scope: input.scope,
        expiresAt: input.expiresAt,
      })
      .returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to create password reset token:', error);
  }
}

export async function consumePasswordResetToken(input: {
  tokenHash: string;
  scope: 'customer' | 'admin';
}) {
  try {
    const res = await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(passwordResetTokens.tokenHash, input.tokenHash),
          eq(passwordResetTokens.scope, input.scope),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date())
        )
      )
      .returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to validate password reset token:', error);
  }
}

export async function getActiveProducts(category?: string) {
  try {
    if (category && category !== 'all') {
      return await db
        .select()
        .from(products)
        .where(and(eq(products.isActive, true), eq(products.category, category)))
        .orderBy(desc(products.isFeatured), desc(products.id));
    }
    return await db
      .select()
      .from(products)
      .where(eq(products.isActive, true))
      .orderBy(desc(products.isFeatured), desc(products.id));
  } catch (error) {
    throw dbError('Failed to fetch active products:', error);
  }
}

export async function getAllProductsAdmin() {
  try {
    return await db.select().from(products).orderBy(desc(products.id));
  } catch (error) {
    throw dbError('Failed to fetch all products:', error);
  }
}

export async function getProductBySlug(slug: string) {
  try {
    const res = await db.select().from(products).where(eq(products.slug, slug)).limit(1);
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to fetch product by slug:', error);
  }
}

export async function getProductById(id: number) {
  try {
    const res = await db.select().from(products).where(eq(products.id, id)).limit(1);
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to fetch product by id:', error);
  }
}

export async function createProduct(input: typeof products.$inferInsert) {
  try {
    const res = await db.insert(products).values(input).returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to create product:', error);
  }
}

export async function updateProduct(id: number, input: Partial<typeof products.$inferInsert>) {
  try {
    const res = await db
      .update(products)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to update product:', error);
  }
}

export async function deleteProduct(id: number) {
  try {
    const res = await db.delete(products).where(eq(products.id, id)).returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to delete product:', error);
  }
}

export async function createOrder(input: typeof orders.$inferInsert) {
  try {
    const res = await db.insert(orders).values(input).returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to create order:', error);
  }
}

export async function getOrdersByUserId(userId: number) {
  try {
    return await db
      .select()
      .from(orders)
      .where(eq(orders.userId, userId))
      .orderBy(desc(orders.createdAt));
  } catch (error) {
    throw dbError('Failed to fetch customer orders:', error);
  }
}

export async function getOrdersAdmin(search?: string, status?: string) {
  try {
    const conditions = [];
    if (status && status !== 'all') {
      conditions.push(eq(orders.status, status));
    }
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      conditions.push(
        or(
          ilike(orders.orderNumber, q),
          ilike(orders.fullName, q),
          ilike(orders.mobileNumber, q),
          ilike(orders.whatsappNumber, q),
          ilike(orders.email, q),
          ilike(orders.productTitle, q)
        )
      );
    }
    if (conditions.length > 0) {
      return await db
        .select()
        .from(orders)
        .where(and(...conditions))
        .orderBy(desc(orders.createdAt));
    }
    return await db.select().from(orders).orderBy(desc(orders.createdAt));
  } catch (error) {
    throw dbError('Failed to fetch admin orders:', error);
  }
}

export async function updateOrderAdmin(
  id: number,
  data: { status?: string; adminNotes?: string; paidAmount?: number }
) {
  try {
    const res = await db
      .update(orders)
      .set({
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.adminNotes !== undefined ? { adminNotes: data.adminNotes } : {}),
        ...(data.paidAmount !== undefined ? { paidAmount: data.paidAmount } : {}),
        updatedAt: new Date(),
      })
      .where(eq(orders.id, id))
      .returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to update order:', error);
  }
}

export async function deleteOrderAdmin(id: number) {
  try {
    const res = await db.delete(orders).where(eq(orders.id, id)).returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to delete order:', error);
  }
}

export async function getActiveCategories() {
  try {
    return await db
      .select()
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(asc(categories.displayOrder), asc(categories.id));
  } catch (error) {
    throw dbError('Failed to fetch active categories:', error);
  }
}

export async function getAllCategoriesAdmin() {
  try {
    return await db
      .select()
      .from(categories)
      .orderBy(asc(categories.displayOrder), asc(categories.id));
  } catch (error) {
    throw dbError('Failed to fetch all categories:', error);
  }
}

export async function createCategory(input: typeof categories.$inferInsert) {
  try {
    const res = await db.insert(categories).values(input).returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to create category:', error);
  }
}

export async function updateCategory(
  id: number,
  input: Partial<typeof categories.$inferInsert>
) {
  try {
    const res = await db.update(categories).set(input).where(eq(categories.id, id)).returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to update category:', error);
  }
}

export async function deleteCategory(id: number) {
  try {
    const res = await db.delete(categories).where(eq(categories.id, id)).returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to delete category:', error);
  }
}

export async function getAdminDashboardStats() {
  try {
    const [prodCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(products);
    const [custCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'customer'));

    const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
    const allProducts = await db.select().from(products);
    const recentCustomersRaw = await db
      .select()
      .from(users)
      .where(eq(users.role, 'customer'))
      .orderBy(desc(users.createdAt))
      .limit(5);

    let pendingOrders = 0;
    let confirmedOrders = 0;
    let inProgressOrders = 0;
    let completedOrders = 0;
    let cancelledOrders = 0;
    let totalRevenue = 0;

    // Build 6-month bucket timeline ending this month
    const now = new Date();
    const monthBuckets = new Map<
      string,
      { key: string; label: string; ordersCount: number; revenue: number }
    >();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      monthBuckets.set(key, { key, label, ordersCount: 0, revenue: 0 });
    }

    const productOrderCounts = new Map<number, { count: number; revenue: number }>();

    for (const o of allOrders) {
      if (o.status === 'Pending') pendingOrders++;
      else if (o.status === 'Confirmed') confirmedOrders++;
      else if (o.status === 'In Progress') inProgressOrders++;
      else if (o.status === 'Completed') completedOrders++;
      else if (o.status === 'Cancelled') cancelledOrders++;

      const isRev = o.status !== 'Cancelled' && o.paidAmount > 0;
      if (isRev) {
        totalRevenue += o.paidAmount;
      }

      const dt = new Date(o.createdAt);
      const bucketKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const bucket = monthBuckets.get(bucketKey);
      if (bucket) {
        bucket.ordersCount += 1;
        if (isRev) bucket.revenue += o.paidAmount;
      }

      if (o.productId) {
        const cur = productOrderCounts.get(o.productId) ?? { count: 0, revenue: 0 };
        cur.count += 1;
        if (isRev) cur.revenue += o.paidAmount;
        productOrderCounts.set(o.productId, cur);
      }
    }

    const settings = await getOrCreateWebsiteSettings();
    const rate = settings.usdToInrRate > 0 ? settings.usdToInrRate : 85;

    const popularProducts = allProducts
      .map((p) => {
        const statsForP = productOrderCounts.get(p.id) ?? { count: 0, revenue: 0 };
        const priceInr =
          p.baseCurrency === 'USD' && p.discountedPriceUsd > 0
            ? Math.round(p.discountedPriceUsd * rate)
            : p.discountedPrice;
        const priceUsd =
          p.baseCurrency === 'USD' && p.discountedPriceUsd > 0
            ? Math.round(p.discountedPriceUsd * 100) / 100
            : Math.round((p.discountedPrice / rate) * 100) / 100;
        return {
          id: p.id,
          title: p.title,
          category: p.category,
          price: priceInr,
          priceUsd,
          imageUrl: p.imageUrl,
          orderCount: statsForP.count,
          revenue: statsForP.revenue,
          isFeatured: p.isFeatured,
        };
      })
      .sort((a, b) => b.orderCount - a.orderCount || Number(b.isFeatured) - Number(a.isFeatured))
      .slice(0, 5);

    const latestCustomers = recentCustomersRaw.map((u) => {
      const { passwordHash: _ph, ...safe } = u;
      return safe;
    });

    return {
      totalProducts: prodCount?.count ?? 0,
      totalOrders: allOrders.length,
      totalCustomers: custCount?.count ?? 0,
      pendingOrders,
      confirmedOrders,
      inProgressOrders,
      completedOrders,
      cancelledOrders,
      totalRevenue,
      recentOrders: allOrders.slice(0, 8),
      monthlyAnalytics: Array.from(monthBuckets.values()),
      latestCustomers,
      popularProducts,
    };
  } catch (error) {
    throw dbError('Failed to calculate dashboard stats:', error);
  }
}

export async function getActiveBanners() {
  try {
    return await db
      .select()
      .from(banners)
      .where(eq(banners.isActive, true))
      .orderBy(desc(banners.id));
  } catch (error) {
    throw dbError('Failed to fetch active banners:', error);
  }
}

export async function getAllBannersAdmin() {
  try {
    return await db.select().from(banners).orderBy(desc(banners.id));
  } catch (error) {
    throw dbError('Failed to fetch banners:', error);
  }
}

export async function getBannerById(id: number) {
  try {
    const res = await db.select().from(banners).where(eq(banners.id, id)).limit(1);
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to fetch banner by id:', error);
  }
}

export async function createBanner(input: typeof banners.$inferInsert) {
  try {
    const res = await db.insert(banners).values(input).returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to create banner:', error);
  }
}

export async function updateBanner(id: number, input: Partial<typeof banners.$inferInsert>) {
  try {
    const res = await db.update(banners).set(input).where(eq(banners.id, id)).returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to update banner:', error);
  }
}

export async function deleteBanner(id: number) {
  try {
    const res = await db.delete(banners).where(eq(banners.id, id)).returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to delete banner:', error);
  }
}

export async function getAllMonthlyOffers() {
  try {
    return await db.select().from(monthlyOffers).orderBy(desc(monthlyOffers.id));
  } catch (error) {
    throw dbError('Failed to fetch monthly offers:', error);
  }
}

export async function createMonthlyOffer(input: typeof monthlyOffers.$inferInsert) {
  try {
    const res = await db.insert(monthlyOffers).values(input).returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to create monthly offer:', error);
  }
}

export async function updateMonthlyOffer(
  id: number,
  input: Partial<typeof monthlyOffers.$inferInsert>
) {
  try {
    const res = await db
      .update(monthlyOffers)
      .set(input)
      .where(eq(monthlyOffers.id, id))
      .returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to update monthly offer:', error);
  }
}

export async function deleteMonthlyOffer(id: number) {
  try {
    const res = await db.delete(monthlyOffers).where(eq(monthlyOffers.id, id)).returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to delete monthly offer:', error);
  }
}

export async function getCustomersAdmin(search?: string) {
  try {
    const allUsers =
      search && search.trim()
        ? await db
            .select()
            .from(users)
            .where(
              and(
                eq(users.role, 'customer'),
                or(
                  ilike(users.fullName, `%${search.trim()}%`),
                  ilike(users.email, `%${search.trim()}%`),
                  ilike(users.mobileNumber, `%${search.trim()}%`)
                )
              )
            )
            .orderBy(desc(users.createdAt))
        : await db
            .select()
            .from(users)
            .where(eq(users.role, 'customer'))
            .orderBy(desc(users.createdAt));

    const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
    const ordersByUser = new Map<number, typeof allOrders>();
    for (const o of allOrders) {
      if (o.userId) {
        const list = ordersByUser.get(o.userId) ?? [];
        list.push(o);
        ordersByUser.set(o.userId, list);
      }
    }

    return allUsers.map((u) => {
      const { passwordHash: _ph, ...safeUser } = u;
      return {
        ...safeUser,
        orders: ordersByUser.get(u.id) ?? [],
      };
    });
  } catch (error) {
    throw dbError('Failed to fetch customers:', error);
  }
}

export async function toggleCustomerBlocked(id: number, isBlocked: boolean) {
  try {
    const res = await db
      .update(users)
      .set({ isBlocked, updatedAt: new Date() })
      .where(and(eq(users.id, id), eq(users.role, 'customer')))
      .returning();
    return res[0] ?? null;
  } catch (error) {
    throw dbError('Failed to update customer block status:', error);
  }
}

export async function updateWebsiteSettings(
  data: Partial<{
    siteName: string;
    logoUrl: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    whatsappNumber: string;
    contactEmail: string;
    contactPhone: string;
    contactAddress: string;
    heroHeadline: string;
    heroSubtitle: string;
    heroVideoUrl: string;
    heroVideoFileName: string;
    heroVideoSize: number;
    heroMobileVideoUrl: string;
    heroMobileVideoFileName: string;
    heroMobileVideoSize: number;
    heroPosterUrl: string;
    heroVideoAutoplay: boolean;
    heroVideoLoop: boolean;
    heroVideoMuted: boolean;
    showPromoBanner: boolean;
    showVideoBanner: boolean;
    showFeaturedSection: boolean;
    showMonthlyOffersSection: boolean;
    showTestimonialsSection: boolean;
    footerDescription: string;
    socialLinks: SocialLinks;
    usdToInrRate: number;
    exchangeRateSource: string;
    exchangeRateUpdatedAt: Date | null;
    adminName: string;
    adminEmail: string;
    adminPasswordHash: string;
  }>
) {
  try {
    const current = await getOrCreateWebsiteSettings();
    const res = await db
      .update(websiteSettings)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(websiteSettings.id, current.id))
      .returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to update website settings:', error);
  }
}

export async function isUploadUrlReferenced(url: string): Promise<boolean> {
  const target = url.trim();
  if (!target.startsWith('/uploads/')) return false;
  try {
    const [prodHit, bannerHit, catHit, offerHit, settingsHit] = await Promise.all([
      db
        .select({ id: products.id })
        .from(products)
        .where(
          or(
            eq(products.imageUrl, target),
            eq(products.demoVideoUrl, target),
            eq(products.demoVideoPosterUrl, target)
          )
        )
        .limit(1),
      db
        .select({ id: banners.id })
        .from(banners)
        .where(
          or(
            eq(banners.imageUrl, target),
            eq(banners.tabletImageUrl, target),
            eq(banners.mobileImageUrl, target)
          )
        )
        .limit(1),
      db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.imageUrl, target))
        .limit(1),
      db
        .select({ id: monthlyOffers.id })
        .from(monthlyOffers)
        .where(eq(monthlyOffers.bannerImageUrl, target))
        .limit(1),
      db
        .select({ id: websiteSettings.id })
        .from(websiteSettings)
        .where(
          or(
            eq(websiteSettings.logoUrl, target),
            eq(websiteSettings.heroVideoUrl, target),
            eq(websiteSettings.heroMobileVideoUrl, target),
            eq(websiteSettings.heroPosterUrl, target)
          )
        )
        .limit(1),
    ]);
    return (
      prodHit.length > 0 ||
      bannerHit.length > 0 ||
      catHit.length > 0 ||
      offerHit.length > 0 ||
      settingsHit.length > 0
    );
  } catch {
    // Fail safe: keep file on disk if reference check fails
    return true;
  }
}

export async function createContactMessage(input: typeof contactMessages.$inferInsert) {
  try {
    const res = await db.insert(contactMessages).values(input).returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to save contact message:', error);
  }
}

export async function getContactMessagesAdmin() {
  try {
    return await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt));
  } catch (error) {
    throw dbError('Failed to fetch contact messages:', error);
  }
}

export async function createCustomOrder(input: typeof customOrders.$inferInsert) {
  try {
    const res = await db.insert(customOrders).values(input).returning();
    return res[0];
  } catch (error) {
    throw dbError('Failed to create custom order:', error);
  }
}

