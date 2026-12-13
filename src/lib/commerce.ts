import type { CountryZoneConfig, CurrencyCode, Order, PaymentMethod, StoreSettings } from '../types/commerce';

export const SEVRANE_BRAND_IMAGES = {
  heroFlacon: '/src/assets/images/sevrane_hero_flacon_1796913690356.jpg',
  atelierCraft: '/src/assets/images/sevrane_atelier_craft_1796913691745.jpg',
  rawIngredients: '/src/assets/images/sevrane_raw_ingredients_1796913691031.jpg',
  packagingCoffer: '/src/assets/images/sevrane_packaging_coffer_1796913690793.jpg',
  discoverySet: '/src/assets/images/sevrane_discovery_set_1796913691572.jpg',
} as const;

export const CURRENCY_CONFIG: Record<
  CurrencyCode,
  { symbol: string; rateFromInr: number; label: string; decimals: number }
> = {
  INR: { symbol: '₹', rateFromInr: 1, label: 'Indian Rupee (INR)', decimals: 0 },
  USD: { symbol: '$', rateFromInr: 0.0119, label: 'US Dollar (USD)', decimals: 2 },
  EUR: { symbol: '€', rateFromInr: 0.011, label: 'Euro (EUR)', decimals: 2 },
  GBP: { symbol: '£', rateFromInr: 0.0094, label: 'British Pound (GBP)', decimals: 2 },
};

export const DEFAULT_COUNTRIES: CountryZoneConfig[] = [
  {
    code: 'IN',
    name: 'India',
    currency: 'INR',
    verifiedForLaunch: true,
    allowedGateways: ['razorpay', 'stripe'],
    shippingZone: 'Domestic Atelier Courier (BlueDart Air)',
    shippingFeeInr: 0,
    freeShippingThresholdInr: 6000,
    taxRatePercent: 18,
    taxLabel: 'GST (18% included)',
    dutiesNotice: 'No import duties. Dispatched directly from Mumbai Atelier.',
    deliveryEstimate: '2–4 business days',
    returnPolicyDays: 14,
    postalFormatHint: '6-digit PIN code (e.g. 400001)',
  },
  {
    code: 'US',
    name: 'United States',
    currency: 'USD',
    verifiedForLaunch: true,
    allowedGateways: ['stripe'],
    shippingZone: 'North America Express (DHL Hazardous Fragrance Class)',
    shippingFeeInr: 2400,
    freeShippingThresholdInr: 20000,
    taxRatePercent: 0,
    taxLabel: 'Estimated Sales Tax at customs',
    dutiesNotice: 'Section 321 de minimis up to $800; shipments above $800 subject to US CBP duties.',
    deliveryEstimate: '4–7 business days',
    returnPolicyDays: 14,
    postalFormatHint: '5-digit ZIP (e.g. 10012)',
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    currency: 'GBP',
    verifiedForLaunch: true,
    allowedGateways: ['stripe'],
    shippingZone: 'UK & Crown Priority (DHL Express)',
    shippingFeeInr: 2200,
    freeShippingThresholdInr: 18000,
    taxRatePercent: 20,
    taxLabel: 'UK VAT (20%)',
    dutiesNotice: 'Delivered Duty Unpaid above £135 unless DDP clearance is selected.',
    deliveryEstimate: '4–6 business days',
    returnPolicyDays: 14,
    postalFormatHint: 'UK Postcode (e.g. SW1A 1AA)',
  },
  {
    code: 'FR',
    name: 'France',
    currency: 'EUR',
    verifiedForLaunch: true,
    allowedGateways: ['stripe'],
    shippingZone: 'European Union Priority (DHL Express)',
    shippingFeeInr: 2200,
    freeShippingThresholdInr: 18000,
    taxRatePercent: 20,
    taxLabel: 'EU TVA (20%)',
    dutiesNotice: 'EU customs clearance required; perfume alcohol compliance DG-IATA verified.',
    deliveryEstimate: '4–7 business days',
    returnPolicyDays: 14,
    postalFormatHint: '5-digit Code Postal (e.g. 75001)',
  },
  {
    code: 'DE',
    name: 'Germany',
    currency: 'EUR',
    verifiedForLaunch: true,
    allowedGateways: ['stripe'],
    shippingZone: 'European Union Priority (DHL Express)',
    shippingFeeInr: 2200,
    freeShippingThresholdInr: 18000,
    taxRatePercent: 19,
    taxLabel: 'MwSt (19%)',
    dutiesNotice: 'EU customs clearance required; VAT collected at checkout or border.',
    deliveryEstimate: '4–7 business days',
    returnPolicyDays: 14,
    postalFormatHint: '5-digit Postleitzahl (e.g. 10115)',
  },
  {
    code: 'AE',
    name: 'United Arab Emirates',
    currency: 'USD',
    verifiedForLaunch: false,
    allowedGateways: [],
    shippingZone: 'GCC Courier (Compliance Verification Pending)',
    shippingFeeInr: 2500,
    freeShippingThresholdInr: 22000,
    taxRatePercent: 5,
    taxLabel: 'UAE VAT (5%)',
    dutiesNotice: 'Inactive pending ESMA fragrance registration & local payment clearance.',
    deliveryEstimate: 'Pending launch verification',
    returnPolicyDays: 0,
    postalFormatHint: 'Emirate / PO Box',
  },
];

export const DEFAULT_STORE_SETTINGS: Omit<StoreSettings, 'updatedAt'> = {
  id: 'commerce',
  codEnabled: false,
  currencies: {
    INR: { symbol: '₹', rateFromInr: 1, label: 'Indian Rupee' },
    USD: { symbol: '$', rateFromInr: 0.0119, label: 'US Dollar' },
    EUR: { symbol: '€', rateFromInr: 0.011, label: 'Euro' },
    GBP: { symbol: '£', rateFromInr: 0.0094, label: 'British Pound' },
  },
  countries: DEFAULT_COUNTRIES,
  seo: {
    siteTitle: 'SEVRANE — Ultra-Luxury Haute Parfumerie',
    metaDescription:
      'Extraits de parfum crafted with Mysore sandalwood, aged oud, and Kashmiri saffron. Worldwide insured delivery.',
    canonicalUrl: 'https://sevrane.com',
  },
  backupSchedule: {
    frequency: 'daily',
    retentionDays: 30,
  },
};

export function convertFromInr(
  amountInr: number,
  currency: CurrencyCode,
  currencies = DEFAULT_STORE_SETTINGS.currencies
): number {
  const rate = currencies[currency]?.rateFromInr ?? CURRENCY_CONFIG[currency].rateFromInr;
  const converted = amountInr * rate;
  if (currency === 'INR') {
    return Math.round(converted);
  }
  return Math.round(converted * 100) / 100;
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const cfg = CURRENCY_CONFIG[currency];
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: cfg.decimals,
    maximumFractionDigits: cfg.decimals,
  }).format(amount);
}

export function formatInrInCurrency(
  amountInr: number,
  currency: CurrencyCode,
  currencies = DEFAULT_STORE_SETTINGS.currencies
): string {
  return formatMoney(convertFromInr(amountInr, currency, currencies), currency);
}

export function isPaymentMethodAllowed(method: string): method is PaymentMethod {
  return method === 'razorpay' || method === 'stripe';
}

export function assertOnlinePaymentOnly(method: string): PaymentMethod {
  const normalized = String(method || '').toLowerCase().trim();
  if (normalized === 'cod' || normalized === 'cash' || normalized === 'offline' || normalized === 'bank_transfer') {
    throw new Error('Cash on Delivery and offline transfers are permanently disabled for SEVRANE.');
  }
  if (!isPaymentMethodAllowed(normalized)) {
    throw new Error(`Unsupported payment gateway "${method}". Only Razorpay and Stripe online payments are permitted.`);
  }
  return normalized;
}

export function calculateOrderTotals(params: {
  subtotalInr: number;
  discountInr: number;
  country: CountryZoneConfig;
  currency: CurrencyCode;
  currencies?: StoreSettings['currencies'];
}) {
  const currencies = params.currencies || DEFAULT_STORE_SETTINGS.currencies;
  const discountedInr = Math.max(0, params.subtotalInr - params.discountInr);
  const shippingInr =
    discountedInr >= params.country.freeShippingThresholdInr ? 0 : params.country.shippingFeeInr;
  // India GST is tax-inclusive in MRP; international regions calculate VAT/tax on net merchandise value
  const taxInr =
    params.country.code === 'IN'
      ? 0
      : Math.round((discountedInr * params.country.taxRatePercent) / 100);
  const totalInr = discountedInr + shippingInr + taxInr;

  return {
    subtotal: convertFromInr(params.subtotalInr, params.currency, currencies),
    discountAmount: convertFromInr(params.discountInr, params.currency, currencies),
    shippingAmount: convertFromInr(shippingInr, params.currency, currencies),
    taxAmount: convertFromInr(taxInr, params.currency, currencies),
    totalAmount: convertFromInr(totalInr, params.currency, currencies),
    totalInr,
  };
}

export function validateProductPricePositioning(priceInr: number): boolean {
  return Number.isFinite(priceInr) && priceInr >= 6000 && priceInr <= 25000;
}

export function generateInvoiceHtml(order: Order): string {
  const escapeHtml = (str: string) =>
    str
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');

  const rows = order.items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #e5e0d8;">${escapeHtml(item.name)} (${escapeHtml(item.variantLabel)})</td>
        <td style="padding:10px 0;border-bottom:1px solid #e5e0d8;text-align:right;">${item.quantity}</td>
        <td style="padding:10px 0;border-bottom:1px solid #e5e0d8;text-align:right;">${formatMoney(item.unitPriceDisplay, order.currency)}</td>
        <td style="padding:10px 0;border-bottom:1px solid #e5e0d8;text-align:right;">${formatMoney(item.unitPriceDisplay * item.quantity, order.currency)}</td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>SEVRANE Tax Invoice ${escapeHtml(order.invoiceNumber || order.orderNumber)}</title>
</head>
<body style="font-family:Georgia,serif;color:#141413;max-width:760px;margin:40px auto;padding:24px;">
  <div style="display:flex;justify-content:space-between;border-bottom:2px solid #141413;padding-bottom:16px;">
    <div>
      <h1 style="margin:0;letter-spacing:0.18em;font-size:24px;">SEVRANE</h1>
      <p style="margin:4px 0 0;font-size:12px;color:#5f5b55;">Haute Parfumerie · Mumbai &amp; Paris</p>
    </div>
    <div style="text-align:right;font-size:12px;">
      <div><strong>Invoice:</strong> ${escapeHtml(order.invoiceNumber || `INV-${order.orderNumber}`)}</div>
      <div><strong>Order:</strong> ${escapeHtml(order.orderNumber)}</div>
      <div><strong>Payment:</strong> ${escapeHtml(order.paymentMethod.toUpperCase())} (${escapeHtml(order.paymentStatus)})</div>
    </div>
  </div>
  <div style="margin:24px 0;font-size:13px;line-height:1.6;">
    <strong>Billed &amp; Shipped To:</strong><br/>
    ${escapeHtml(order.customerName)} (${escapeHtml(order.customerEmail)})<br/>
    ${escapeHtml(order.shippingAddress.line1)}${order.shippingAddress.line2 ? `, ${escapeHtml(order.shippingAddress.line2)}` : ''}<br/>
    ${escapeHtml(order.shippingAddress.city)}, ${escapeHtml(order.shippingAddress.stateOrRegion)} ${escapeHtml(order.shippingAddress.postalCode)}, ${escapeHtml(order.shippingAddress.countryCode)}
  </div>
  <table style="width:100%;border-collapse:collapse;font-size:13px;">
    <thead>
      <tr style="border-bottom:1px solid #141413;text-align:left;">
        <th style="padding:8px 0;">Fragrance</th>
        <th style="padding:8px 0;text-align:right;">Qty</th>
        <th style="padding:8px 0;text-align:right;">Unit</th>
        <th style="padding:8px 0;text-align:right;">Line Total</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div style="margin-top:24px;margin-left:auto;max-width:280px;font-size:13px;line-height:1.8;">
    <div style="display:flex;justify-content:space-between;"><span>Subtotal</span><span>${formatMoney(order.subtotal, order.currency)}</span></div>
    <div style="display:flex;justify-content:space-between;"><span>Discount</span><span>-${formatMoney(order.discountAmount, order.currency)}</span></div>
    <div style="display:flex;justify-content:space-between;"><span>Insured Courier</span><span>${formatMoney(order.shippingAmount, order.currency)}</span></div>
    <div style="display:flex;justify-content:space-between;"><span>Taxes / VAT</span><span>${formatMoney(order.taxAmount, order.currency)}</span></div>
    <div style="display:flex;justify-content:space-between;border-top:1px solid #141413;padding-top:8px;font-weight:bold;"><span>Total Paid</span><span>${formatMoney(order.totalAmount, order.currency)}</span></div>
  </div>
</body>
</html>`;
}
