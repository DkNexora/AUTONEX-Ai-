import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull().default(''),
  mobileNumber: text('mobile_number').notNull().default(''),
  whatsappNumber: text('whatsapp_number').notNull().default(''),
  fullAddress: text('full_address').notNull().default(''),
  city: text('city').notNull().default(''),
  state: text('state').notNull().default(''),
  pinCode: text('pin_code').notNull().default(''),
  role: text('role').notNull().default('customer'), // 'customer' | 'admin'
  isBlocked: boolean('is_blocked').notNull().default(false),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sessions = pgTable('sessions', {
  id: serial('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').notNull().default('customer'), // 'customer' | 'admin'
  email: text('email').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: serial('id').primaryKey(),
  email: text('email').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  scope: text('scope').notNull().default('customer'), // 'customer' | 'admin'
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  category: text('category').notNull(), // 'n8n_workflows' | 'website_development' | 'applications' | 'presentations'
  description: text('description').notNull(),
  baseCurrency: text('base_currency').notNull().default('INR'), // 'USD' | 'INR'
  originalPrice: integer('original_price').notNull(),
  discountedPrice: integer('discounted_price').notNull(),
  originalPriceUsd: doublePrecision('original_price_usd').notNull().default(0),
  discountedPriceUsd: doublePrecision('discounted_price_usd').notNull().default(0),
  discountPercentage: integer('discount_percentage').notNull().default(0),
  imageUrl: text('image_url').notNull(),
  demoVideoUrl: text('demo_video_url').notNull().default(''),
  demoVideoPosterUrl: text('demo_video_poster_url').notNull().default(''),
  demoVideoFileName: text('demo_video_file_name').notNull().default(''),
  demoVideoSize: integer('demo_video_size').notNull().default(0),
  demoPreviewUrl: text('demo_preview_url').notNull().default(''),
  features: jsonb('features').$type<string[]>().notNull().default([]),
  slideCount: integer('slide_count'),
  deliveryTime: text('delivery_time').notNull().default('Instant / 24h'),
  isActive: boolean('is_active').notNull().default(true),
  isFeatured: boolean('is_featured').notNull().default(false),
  isNewArrival: boolean('is_new_arrival').notNull().default(false),
  isBestSeller: boolean('is_best_seller').notNull().default(false),
  offerStartDate: text('offer_start_date').notNull().default(''),
  offerEndDate: text('offer_end_date').notNull().default(''),
  offerStartTime: text('offer_start_time').notNull().default('00:00'),
  offerEndTime: text('offer_end_time').notNull().default('23:59'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  displayOrder: integer('display_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  productTitle: text('product_title').notNull(),
  productCategory: text('product_category').notNull(),
  productPrice: integer('product_price').notNull(),
  productPriceInr: integer('product_price_inr').notNull().default(0),
  productPriceUsd: doublePrecision('product_price_usd').notNull().default(0),
  exchangeRateUsed: doublePrecision('exchange_rate_used').notNull().default(0),
  paidAmount: integer('paid_amount').notNull().default(0),
  fullName: text('full_name').notNull(),
  mobileNumber: text('mobile_number').notNull(),
  whatsappNumber: text('whatsapp_number').notNull(),
  email: text('email').notNull().default(''),
  fullAddress: text('full_address').notNull().default(''),
  city: text('city').notNull().default(''),
  state: text('state').notNull().default(''),
  pinCode: text('pin_code').notNull().default(''),
  additionalRequirements: text('additional_requirements').notNull().default(''),
  status: text('status').notNull().default('Pending'), // 'Pending' | 'Confirmed' | 'In Progress' | 'Completed' | 'Cancelled'
  adminNotes: text('admin_notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const banners = pgTable('banners', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  imageUrl: text('image_url').notNull(),
  tabletImageUrl: text('tablet_image_url').notNull().default(''),
  mobileImageUrl: text('mobile_image_url').notNull().default(''),
  buttonText: text('button_text').notNull().default('Explore Offers'),
  buttonLink: text('button_link').notNull().default('/products'),
  displayDuration: integer('display_duration').notNull().default(6),
  startDate: text('start_date').notNull().default(''),
  endDate: text('end_date').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  bannerType: text('banner_type').notNull().default('promotional'), // 'hero' | 'desktop_full' | 'tablet' | 'mobile' | 'mobile_full' | 'promotional' | 'monthly_offer'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const monthlyOffers = pgTable('monthly_offers', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  discountPercentage: integer('discount_percentage').notNull().default(0),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  startTime: text('start_time').notNull().default('00:00'),
  endTime: text('end_time').notNull().default('23:59'),
  bannerImageUrl: text('banner_image_url').notNull().default(''),
  targetCategory: text('target_category').notNull().default('all'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export interface SocialLinks {
  twitter?: string;
  linkedin?: string;
  github?: string;
  youtube?: string;
  instagram?: string;
}

export const websiteSettings = pgTable('website_settings', {
  id: serial('id').primaryKey(),
  siteName: text('site_name').notNull().default('AUTONEX AI'),
  logoUrl: text('logo_url').notNull().default(''),
  primaryColor: text('primary_color').notNull().default('#2563EB'),
  secondaryColor: text('secondary_color').notNull().default('#7C3AED'),
  accentColor: text('accent_color').notNull().default('#06B6D4'),
  whatsappNumber: text('whatsapp_number').notNull().default('918908390970'),
  contactEmail: text('contact_email').notNull().default('support@autonexai.com'),
  contactPhone: text('contact_phone').notNull().default('+91 8908390970'),
  contactAddress: text('contact_address').notNull().default('Bengaluru, Karnataka, India'),
  heroHeadline: text('hero_headline').notNull().default('Automate Your Future With AUTONEX AI'),
  heroSubtitle: text('hero_subtitle')
    .notNull()
    .default('Discover Premium n8n Workflows, Websites, Applications and Professional Presentations.'),
  heroVideoUrl: text('hero_video_url').notNull().default(''),
  heroVideoFileName: text('hero_video_file_name').notNull().default(''),
  heroVideoSize: integer('hero_video_size').notNull().default(0),
  heroMobileVideoUrl: text('hero_mobile_video_url').notNull().default(''),
  heroMobileVideoFileName: text('hero_mobile_video_file_name').notNull().default(''),
  heroMobileVideoSize: integer('hero_mobile_video_size').notNull().default(0),
  heroPosterUrl: text('hero_poster_url')
    .notNull()
    .default('/src/assets/images/hero_automation_banner_1796212537207.jpg'),
  heroVideoAutoplay: boolean('hero_video_autoplay').notNull().default(true),
  heroVideoLoop: boolean('hero_video_loop').notNull().default(true),
  heroVideoMuted: boolean('hero_video_muted').notNull().default(true),
  showPromoBanner: boolean('show_promo_banner').notNull().default(true),
  showVideoBanner: boolean('show_video_banner').notNull().default(true),
  showFeaturedSection: boolean('show_featured_section').notNull().default(true),
  showMonthlyOffersSection: boolean('show_monthly_offers_section').notNull().default(true),
  showTestimonialsSection: boolean('show_testimonials_section').notNull().default(true),
  footerDescription: text('footer_description')
    .notNull()
    .default(
      'AUTONEX AI delivers production-grade n8n automation workflows, modern websites, mobile & web applications, and executive presentation decks.'
    ),
  socialLinks: jsonb('social_links').$type<SocialLinks>().notNull().default({}),
  usdToInrRate: doublePrecision('usd_to_inr_rate').notNull().default(85),
  exchangeRateSource: text('exchange_rate_source').notNull().default('auto'), // 'auto' | 'manual'
  exchangeRateUpdatedAt: timestamp('exchange_rate_updated_at'),
  adminName: text('admin_name').notNull().default('AUTONEX AI Administrator'),
  adminEmail: text('admin_email').notNull().default('deepakdas2357937738@gmail.com'),
  adminPasswordHash: text('admin_password_hash').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  mobile: text('mobile').notNull().default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customOrders = pgTable('custom_orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  category: text('category').notNull(), // 'N8N Workflow' | 'Website Development' | 'Apps Development' | 'Presentation / PPT'
  companyName: text('company_name').notNull(),
  projectRequirements: text('project_requirements').notNull(),
  neededFeatures: text('needed_features').notNull(),
  budget: text('budget').notNull(),
  mobileNumber: text('mobile_number').notNull(),
  whatsappNumber: text('whatsapp_number').notNull(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  orders: many(orders),
}));

export const productsRelations = relations(products, ({ many }) => ({
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one }) => ({
  customer: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  product: one(products, {
    fields: [orders.productId],
    references: [products.id],
  }),
}));
