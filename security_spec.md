# AVITRO Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Admin Authority**: Only the bootstrapped verified admin (`abhiranjankushwaha092@gmail.com` with `email_verified == true`) or UIDs present in `/admins/{uid}` may mutate catalog (`categories`, `products`, `coupons`, `storeConfig`, `expenses`) or confirm/refund payments and update arbitrary orders.
2. **PII Isolation**: User email, phone, and street addresses in `/users/{userId}/private/{docId}` and `/orders/{orderId}` are strictly readable only by the owning user (`request.auth.uid`) or an Admin. Public order tracking uses `/orderTracking/{trackingKey}` (`orderId_last4`) with `allow list: if isAdmin()` and zero PII fields.
3. **Custom Print Quote Integrity**: Customers creating a `/customPrintRequests/{requestId}` MUST initialize `status == 'Submitted'`, `garmentCostNpr == 0`, `printingCostNpr == 0`, and `quotedTotalNpr == 0`. Customers cannot self-quote prices; only an Admin can transition to `'Quoted'`, and only the owning customer can transition `'Quoted' -> 'Approved'`.
4. **Order Financial Integrity**: Customers creating an `/orders/{orderId}` MUST initialize `paymentStatus` as `'pending'` or `'verification_required'` (never `'paid'` directly from client creation) and `orderStatus` as `'Pending Payment'`, `'Payment Verification'`, or `'Confirmed'` (COD only), with `amountReceivedNpr == 0`. Payment confirmation to `'paid'` occurs only after verified server payment token/signature verification or Admin QR verification.
5. **E2EE Key Ownership**: Users may only publish or rotate their own `/e2eeKeys/{uid}` document (`uid == request.auth.uid`).
6. **Temporal Integrity**: All `createdAt` fields must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Admin Spoofing via User Profile**: `POST /users/attacker` with `{ uid: "attacker", role: "admin", ... }` -> DENIED (`hasOnly` rejects `role` field).
2. **Unverified Email Admin Spoof**: `request.auth.token.email == 'abhiranjankushwaha092@gmail.com'` with `email_verified: false` -> DENIED (`email_verified == true` enforced).
3. **Shadow Field Injection on Order**: `POST /orders/ord1` with extra `{ isPaidOverride: true }` -> DENIED (`keys().hasOnly(...)` blocks unknown fields).
4. **Self-Marked Paid Order**: `POST /orders/ord1` by customer with `{ paymentStatus: 'paid', amountReceivedNpr: 1500 }` -> DENIED.
5. **Custom Print Self-Quoting**: `POST /customPrintRequests/req1` by customer with `{ status: 'Quoted', quotedTotalNpr: 1 }` -> DENIED.
6. **Customer Modifying Quote Price**: `PATCH /customPrintRequests/req1` by customer changing `quotedTotalNpr` -> DENIED (`affectedKeys().hasOnly(['status', 'linkedOrderId', 'updatedAt'])`).
7. **PII Scraping List Query on Orders**: `GET /orders` (`list`) by non-admin without `where('userId', '==', uid)` -> DENIED (`resource.data.userId == request.auth.uid`).
8. **PII Read on Private Profile**: `GET /users/victim/private/profile` by `attacker` -> DENIED (`isOwner(userId) || isAdmin()`).
9. **ID Poisoning Attack**: `GET /products/<2000-char-string>` -> DENIED (`isValidId(productId)` enforces `<= 128` chars & regex).
10. **Support Thread Hijack**: `POST /supportThreads/t1/messages/m1` by non-owner non-admin -> DENIED (Master Gate `get()` on parent thread checks ownership).
11. **Backdated Timestamp Attack**: `POST /orders/ord1` with `createdAt: 2020-01-01` -> DENIED (`incoming().createdAt == request.time`).
12. **Terminal State Tampering**: `PATCH /orders/ord1` by customer when `orderStatus == 'Delivered'` -> DENIED (Terminal lock unless `isAdmin()`).
