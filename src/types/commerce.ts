export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export type PaymentMethod = 'razorpay' | 'stripe';

export type PaymentStatus =
  | 'pending_verification'
  | 'authorized'
  | 'paid'
  | 'failed'
  | 'refunded'
  | 'partially_refunded';

export type FulfilmentStatus =
  | 'new'
  | 'pending'
  | 'processing'
  | 'ready_to_ship'
  | 'shipped'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled'
  | 'returned';

export type ConcentrationType =
  | 'Extrait de Parfum'
  | 'Eau de Parfum'
  | 'Attar Oil'
  | 'Discovery Coffret';

export interface ProductVariant {
  skuId: string;
  label: string; // e.g., "50 ml", "100 ml", "12 ml Extrait"
  volumeMl: number;
  priceInr: number;
  stock: number;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  categoryId: string;
  categoryName: string;
  concentration: ConcentrationType;
  olfactoryFamily: string;
  notesTop: string;
  notesHeart: string;
  notesBase: string;
  description: string;
  story?: string;
  variants: ProductVariant[];
  basePriceInr: number;
  images: string[];
  published: boolean;
  featured: boolean;
  limitedEdition: boolean;
  seoTitle?: string;
  seoDescription?: string;
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  active: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface InventoryRecord {
  skuId: string;
  productId: string;
  productName: string;
  variantLabel: string;
  stock: number;
  reserved: number;
  lowStockThreshold: number;
  batchCode: string;
  updatedAt: unknown;
}

export interface CartItem {
  productId: string;
  skuId: string;
  name: string;
  variantLabel: string;
  unitPriceInr: number;
  quantity: number;
  image: string;
}

export interface Address {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  stateOrRegion: string;
  postalCode: string;
  countryCode: string;
}

export interface OrderItemSnapshot {
  productId: string;
  skuId: string;
  name: string;
  variantLabel: string;
  quantity: number;
  unitPriceInr: number;
  unitPriceDisplay: number;
  image: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerEmail: string;
  customerName: string;
  isGuest: boolean;
  items: OrderItemSnapshot[];
  currency: CurrencyCode;
  subtotal: number;
  taxAmount: number;
  shippingAmount: number;
  discountAmount: number;
  totalAmount: number;
  couponCode?: string;
  shippingAddress: Address;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  fulfilmentStatus: FulfilmentStatus;
  paymentReference?: string;
  trackingNumber?: string;
  invoiceNumber?: string;
  notes?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  userId: string;
  gateway: PaymentMethod;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  idempotencyKey: string;
  amount: number;
  currency: CurrencyCode;
  status: 'created' | 'verified' | 'failed' | 'reconciled' | 'refunded';
  signatureVerified: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface RefundRecord {
  id: string;
  orderId: string;
  paymentId: string;
  userId: string;
  amount: number;
  currency: CurrencyCode;
  reason: string;
  status: 'requested' | 'approved' | 'processed' | 'rejected';
  gatewayRefundId?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ShipmentRecord {
  id: string;
  orderId: string;
  userId: string;
  carrier: string;
  trackingNumber: string;
  trackingUrl?: string;
  status: 'label_created' | 'ready_to_ship' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'exception';
  estimatedDelivery?: string;
  customsValue?: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed_inr';
  value: number;
  minOrderInr: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
  expiresAt?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ContentBlock {
  id: string;
  sectionKey: string;
  title: string;
  subtitle?: string;
  body?: string;
  ctaLabel?: string;
  imageUrl?: string;
  published: boolean;
  updatedAt: unknown;
}

export interface JournalEntry {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  category: string;
  coverImage?: string;
  published: boolean;
  publishedAt: unknown;
  updatedAt: unknown;
}

export interface CustomerNotification {
  id: string;
  userId: string;
  type: 'order' | 'payment' | 'shipping' | 'refund' | 'account';
  title: string;
  message: string;
  read: boolean;
  orderId?: string;
  createdAt: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt: unknown;
}

export interface CountryZoneConfig {
  code: string;
  name: string;
  currency: CurrencyCode;
  verifiedForLaunch: boolean;
  allowedGateways: PaymentMethod[];
  shippingZone: string;
  shippingFeeInr: number;
  freeShippingThresholdInr: number;
  taxRatePercent: number;
  taxLabel: string;
  dutiesNotice: string;
  deliveryEstimate: string;
  returnPolicyDays: number;
  postalFormatHint: string;
}

export interface StoreSettings {
  id: string;
  codEnabled: false;
  currencies: Record<CurrencyCode, { symbol: string; rateFromInr: number; label: string }>;
  countries: CountryZoneConfig[];
  seo?: {
    siteTitle: string;
    metaDescription: string;
    canonicalUrl: string;
  };
  backupSchedule?: {
    frequency: 'daily' | 'weekly';
    retentionDays: number;
    lastVerifiedAt?: string;
  };
  updatedAt: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  preferredCurrency: CurrencyCode;
  preferredCountry: string;
  defaultAddress?: Address;
  deletionRequested: boolean;
  deletionRequestedAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface MediaAsset {
  id: string;
  name: string;
  url: string;
  storagePath?: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  createdAt: unknown;
}

export interface IntegrationHealth {
  firebaseAuth: { configured: boolean; mode: string };
  firestore: { configured: boolean; databaseId: string };
  firebaseStorage: { configured: boolean; bucket: string };
  appCheck: { configured: boolean; status: string };
  razorpay: { configured: boolean; mode: 'sandbox' | 'live' | 'unconfigured' };
  stripe: { configured: boolean; mode: 'sandbox' | 'live' | 'unconfigured' };
  transactionalEmail: { configured: boolean; provider: string };
  adminTwoFactor: { configured: boolean; mode: string };
}
