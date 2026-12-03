import { formatSafeDbError, pool } from './index.ts';

let schemaBootstrapped = false;

const REQUIRED_TABLES = [
  'users',
  'sessions',
  'password_reset_tokens',
  'products',
  'categories',
  'orders',
  'banners',
  'monthly_offers',
  'website_settings',
  'contact_messages',
  'custom_orders',
];

/**
 * Ensures PostgreSQL tables defined in schema.ts exist on fresh database deployments.
 * Checks table presence first so restricted runtime DB users do not run unnecessary DDL,
 * and uses idempotent CREATE TABLE IF NOT EXISTS on fresh databases.
 */
export async function ensureSchemaInitialized(): Promise<void> {
  if (schemaBootstrapped) return;

  try {
    const existingRes = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
    );
    const existing = new Set(existingRes.rows.map((r) => r.table_name));
    if (REQUIRED_TABLES.every((t) => existing.has(t))) {
      schemaBootstrapped = true;
      return;
    }

    await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      uid TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      full_name TEXT NOT NULL DEFAULT '',
      mobile_number TEXT NOT NULL DEFAULT '',
      whatsapp_number TEXT NOT NULL DEFAULT '',
      full_address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      pin_code TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'customer',
      is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
      must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id SERIAL PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'customer',
      email TEXT NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      scope TEXT NOT NULL DEFAULT 'customer',
      expires_at TIMESTAMP NOT NULL,
      used_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS products (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      base_currency TEXT NOT NULL DEFAULT 'INR',
      original_price INTEGER NOT NULL,
      discounted_price INTEGER NOT NULL,
      original_price_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
      discounted_price_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
      discount_percentage INTEGER NOT NULL DEFAULT 0,
      image_url TEXT NOT NULL,
      demo_video_url TEXT NOT NULL DEFAULT '',
      demo_video_poster_url TEXT NOT NULL DEFAULT '',
      demo_video_file_name TEXT NOT NULL DEFAULT '',
      demo_video_size INTEGER NOT NULL DEFAULT 0,
      demo_preview_url TEXT NOT NULL DEFAULT '',
      features JSONB NOT NULL DEFAULT '[]'::jsonb,
      slide_count INTEGER,
      delivery_time TEXT NOT NULL DEFAULT 'Instant / 24h',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      is_featured BOOLEAN NOT NULL DEFAULT FALSE,
      is_new_arrival BOOLEAN NOT NULL DEFAULT FALSE,
      is_best_seller BOOLEAN NOT NULL DEFAULT FALSE,
      offer_start_date TEXT NOT NULL DEFAULT '',
      offer_end_date TEXT NOT NULL DEFAULT '',
      offer_start_time TEXT NOT NULL DEFAULT '00:00',
      offer_end_time TEXT NOT NULL DEFAULT '23:59',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS categories (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_title TEXT NOT NULL,
      product_category TEXT NOT NULL,
      product_price INTEGER NOT NULL,
      product_price_inr INTEGER NOT NULL DEFAULT 0,
      product_price_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
      exchange_rate_used DOUBLE PRECISION NOT NULL DEFAULT 0,
      paid_amount INTEGER NOT NULL DEFAULT 0,
      full_name TEXT NOT NULL,
      mobile_number TEXT NOT NULL,
      whatsapp_number TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      full_address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      pin_code TEXT NOT NULL DEFAULT '',
      additional_requirements TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS banners (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      tablet_image_url TEXT NOT NULL DEFAULT '',
      mobile_image_url TEXT NOT NULL DEFAULT '',
      button_text TEXT NOT NULL DEFAULT 'Explore Offers',
      button_link TEXT NOT NULL DEFAULT '/products',
      display_duration INTEGER NOT NULL DEFAULT 6,
      start_date TEXT NOT NULL DEFAULT '',
      end_date TEXT NOT NULL DEFAULT '',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      banner_type TEXT NOT NULL DEFAULT 'promotional',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS monthly_offers (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      discount_percentage INTEGER NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '00:00',
      end_time TEXT NOT NULL DEFAULT '23:59',
      banner_image_url TEXT NOT NULL DEFAULT '',
      target_category TEXT NOT NULL DEFAULT 'all',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS website_settings (
      id SERIAL PRIMARY KEY,
      site_name TEXT NOT NULL DEFAULT 'AUTONEX AI',
      logo_url TEXT NOT NULL DEFAULT '',
      primary_color TEXT NOT NULL DEFAULT '#2563EB',
      secondary_color TEXT NOT NULL DEFAULT '#7C3AED',
      accent_color TEXT NOT NULL DEFAULT '#06B6D4',
      whatsapp_number TEXT NOT NULL DEFAULT '918908390970',
      contact_email TEXT NOT NULL DEFAULT 'support@autonexai.com',
      contact_phone TEXT NOT NULL DEFAULT '+91 8908390970',
      contact_address TEXT NOT NULL DEFAULT 'Bengaluru, Karnataka, India',
      hero_headline TEXT NOT NULL DEFAULT 'Automate Your Future With AUTONEX AI',
      hero_subtitle TEXT NOT NULL DEFAULT 'Discover Premium n8n Workflows, Websites, Applications and Professional Presentations.',
      hero_video_url TEXT NOT NULL DEFAULT '',
      hero_video_file_name TEXT NOT NULL DEFAULT '',
      hero_video_size INTEGER NOT NULL DEFAULT 0,
      hero_mobile_video_url TEXT NOT NULL DEFAULT '',
      hero_mobile_video_file_name TEXT NOT NULL DEFAULT '',
      hero_mobile_video_size INTEGER NOT NULL DEFAULT 0,
      hero_poster_url TEXT NOT NULL DEFAULT '/src/assets/images/hero_automation_banner_1796212537207.jpg',
      hero_video_autoplay BOOLEAN NOT NULL DEFAULT TRUE,
      hero_video_loop BOOLEAN NOT NULL DEFAULT TRUE,
      hero_video_muted BOOLEAN NOT NULL DEFAULT TRUE,
      show_promo_banner BOOLEAN NOT NULL DEFAULT TRUE,
      show_video_banner BOOLEAN NOT NULL DEFAULT TRUE,
      show_featured_section BOOLEAN NOT NULL DEFAULT TRUE,
      show_monthly_offers_section BOOLEAN NOT NULL DEFAULT TRUE,
      show_testimonials_section BOOLEAN NOT NULL DEFAULT TRUE,
      footer_description TEXT NOT NULL DEFAULT 'AUTONEX AI delivers production-grade n8n automation workflows, modern websites, mobile & web applications, and executive presentation decks.',
      social_links JSONB NOT NULL DEFAULT '{}'::jsonb,
      usd_to_inr_rate DOUBLE PRECISION NOT NULL DEFAULT 85,
      exchange_rate_source TEXT NOT NULL DEFAULT 'auto',
      exchange_rate_updated_at TIMESTAMP,
      admin_name TEXT NOT NULL DEFAULT 'AUTONEX AI Administrator',
      admin_email TEXT NOT NULL DEFAULT 'deepakdas2357937738@gmail.com',
      admin_password_hash TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      mobile TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS custom_orders (
      id SERIAL PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      company_name TEXT NOT NULL,
      project_requirements TEXT NOT NULL,
      needed_features TEXT NOT NULL,
      budget TEXT NOT NULL,
      mobile_number TEXT NOT NULL,
      whatsapp_number TEXT NOT NULL,
      email TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

    schemaBootstrapped = true;
  } catch (error: unknown) {
    const diag = formatSafeDbError(error);
    console.error(`[DB Bootstrap] [${diag.code}] ${diag.reason}`);
    if (diag.isConnectivityError) {
      throw new Error('Database temporarily unavailable. Please try again.', { cause: error });
    }
    throw new Error(diag.reason || 'Failed to initialize database schema.', { cause: error });
  }
}
