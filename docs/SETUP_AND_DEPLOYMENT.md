# SEVRANE — Setup, Environment & Deployment Guide

## 1. Environment Matrix (Development, Staging, Production)
`.firebaserc` defines separate Firebase project aliases:
- `development`: active preview project (`gen-lang-client-0360282019`)
- `staging`: configure your dedicated staging Firebase project ID (`firebase use staging`)
- `production`: configure your dedicated production Firebase project ID (`firebase use production`)

## 2. Firebase Services Activation
1. **Authentication**:
   - In the Firebase Console → **Authentication → Sign-in method**, ensure **Google** and **Email/Password** providers are enabled.
   - Verify **Email Enumeration Protection** and **Authorized Domains** include your preview/staging/production domains.
2. **Firestore & Storage Rules + Indexes**:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
3. **Firebase App Check**:
   - Register your web app with reCAPTCHA v3 / Enterprise in Firebase Console → **App Check**.
   - Set `VITE_FIREBASE_APP_CHECK_SITE_KEY` in environment secrets.
4. **Firebase Cloud Functions & Admin SDK IAM**:
   - Upgrade your staging/production Firebase project to the **Blaze** plan to deploy `/functions`:
     ```bash
     cd functions && npm install && npm run build && cd ..
     firebase deploy --only functions
     ```
   - Call `initializeSuperAdminClaim` once signed in as the Super Admin (`dokadil031@gmail.com`) to sync custom claims on Blaze environments.

## 3. Payment Gateways (Online Only — COD Disabled)
- **Razorpay (India / INR)**:
  - Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` (use `rzp_test_*` keys in sandbox, `rzp_live_*` only after merchant KYC approval).
  - Point Razorpay Webhooks to `https://<your-domain>/api/webhooks/razorpay`.
- **Stripe (Global / USD, EUR, GBP, INR)**:
  - Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (use `sk_test_*` in sandbox).
  - Point Stripe Webhooks to `https://<your-domain>/api/webhooks/stripe` for `checkout.session.completed`, `payment_intent.payment_failed`, and `charge.refunded`.

## 4. Transactional Email
- Configure `RESEND_API_KEY` and verified sender `EMAIL_FROM` for concierge inquiries, order confirmations, shipping notices, and refund notifications.

## 5. Firebase Emulator Suite & Automated Testing
```bash
npm run test
firebase emulators:start
```
