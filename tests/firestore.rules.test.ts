import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const firestoreRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');

describe('Firestore Security Rules & Dirty Dozen Invariants', () => {
  it('enforces global default-deny safety net', () => {
    expect(firestoreRules).toContain('match /{document=**} {\n      allow read, write: if false;\n    }');
  });

  it('requires verified email and explicit identity on Super Admin access', () => {
    expect(firestoreRules).toContain('request.auth.token.email_verified == true');
    expect(firestoreRules).toContain('function isAdmin()');
  });

  it('prevents self-assigned admin roles and shadow fields in user profiles', () => {
    expect(firestoreRules).toContain('function isValidUserProfile(data)');
    expect(firestoreRules).toContain("data.keys().hasOnly(['uid', 'email', 'displayName'");
    expect(firestoreRules).toContain('incoming().deletionRequested == false');
  });

  it('permanently blocks COD and client-confirmed payment states in orders', () => {
    expect(firestoreRules).toContain("data.paymentMethod in ['razorpay', 'stripe']");
    expect(firestoreRules).toContain("incoming().paymentStatus == 'pending_verification'");
    expect(firestoreRules).toContain("incoming().fulfilmentStatus == 'new'");
    expect(firestoreRules).toContain('match /payments/{paymentId}');
    expect(firestoreRules).toContain('allow create: if isAdmin()');
  });

  it('restricts public catalog reads to published products and enforces luxury price bounds', () => {
    expect(firestoreRules).toContain('existing().published == true || isAdmin()');
    expect(firestoreRules).toContain('data.basePriceInr >= 6000 && data.basePriceInr <= 25000');
  });

  it('isolates PII collections and enforces owner-checked list queries', () => {
    expect(firestoreRules).toContain('allow get: if isValidId(userId) && (isOwner(userId) || isAdmin());');
    expect(firestoreRules).toContain('allow list: if isAdmin();');
    expect(firestoreRules).toContain(
      'allow list: if (isSignedIn() && existing().userId == request.auth.uid) || isAdmin();'
    );
  });

  it('enforces immutable audit logs and codEnabled == false in global settings', () => {
    expect(firestoreRules).toContain('match /auditLogs/{logId}');
    expect(firestoreRules).toContain('allow update: if false;\n      allow delete: if false;');
    expect(firestoreRules).toContain('data.codEnabled == false');
  });
});

describe('Firebase Storage Security Rules', () => {
  it('enforces default-deny, 5MB upload limit, and image-only content types', () => {
    expect(storageRules).toContain('allow read, write: if false;');
    expect(storageRules).toContain('request.resource.size <= 5 * 1024 * 1024');
    expect(storageRules).toContain("request.resource.contentType.matches('image/(jpeg|png|webp|avif)')");
  });

  it('restricts customer private invoice/return files to owner or verified admin', () => {
    expect(storageRules).toContain('match /customers/{userId}/invoices/{fileName}');
    expect(storageRules).toContain('request.auth.uid == userId || isVerifiedAdmin()');
  });
});
