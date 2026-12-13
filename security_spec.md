# SEVRANE Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Default-Deny Baseline**: Every unmapped Firestore path and Storage object is rejected (`allow read, write: if false`).
2. **Single Super Admin Isolation**: Only verified Super Admin (`request.auth.token.email_verified == true` and either the bootstrapped owner email or `/admins/{uid}`) can publish products, mutate inventory, alter order payment/fulfilment states, issue refunds, read audit logs, or edit global settings. No user can assign themselves admin privileges on signup or profile update.
3. **Zero Cash on Delivery**: `orders.paymentMethod` is strictly constrained to `['razorpay', 'stripe']`. Any `cod`, `cash`, or `offline` payment method is rejected at UI, Express API, Cloud Functions, and Firestore Rules layers.
4. **No Client-Confirmed Payments**: Customers creating an order in Firestore can ONLY initialize `paymentStatus: 'pending_verification'` and `fulfilmentStatus: 'new'`. Customers can NEVER write to `/payments/*`, `/refunds/*`, or mutate `paymentStatus` on `/orders/*`.
5. **PII & Query Isolation**: `users/{uid}`, `carts/{uid}`, `wishlists/{uid}`, `orders/{orderId}`, `notifications/{id}` restrict `get` and `list` to `resource.data.userId == request.auth.uid` (or `isOwner(userId)`) and `isAdmin()`.
6. **Public Read Surface Restriction**: Unauthenticated and non-admin readers can only read `products` where `published == true`, `categories` where `active == true`, `content` where `published == true`, `journal` where `published == true`, `settings/commerce` (public non-secret currency & eligible country catalog), and `inventory`.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)
1. **Self-Assigned Admin Role on Signup**: `POST /users/{uid}` containing `role: "super_admin"` or `isAdmin: true`.
2. **Shadow Field Injection on Profile**: `PATCH /users/{uid}` injecting an unallowed field `creditBalance: 50000`.
3. **Spoofed Admin Email Without Verification**: `request.auth.token.email == 'dokadil031@gmail.com'` with `email_verified: false` attempting `POST /products/p1`.
4. **Client Payment Status Tampering**: Authenticated customer attempting `UPDATE /orders/{orderId}` setting `paymentStatus: "paid"`.
5. **Cash on Delivery Bypass**: Authenticated customer attempting `CREATE /orders/{orderId}` with `paymentMethod: "cod"`.
6. **Direct Payment Record Forgery**: Authenticated customer attempting `CREATE /payments/{payId}` with `signatureVerified: true`.
7. **Cross-Customer Order Read / List Scraping**: Customer A attempting `get(/orders/order_of_customer_B)` or unscoped `list(/orders)`.
8. **Cross-Customer PII Profile Read**: Customer A attempting `get(/users/customer_B)`.
9. **Public Product Creation**: Non-admin authenticated user attempting `CREATE /products/{id}` with `published: true`.
10. **Unpublished Draft Product Read**: Unauthenticated visitor or regular customer attempting `get(/products/unpublished_draft)`.
11. **Path Variable Poisoning (1KB ID)**: Attempting `CREATE /carts/{200-char-junk-id}` or non-alphanumeric ID `../admin`.
12. **Client Timestamp Forgery & Immutable Field Mutation**: Updating `users/{uid}` with `createdAt != existing().createdAt` or `updatedAt != request.time`.
