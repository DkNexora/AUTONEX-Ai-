export type CategoryKey =
  | 'n8n_workflows'
  | 'website_development'
  | 'applications'
  | 'presentations';

export interface CategoryRecord {
  id: number;
  slug: string;
  name: string;
  description: string;
  imageUrl: string;
  displayOrder: number;
  isActive: boolean;
  firestoreId?: string;
}

export interface Product {
  id: number;
  slug: string;
  title: string;
  category: CategoryKey | string;
  categoryLabel?: string;
  description: string;
  baseCurrency?: 'USD' | 'INR' | string;
  originalPrice: number;
  discountedPrice: number;
  originalPriceUsd?: number;
  discountedPriceUsd?: number;
  originalPriceInr?: number;
  discountPercentage: number;
  effectivePrice?: number;
  effectivePriceInr?: number;
  effectivePriceUsd?: number;
  exchangeRate?: number;
  effectiveDiscount?: number;
  offerEndsAt?: string | null;
  activeOfferTitle?: string | null;
  imageUrl: string;
  imageUrls?: string[];
  thumbnailUrl?: string;
  demoVideoUrl: string;
  demoVideoPosterUrl?: string;
  demoVideoFileName?: string;
  demoVideoSize?: number;
  demoPreviewUrl: string;
  features: string[];
  slideCount: number | null;
  deliveryTime: string;
  isActive: boolean;
  isFeatured: boolean;
  isNewArrival: boolean;
  isBestSeller: boolean;
  offerStartDate: string;
  offerEndDate: string;
  offerStartTime: string;
  offerEndTime: string;
  createdAt?: string;
  firestoreId?: string;
}

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled';

export interface Order {
  id: number;
  orderNumber: string;
  userId: number | null;
  productId: number | null;
  productTitle: string;
  productCategory: string;
  productPrice: number;
  productPriceInr?: number;
  productPriceUsd?: number;
  exchangeRateUsed?: number;
  paidAmount: number;
  fullName: string;
  mobileNumber: string;
  whatsappNumber: string;
  email: string;
  fullAddress: string;
  city: string;
  state: string;
  pinCode: string;
  additionalRequirements: string;
  status: OrderStatus | string;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
  firestoreId?: string;
}

export interface Banner {
  id: number;
  title: string;
  subtitle: string;
  imageUrl: string;
  tabletImageUrl?: string;
  mobileImageUrl?: string;
  mediaType?: 'image' | 'video';
  mediaUrl?: string;
  mobileMediaUrl?: string;
  posterUrl?: string;
  autoplay?: boolean;
  muted?: boolean;
  loop?: boolean;
  displayOrder?: number;
  buttonText: string;
  buttonLink: string;
  displayDuration: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  bannerType: string;
  firestoreId?: string;
}

export interface MonthlyOffer {
  id: number;
  title: string;
  subtitle: string;
  discountPercentage: number;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  bannerImageUrl: string;
  targetCategory: string;
  isActive: boolean;
  windowActive?: boolean;
  endsAt?: string | null;
  firestoreId?: string;
}

export interface SocialLinks {
  twitter?: string;
  linkedin?: string;
  github?: string;
  youtube?: string;
  instagram?: string;
}

export interface WebsiteSettings {
  id: number;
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
  heroVideoFileName?: string;
  heroVideoSize?: number;
  heroMobileVideoUrl?: string;
  heroMobileVideoFileName?: string;
  heroMobileVideoSize?: number;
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
  exchangeRateSource: 'auto' | 'manual' | string;
  exchangeRateUpdatedAt?: string | null;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  mobileNumber: string;
  whatsappNumber: string;
  fullAddress: string;
  city: string;
  state: string;
  pinCode: string;
  role: 'customer' | 'admin' | string;
  isBlocked: boolean;
  mustChangePassword?: boolean;
  createdAt?: string;
}

export interface AdminCustomerRecord extends UserProfile {
  orders: Order[];
}

export interface AdminDashboardStats {
  totalProducts: number;
  totalOrders: number;
  totalCustomers: number;
  pendingOrders: number;
  confirmedOrders: number;
  inProgressOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalRevenue: number;
  recentOrders: Order[];
  monthlyAnalytics: Array<{
    key: string;
    label: string;
    ordersCount: number;
    revenue: number;
  }>;
  latestCustomers: UserProfile[];
  popularProducts: Array<{
    id: number;
    title: string;
    category: string;
    price: number;
    priceUsd?: number;
    imageUrl: string;
    thumbnailUrl?: string;
    orderCount: number;
    revenue: number;
    isFeatured: boolean;
  }>;
}

export interface ContactMessage {
  id: number;
  name: string;
  email: string;
  mobile: string;
  subject: string;
  message: string;
  createdAt: string;
  firestoreId?: string;
}
