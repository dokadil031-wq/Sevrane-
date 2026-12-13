# SEVRANE — Backup, Recovery & Production Launch Checklist

## 1. Automated & Manual Backup Procedures
1. **Cloud Firestore Managed Exports**:
   - Schedule daily exports to a regional Cloud Storage bucket with object versioning and 30-day retention (`gcloud firestore export gs://<backup-bucket>`).
   - `dailyBackupAudit` Cloud Function logs daily backup verification entries into `auditLogs`.
2. **Super Admin On-Demand Snapshot**:
   - Open **Super Admin Control Centre → Security, Audit & Backups → Export Complete Firestore Backup** to download an immediate JSON archive of products, orders, payments, settings, and audit logs.
3. **Disaster Recovery Restore**:
   - Restore to staging first via `gcloud firestore import gs://<backup-bucket>/<timestamp>` and verify order/payment counts before promoting to production.

## 2. Monitoring & Cost Alerts
- Configure Google Cloud Billing Budgets & Alerts at 50%, 80%, and 100% of monthly thresholds.
- Enable Cloud Monitoring Uptime Checks on `GET /api/health` and error-rate alerts on `/api/webhooks/*`.

## 3. Production Launch Checklist
- [ ] Separate `staging` and `production` Firebase projects bound in `.firebaserc`.
- [ ] `firestore.rules` and `storage.rules` deployed with zero ESLint security warnings.
- [ ] Firebase App Check enabled and enforced (`VITE_FIREBASE_APP_CHECK_SITE_KEY`).
- [ ] Super Admin 2FA (TOTP) enrolled and verified (`ADMIN_TOTP_SECRET`).
- [ ] Razorpay live merchant approval completed; live keys stored in Secret Manager / hosting secrets.
- [ ] Stripe live merchant approval completed; webhook signature secret verified.
- [ ] Country-level shipping zones, duties notices, and tax/VAT rates verified in **Global Settings** (`verifiedForLaunch: true` only for approved countries).
- [ ] `RESEND_API_KEY` and DKIM/SPF DNS records verified for `EMAIL_FROM`.
- [ ] Automated test suite (`npm run test`), TypeScript check (`npm run lint`), and production build (`npm run build`) passing cleanly.
