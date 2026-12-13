import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  assertOnlinePaymentOnly,
  calculateOrderTotals,
  DEFAULT_COUNTRIES,
  generateInvoiceHtml,
  validateProductPricePositioning,
} from '../src/lib/commerce';
import {
  generateBase32Secret,
  generateTotpCode,
  signPayloadToken,
  verifyPayloadToken,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookHeader,
  verifyTotpCode,
} from '../src/lib/paymentCrypto';
import type { Order } from '../src/types/commerce';

describe('SEVRANE Business Rules & Online-Only Enforcement', () => {
  it('blocks COD, cash, and offline bank transfer methods', () => {
    expect(() => assertOnlinePaymentOnly('cod')).toThrow();
    expect(() => assertOnlinePaymentOnly('cash')).toThrow();
    expect(() => assertOnlinePaymentOnly('offline')).toThrow();
    expect(() => assertOnlinePaymentOnly('bank_transfer')).toThrow();
    expect(assertOnlinePaymentOnly('razorpay')).toBe('razorpay');
    expect(assertOnlinePaymentOnly('stripe')).toBe('stripe');
  });

  it('enforces luxury price positioning INR 6,000 - 25,000', () => {
    expect(validateProductPricePositioning(5999)).toBe(false);
    expect(validateProductPricePositioning(6000)).toBe(true);
    expect(validateProductPricePositioning(18500)).toBe(true);
    expect(validateProductPricePositioning(25000)).toBe(true);
    expect(validateProductPricePositioning(25001)).toBe(false);
  });

  it('computes country-specific shipping, tax/VAT, and currency totals accurately', () => {
    const india = DEFAULT_COUNTRIES.find((c) => c.code === 'IN')!;
    const uk = DEFAULT_COUNTRIES.find((c) => c.code === 'GB')!;
    const uae = DEFAULT_COUNTRIES.find((c) => c.code === 'AE')!;

    expect(india.verifiedForLaunch).toBe(true);
    expect(uk.verifiedForLaunch).toBe(true);
    expect(uae.verifiedForLaunch).toBe(false);

    const inTotals = calculateOrderTotals({
      subtotalInr: 14000,
      discountInr: 1000,
      country: india,
      currency: 'INR',
    });
    expect(inTotals.shippingAmount).toBe(0);
    expect(inTotals.totalAmount).toBe(13000);

    const ukTotals = calculateOrderTotals({
      subtotalInr: 12000,
      discountInr: 0,
      country: uk,
      currency: 'GBP',
    });
    expect(ukTotals.shippingAmount).toBeGreaterThan(0);
    expect(ukTotals.taxAmount).toBeGreaterThan(0);
    expect(ukTotals.totalAmount).toBeGreaterThan(ukTotals.subtotal);
  });
});

describe('Payment Signature, Webhook Security, and TOTP 2FA', () => {
  it('verifies valid Razorpay payment signatures and rejects forged ones', () => {
    const secret = 'rzp_test_secret_123456';
    const orderId = 'order_Sev001';
    const paymentId = 'pay_Sev001';
    const validSig = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        signature: validSig,
        secret,
      })
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        signature: validSig.replace(/^./, validSig[0] === 'a' ? 'b' : 'a'),
        secret,
      })
    ).toBe(false);
  });

  it('verifies Razorpay webhook HMAC and blocks tampered payloads', () => {
    const webhookSecret = 'whsec_rzp_test';
    const body = JSON.stringify({ event: 'payment.captured', payload: { id: 'pay_1' } });
    const sig = crypto.createHmac('sha256', webhookSecret).update(body).digest('hex');

    expect(verifyRazorpayWebhookSignature({ rawBody: body, signature: sig, webhookSecret })).toBe(true);
    expect(
      verifyRazorpayWebhookSignature({
        rawBody: body.replace('pay_1', 'pay_9'),
        signature: sig,
        webhookSecret,
      })
    ).toBe(false);
  });

  it('verifies Stripe webhook signature and rejects replay timestamps', () => {
    const webhookSecret = 'whsec_stripe_test';
    const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
    const nowSec = Math.floor(Date.now() / 1000);
    const v1 = crypto
      .createHmac('sha256', webhookSecret)
      .update(`${nowSec}.${payload}`)
      .digest('hex');

    expect(
      verifyStripeWebhookHeader({
        rawBody: payload,
        signatureHeader: `t=${nowSec},v1=${v1}`,
        webhookSecret,
      }).valid
    ).toBe(true);

    // Replay attack 1 hour old
    const oldSec = nowSec - 3600;
    const oldV1 = crypto
      .createHmac('sha256', webhookSecret)
      .update(`${oldSec}.${payload}`)
      .digest('hex');
    expect(
      verifyStripeWebhookHeader({
        rawBody: payload,
        signatureHeader: `t=${oldSec},v1=${oldV1}`,
        webhookSecret,
      }).valid
    ).toBe(false);
  });

  it('signs and verifies guest checkout tokens and rejects tampering', () => {
    const secret = 'server_attestation_key';
    const token = signPayloadToken({ orderNumber: 'SEV-1001', totalAmount: 14500 }, secret);
    const verified = verifyPayloadToken<{ orderNumber: string }>(token, secret);
    expect(verified?.orderNumber).toBe('SEV-1001');
    expect(verifyPayloadToken(`${token}x`, secret)).toBeNull();
  });

  it('generates and validates RFC-6238 TOTP codes for Super Admin 2FA', () => {
    const secret = generateBase32Secret();
    const code = generateTotpCode(secret);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '000000')).toBe(false);
  });

  it('escapes HTML entities safely when generating tax invoices', () => {
    const order: Order = {
      id: 'ord_1',
      orderNumber: 'SEV-101',
      userId: 'usr_1',
      customerEmail: 'client@example.com',
      customerName: '<script>alert(1)</script>',
      isGuest: false,
      items: [
        {
          productId: 'p1',
          skuId: 's1',
          name: 'Oud Noire',
          variantLabel: '50 ml',
          quantity: 1,
          unitPriceInr: 12000,
          unitPriceDisplay: 12000,
          image: '',
        },
      ],
      currency: 'INR',
      subtotal: 12000,
      taxAmount: 0,
      shippingAmount: 0,
      discountAmount: 0,
      totalAmount: 12000,
      shippingAddress: {
        fullName: 'Client',
        phone: '9999999999',
        line1: '100 Marine Drive',
        city: 'Mumbai',
        stateOrRegion: 'MH',
        postalCode: '400001',
        countryCode: 'IN',
      },
      paymentMethod: 'razorpay',
      paymentStatus: 'paid',
      fulfilmentStatus: 'processing',
      createdAt: '',
      updatedAt: '',
    };
    const html = generateInvoiceHtml(order);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});
