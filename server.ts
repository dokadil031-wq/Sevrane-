import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import Razorpay from 'razorpay';
import Stripe from 'stripe';
import { createServer as createViteServer } from 'vite';
import { assertOnlinePaymentOnly, DEFAULT_COUNTRIES } from './src/lib/commerce.ts';
import {
  generateBase32Secret,
  signPayloadToken,
  verifyPayloadToken,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookHeader,
  verifyTotpCode,
} from './src/lib/paymentCrypto.ts';
import type { CurrencyCode, IntegrationHealth } from './src/types/commerce.ts';

dotenv.config();

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
  authUser?: DecodedIdToken;
}

const PORT = Number(process.env.PORT) || 3000;
const SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || 'dokadil031@gmail.com').toLowerCase();
const ATTESTATION_SECRET =
  process.env.PAYMENT_ATTESTATION_SECRET || crypto.randomBytes(32).toString('hex');

// Read firebase-applet-config.json safely for verifyIdToken (needs no IAM)
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? (JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
      storageBucket?: string;
    })
  : {};

if (firebaseConfig.projectId && firebaseConfig.projectId !== 'remixed-project-id') {
  if (!getApps().length) {
    initializeApp({ projectId: firebaseConfig.projectId });
  }
}

const adminAuth = getApps().length ? getAuth(getApp()) : null;

// In-memory replay/idempotency caches & rate-limit windows (bounded)
const processedWebhookEvents = new Set<string>();
const idempotentPaymentResults = new Map<string, { status: number; body: Record<string, unknown> }>();
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

// Ephemeral TOTP secret store if ADMIN_TOTP_SECRET env var isn't set yet
let runtimeTotpSecret: string | null = process.env.ADMIN_TOTP_SECRET || null;
let runtimeTotpVerified = Boolean(process.env.ADMIN_TOTP_SECRET);

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateLimitBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
      if (rateLimitBuckets.size > 5000) {
        rateLimitBuckets.clear();
      }
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many requests. Please wait before retrying.',
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

async function requireAuth(req: RawBodyRequest, res: Response, next: NextFunction): Promise<void> {
  if (!adminAuth) {
    res.status(503).json({
      error: 'FIREBASE_NOT_INITIALIZED',
      message: 'Firebase Auth verification is unavailable because firebase-applet-config.json is missing.',
    });
    return;
  }
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Missing Bearer authentication token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.authUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'INVALID_TOKEN', message: 'Authentication token is invalid or expired.' });
  }
}

async function requireSuperAdmin(
  req: RawBodyRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAuth(req, res, () => {
    const user = req.authUser;
    if (
      !user ||
      user.email_verified !== true ||
      (user.email || '').toLowerCase() !== SUPER_ADMIN_EMAIL
    ) {
      res.status(403).json({
        error: 'FORBIDDEN_ADMIN_ONLY',
        message: 'Verified Super Admin credentials are required for this operation.',
      });
      return;
    }
    next();
  });
}

function getIntegrationHealth(): IntegrationHealth {
  const razorpayId = process.env.RAZORPAY_KEY_ID || '';
  const razorpaySecret = process.env.RAZORPAY_KEY_SECRET || '';
  const stripeKey = process.env.STRIPE_SECRET_KEY || '';
  const resendKey = process.env.RESEND_API_KEY || '';
  const appCheckKey = process.env.VITE_FIREBASE_APP_CHECK_SITE_KEY || '';

  const razorpayMode: IntegrationHealth['razorpay']['mode'] =
    razorpayId && razorpaySecret
      ? razorpayId.startsWith('rzp_live_')
        ? 'live'
        : 'sandbox'
      : 'unconfigured';

  const stripeMode: IntegrationHealth['stripe']['mode'] = stripeKey
    ? stripeKey.startsWith('sk_live_')
      ? 'live'
      : 'sandbox'
    : 'unconfigured';

  return {
    firebaseAuth: {
      configured: Boolean(firebaseConfig.projectId),
      mode: firebaseConfig.projectId ? 'Active (Google + Email/Password)' : 'Unconfigured',
    },
    firestore: {
      configured: Boolean(firebaseConfig.firestoreDatabaseId),
      databaseId: firebaseConfig.firestoreDatabaseId || 'Unconfigured',
    },
    firebaseStorage: {
      configured: Boolean(firebaseConfig.storageBucket),
      bucket: firebaseConfig.storageBucket || 'Unconfigured',
    },
    appCheck: {
      configured: Boolean(appCheckKey),
      status: appCheckKey ? 'Configured (reCAPTCHA v3)' : 'Configuration Required (VITE_FIREBASE_APP_CHECK_SITE_KEY)',
    },
    razorpay: {
      configured: razorpayMode !== 'unconfigured',
      mode: razorpayMode,
    },
    stripe: {
      configured: stripeMode !== 'unconfigured',
      mode: stripeMode,
    },
    transactionalEmail: {
      configured: Boolean(resendKey),
      provider: resendKey ? 'Resend API (Active)' : 'Configuration Required (RESEND_API_KEY)',
    },
    adminTwoFactor: {
      configured: Boolean(runtimeTotpSecret && runtimeTotpVerified),
      mode: process.env.ADMIN_TOTP_SECRET
        ? 'Server Secret Configured'
        : runtimeTotpVerified
          ? 'Session TOTP Enrolled'
          : 'Enrollment Pending',
    },
  };
}

function getRazorpayClient(): Razorpay | null {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret) return null;
  return new Razorpay({ key_id, key_secret });
}

function getStripeClient(): Stripe | null {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return null;
  return new Stripe(secretKey);
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Capture raw body for webhook signature verification before JSON parsing
  app.use(
    express.json({
      limit: '1mb',
      verify: (req: RawBodyRequest, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // Health & Live Integration Status
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      brand: 'SEVRANE',
      codDisabled: true,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/integrations/status', (_req, res) => {
    res.json(getIntegrationHealth());
  });

  // Guest Checkout & Order Tracking Session (HMAC signed token; COD strictly rejected)
  app.post('/api/guest/checkout-session', rateLimit(20, 60_000), (req, res) => {
    const { email, fullName, countryCode, paymentMethod, totalAmount, currency, items } = req.body || {};
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'INVALID_EMAIL', message: 'A valid customer email is required.' });
      return;
    }
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'INVALID_NAME', message: 'Recipient full name is required.' });
      return;
    }
    try {
      assertOnlinePaymentOnly(String(paymentMethod || ''));
    } catch (err) {
      res.status(400).json({ error: 'PAYMENT_METHOD_BLOCKED', message: (err as Error).message });
      return;
    }
    const country = DEFAULT_COUNTRIES.find((c) => c.code === countryCode);
    if (!country || !country.verifiedForLaunch) {
      res.status(400).json({
        error: 'COUNTRY_NOT_ELIGIBLE',
        message: 'Shipping and payment compliance for the selected country has not yet been activated.',
      });
      return;
    }
    if (!Array.isArray(items) || items.length === 0 || !Number.isFinite(Number(totalAmount)) || Number(totalAmount) <= 0) {
      res.status(400).json({ error: 'INVALID_CART', message: 'Valid items and positive order total are required.' });
      return;
    }

    const orderNumber = `SEV-${Date.now().toString(36).toUpperCase()}`;
    const guestToken = signPayloadToken(
      {
        orderNumber,
        email: email.toLowerCase().trim(),
        currency: (currency || country.currency) as CurrencyCode,
        totalAmount: Number(totalAmount),
        issuedAt: Date.now(),
      },
      ATTESTATION_SECRET
    );
    res.json({ orderNumber, guestToken });
  });

  app.post('/api/guest/verify-token', rateLimit(30, 60_000), (req, res) => {
    const { guestToken } = req.body || {};
    if (!guestToken || typeof guestToken !== 'string') {
      res.status(400).json({ error: 'MISSING_TOKEN', message: 'Order tracking token is required.' });
      return;
    }
    const decoded = verifyPayloadToken(guestToken, ATTESTATION_SECRET);
    if (!decoded) {
      res.status(401).json({ error: 'INVALID_TOKEN', message: 'Tracking token could not be verified.' });
      return;
    }
    res.json({ valid: true, session: decoded });
  });

  // Razorpay: Create Server Order (INR)
  app.post('/api/payments/razorpay/create-order', rateLimit(20, 60_000), async (req, res) => {
    const { orderId, amountInr, currency, paymentMethod, idempotencyKey, receipt } = req.body || {};
    try {
      const method = assertOnlinePaymentOnly(String(paymentMethod || 'razorpay'));
      if (method !== 'razorpay') {
        res.status(400).json({ error: 'GATEWAY_MISMATCH', message: 'Expected Razorpay gateway.' });
        return;
      }
    } catch (err) {
      res.status(400).json({ error: 'PAYMENT_METHOD_BLOCKED', message: (err as Error).message });
      return;
    }

    if (currency !== 'INR') {
      res.status(400).json({ error: 'CURRENCY_MISMATCH', message: 'Razorpay orders must use INR currency.' });
      return;
    }
    if (!orderId || !idempotencyKey || !Number.isFinite(Number(amountInr)) || Number(amountInr) < 6000) {
      res.status(400).json({
        error: 'INVALID_ORDER_PAYLOAD',
        message: 'Valid orderId, idempotencyKey, and minimum INR 6,000 order amount are required.',
      });
      return;
    }

    const cached = idempotentPaymentResults.get(`rzp_create:${idempotencyKey}`);
    if (cached) {
      res.status(cached.status).json(cached.body);
      return;
    }

    const razorpay = getRazorpayClient();
    if (!razorpay) {
      res.status(503).json({
        error: 'CONFIGURATION_REQUIRED',
        gateway: 'razorpay',
        missingEnv: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
        message:
          'Razorpay merchant credentials are not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment secrets to activate live/sandbox INR payments.',
      });
      return;
    }

    try {
      const amountPaise = Math.round(Number(amountInr) * 100);
      const rzpOrder = await razorpay.orders.create({
        amount: amountPaise,
        currency: 'INR',
        receipt: String(receipt || orderId).slice(0, 40),
        notes: { sevraneOrderId: String(orderId) },
      });
      const body = {
        gateway: 'razorpay',
        keyId: process.env.RAZORPAY_KEY_ID,
        razorpayOrderId: rzpOrder.id,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency,
      };
      idempotentPaymentResults.set(`rzp_create:${idempotencyKey}`, { status: 200, body });
      res.json(body);
    } catch (err) {
      res.status(502).json({
        error: 'RAZORPAY_API_ERROR',
        message: err instanceof Error ? err.message : 'Failed to create Razorpay order.',
      });
    }
  });

  // Razorpay: Server-Side Signature Verification (never trust browser callback alone)
  app.post('/api/payments/razorpay/verify', rateLimit(30, 60_000), (req, res) => {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body || {};
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      res.status(503).json({
        error: 'CONFIGURATION_REQUIRED',
        message: 'RAZORPAY_KEY_SECRET is required to verify payment signatures.',
      });
      return;
    }
    const valid = verifyRazorpayPaymentSignature({
      razorpayOrderId: String(razorpayOrderId || ''),
      razorpayPaymentId: String(razorpayPaymentId || ''),
      signature: String(razorpaySignature || ''),
      secret,
    });
    if (!valid) {
      res.status(400).json({
        error: 'INVALID_SIGNATURE',
        verified: false,
        message: 'Razorpay payment signature verification failed.',
      });
      return;
    }
    const attestationToken = signPayloadToken(
      {
        orderId,
        gateway: 'razorpay',
        gatewayOrderId: razorpayOrderId,
        gatewayPaymentId: razorpayPaymentId,
        verifiedAt: new Date().toISOString(),
      },
      ATTESTATION_SECRET
    );
    res.json({ verified: true, attestationToken });
  });

  // Razorpay Signed Webhook
  app.post('/api/webhooks/razorpay', (req: RawBodyRequest, res) => {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      res.status(503).json({ error: 'CONFIGURATION_REQUIRED', message: 'RAZORPAY_WEBHOOK_SECRET not configured.' });
      return;
    }
    const signature = String(req.headers['x-razorpay-signature'] || '');
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    if (!verifyRazorpayWebhookSignature({ rawBody, signature, webhookSecret })) {
      res.status(400).json({ error: 'INVALID_WEBHOOK_SIGNATURE' });
      return;
    }
    const eventId = String(req.headers['x-razorpay-event-id'] || req.body?.payload?.payment?.entity?.id || '');
    if (eventId && processedWebhookEvents.has(`rzp:${eventId}`)) {
      res.json({ received: true, duplicate: true });
      return;
    }
    if (eventId) processedWebhookEvents.add(`rzp:${eventId}`);
    res.json({ received: true, event: req.body?.event || 'unknown' });
  });

  // Stripe: Create Checkout Session (USD / EUR / GBP / INR)
  app.post('/api/payments/stripe/create-checkout', rateLimit(20, 60_000), async (req, res) => {
    const { orderId, currency, items, customerEmail, paymentMethod, idempotencyKey, successUrl, cancelUrl } =
      req.body || {};
    try {
      const method = assertOnlinePaymentOnly(String(paymentMethod || 'stripe'));
      if (method !== 'stripe') {
        res.status(400).json({ error: 'GATEWAY_MISMATCH', message: 'Expected Stripe gateway.' });
        return;
      }
    } catch (err) {
      res.status(400).json({ error: 'PAYMENT_METHOD_BLOCKED', message: (err as Error).message });
      return;
    }

    if (!orderId || !idempotencyKey || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'INVALID_ORDER_PAYLOAD', message: 'Valid orderId, idempotencyKey, and items required.' });
      return;
    }

    const cached = idempotentPaymentResults.get(`stripe_create:${idempotencyKey}`);
    if (cached) {
      res.status(cached.status).json(cached.body);
      return;
    }

    const stripe = getStripeClient();
    if (!stripe) {
      res.status(503).json({
        error: 'CONFIGURATION_REQUIRED',
        gateway: 'stripe',
        missingEnv: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
        message:
          'Stripe merchant credentials are not configured. Add STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in server environment secrets to activate international card payments.',
      });
      return;
    }

    try {
      const origin = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
      const session = await stripe.checkout.sessions.create(
        {
          mode: 'payment',
          customer_email: customerEmail || undefined,
          line_items: items.map((item: { name: string; variantLabel?: string; unitAmountMinor: number; quantity: number }) => ({
            price_data: {
              currency: String(currency || 'USD').toLowerCase(),
              product_data: {
                name: `${item.name}${item.variantLabel ? ` (${item.variantLabel})` : ''}`,
              },
              unit_amount: Math.round(Number(item.unitAmountMinor)),
            },
            quantity: Math.max(1, Math.round(Number(item.quantity))),
          })),
          metadata: { sevraneOrderId: String(orderId) },
          success_url: successUrl || `${origin}/?checkout_session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: cancelUrl || `${origin}/?checkout=cancelled`,
        },
        { idempotencyKey: String(idempotencyKey) }
      );
      const body = { gateway: 'stripe', sessionId: session.id, url: session.url };
      idempotentPaymentResults.set(`stripe_create:${idempotencyKey}`, { status: 200, body });
      res.json(body);
    } catch (err) {
      res.status(502).json({
        error: 'STRIPE_API_ERROR',
        message: err instanceof Error ? err.message : 'Failed to create Stripe checkout session.',
      });
    }
  });

  // Stripe: Server-Side Session Verification
  app.post('/api/payments/stripe/verify', rateLimit(30, 60_000), async (req, res) => {
    const { sessionId } = req.body || {};
    const stripe = getStripeClient();
    if (!stripe) {
      res.status(503).json({ error: 'CONFIGURATION_REQUIRED', message: 'STRIPE_SECRET_KEY not configured.' });
      return;
    }
    if (!sessionId || typeof sessionId !== 'string') {
      res.status(400).json({ error: 'MISSING_SESSION_ID', message: 'Stripe sessionId is required.' });
      return;
    }
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const paid = session.payment_status === 'paid';
      res.json({
        verified: paid,
        paymentStatus: session.payment_status,
        orderId: session.metadata?.sevraneOrderId || null,
        paymentIntentId: typeof session.payment_intent === 'string' ? session.payment_intent : null,
      });
    } catch (err) {
      res.status(400).json({
        error: 'STRIPE_VERIFICATION_FAILED',
        message: err instanceof Error ? err.message : 'Unable to verify Stripe session.',
      });
    }
  });

  // Stripe Signed Webhook
  app.post('/api/webhooks/stripe', (req: RawBodyRequest, res) => {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) {
      res.status(503).json({ error: 'CONFIGURATION_REQUIRED', message: 'STRIPE_WEBHOOK_SECRET not configured.' });
      return;
    }
    const sigHeader = String(req.headers['stripe-signature'] || '');
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    const check = verifyStripeWebhookHeader({
      rawBody,
      signatureHeader: sigHeader,
      webhookSecret,
    });
    if (!check.valid) {
      res.status(400).json({ error: 'INVALID_WEBHOOK_SIGNATURE', message: check.reason });
      return;
    }
    const eventId = String(req.body?.id || '');
    if (eventId && processedWebhookEvents.has(`stripe:${eventId}`)) {
      res.json({ received: true, duplicate: true });
      return;
    }
    if (eventId) processedWebhookEvents.add(`stripe:${eventId}`);
    res.json({ received: true, type: req.body?.type || 'unknown' });
  });

  // Super Admin Refund Dispatch (Razorpay / Stripe)
  app.post('/api/payments/refund', requireSuperAdmin, async (req: RawBodyRequest, res) => {
    const { gateway, gatewayPaymentId, amountMinor, reason } = req.body || {};
    if (gateway === 'razorpay') {
      const razorpay = getRazorpayClient();
      if (!razorpay) {
        res.status(503).json({
          error: 'CONFIGURATION_REQUIRED',
          message: 'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required to execute gateway refunds.',
        });
        return;
      }
      try {
        const refund = await razorpay.payments.refund(String(gatewayPaymentId), {
          amount: Math.round(Number(amountMinor)),
          notes: { reason: String(reason || 'Customer return') },
        });
        res.json({ processed: true, gatewayRefundId: refund.id });
      } catch (err) {
        res.status(502).json({ error: 'REFUND_FAILED', message: (err as Error).message });
      }
      return;
    }
    if (gateway === 'stripe') {
      const stripe = getStripeClient();
      if (!stripe) {
        res.status(503).json({
          error: 'CONFIGURATION_REQUIRED',
          message: 'STRIPE_SECRET_KEY is required to execute Stripe refunds.',
        });
        return;
      }
      try {
        const refund = await stripe.refunds.create({
          payment_intent: String(gatewayPaymentId),
          amount: Math.round(Number(amountMinor)),
        });
        res.json({ processed: true, gatewayRefundId: refund.id });
      } catch (err) {
        res.status(502).json({ error: 'REFUND_FAILED', message: (err as Error).message });
      }
      return;
    }
    res.status(400).json({ error: 'UNSUPPORTED_GATEWAY', message: 'Gateway must be razorpay or stripe.' });
  });

  // Transactional Email Dispatch (Resend API)
  app.post('/api/email/send', rateLimit(15, 60_000), async (req, res) => {
    const { to, subject, html } = req.body || {};
    if (!to || !subject || !html) {
      res.status(400).json({ error: 'INVALID_EMAIL_PAYLOAD', message: 'to, subject, and html are required.' });
      return;
    }
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'CONFIGURATION_REQUIRED',
        missingEnv: ['RESEND_API_KEY'],
        message: 'Transactional email provider (RESEND_API_KEY) is not configured yet.',
      });
      return;
    }
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'SEVRANE Concierge <concierge@sevrane.com>',
          to: [String(to)],
          subject: String(subject),
          html: String(html),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        res.status(502).json({ error: 'EMAIL_DISPATCH_FAILED', details: data });
        return;
      }
      res.json({ sent: true, id: data.id });
    } catch (err) {
      res.status(502).json({ error: 'EMAIL_DISPATCH_ERROR', message: (err as Error).message });
    }
  });

  // Super Admin Two-Factor Authentication (RFC-6238 TOTP)
  app.post('/api/admin/totp/setup', requireSuperAdmin, (_req, res) => {
    if (!runtimeTotpSecret) {
      runtimeTotpSecret = generateBase32Secret();
    }
    const otpauthUrl = `otpauth://totp/SEVRANE:${encodeURIComponent(SUPER_ADMIN_EMAIL)}?secret=${runtimeTotpSecret}&issuer=SEVRANE`;
    res.json({
      configured: runtimeTotpVerified,
      secret: runtimeTotpSecret,
      otpauthUrl,
    });
  });

  app.post('/api/admin/totp/verify', requireSuperAdmin, rateLimit(10, 60_000), (req, res) => {
    const { code } = req.body || {};
    if (!runtimeTotpSecret) {
      res.status(400).json({ error: 'TOTP_NOT_INITIALIZED', message: 'Initialize 2FA enrollment first.' });
      return;
    }
    const ok = verifyTotpCode(runtimeTotpSecret, String(code || '').trim());
    if (!ok) {
      res.status(400).json({ verified: false, message: 'Invalid 6-digit authenticator code.' });
      return;
    }
    runtimeTotpVerified = true;
    res.json({ verified: true });
  });

  // Vite Dev Middleware or Static Production Build
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SEVRANE commerce server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start SEVRANE server:', err);
  process.exit(1);
});
