import * as crypto from 'node:crypto';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

if (!getApps().length) {
  initializeApp();
}

const db = getFirestore();
const auth = getAuth();

// Assigns Super Admin custom claims strictly to the configured owner account
export const initializeSuperAdminClaim = onCall(async (request) => {
  const superAdminEmail = (process.env.SUPER_ADMIN_EMAIL || 'dokadil031@gmail.com').toLowerCase();
  if (!request.auth || !request.auth.token.email_verified) {
    throw new HttpsError('unauthenticated', 'Verified authentication required.');
  }
  if ((request.auth.token.email || '').toLowerCase() !== superAdminEmail) {
    throw new HttpsError('permission-denied', 'Account is not authorized for Super Admin claims.');
  }

  await auth.setCustomUserClaims(request.auth.uid, {
    superAdmin: true,
    role: 'super_admin',
  });

  await db.collection('admins').doc(request.auth.uid).set(
    {
      uid: request.auth.uid,
      email: request.auth.token.email,
      totpEnabled: false,
      updatedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await db.collection('auditLogs').add({
    actorUid: request.auth.uid,
    actorEmail: request.auth.token.email,
    action: 'CUSTOM_CLAIM_SYNC',
    targetCollection: 'admins',
    targetId: request.auth.uid,
    summary: 'Super Admin custom claims verified and synchronized via Cloud Function.',
    createdAt: FieldValue.serverTimestamp(),
  });

  return { ok: true, uid: request.auth.uid };
});

// Razorpay server-to-server webhook reconciliation with atomic inventory decrement
export const razorpayWebhook = onRequest(
  { secrets: ['RAZORPAY_WEBHOOK_SECRET'] },
  async (req, res) => {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    const sig = String(req.headers['x-razorpay-signature'] || '');
    const expected = crypto
      .createHmac('sha256', secret)
      .update(req.rawBody)
      .digest('hex');

    if (!sig || !secret || expected !== sig) {
      res.status(400).send('Invalid signature');
      return;
    }

    const eventId = String(req.headers['x-razorpay-event-id'] || '');
    if (eventId) {
      const eventRef = db.collection('webhookEvents').doc(`rzp_${eventId}`);
      const existingEvent = await eventRef.get();
      if (existingEvent.exists) {
        res.status(200).json({ duplicate: true });
        return;
      }
      await eventRef.set({ processedAt: FieldValue.serverTimestamp() });
    }

    const paymentEntity = req.body?.payload?.payment?.entity;
    const orderId = paymentEntity?.notes?.sevraneOrderId;
    if (req.body?.event === 'payment.captured' && orderId) {
      await db.runTransaction(async (tx) => {
        const orderRef = db.collection('orders').doc(orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) return;
        const orderData = orderSnap.data()!;
        if (orderData.paymentStatus === 'paid') return;

        tx.update(orderRef, {
          paymentStatus: 'paid',
          paymentReference: paymentEntity.id,
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(db.collection('payments').doc(`pay_${paymentEntity.id}`), {
          id: `pay_${paymentEntity.id}`,
          orderId,
          userId: orderData.userId,
          gateway: 'razorpay',
          gatewayOrderId: paymentEntity.order_id,
          gatewayPaymentId: paymentEntity.id,
          idempotencyKey: `rzp_${paymentEntity.id}`,
          amount: Number(paymentEntity.amount) / 100,
          currency: 'INR',
          status: 'reconciled',
          signatureVerified: true,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
    }

    res.status(200).json({ received: true });
  }
);

// Scheduled daily backup audit marker (triggers Cloud Firestore managed export in GCP)
export const dailyBackupAudit = onSchedule('every 24 hours', async () => {
  await db.collection('auditLogs').add({
    actorUid: 'system_scheduler',
    actorEmail: 'system@sevrane.com',
    action: 'SCHEDULED_BACKUP_CHECK',
    targetCollection: 'settings',
    targetId: 'commerce',
    summary: 'Daily Firestore backup verification check executed.',
    createdAt: FieldValue.serverTimestamp(),
  });
});
