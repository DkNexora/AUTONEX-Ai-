# Phase 0: Security Specification & Dirty Dozen Payloads

## 1. Data Invariants
1. **Default Deny Catch-All**: All paths not explicitly matched in `firestore.rules` must deny both reads and writes.
2. **Admin Role Integrity (`/admins/{uid}`)**:
   - Only an authenticated user with `request.auth.token.email_verified == true` and verified email matching the bootstrapped admin (`deepakdas2357937738@gmail.com`) may bootstrap `/admins/{uid}` where `uid == request.auth.uid`.
   - Regular users and unverified tokens cannot read, list, create, update, or delete `/admins/{uid}`.
   - `uid` and `createdAt` are immutable after creation; `createdAt`/`updatedAt` must equal `request.time`.
3. **Product Catalog Integrity (`/products/{productId}`)**:
   - Public storefront visitors may `get` or `list` ONLY documents where `resource.data.isActive == true`.
   - Inactive/draft products may only be read, created, updated, or deleted by an authenticated, email-verified admin (`isAdmin()`).
   - Every create/update validates required and allowed keys (`hasAll` + `hasOnly`), bounded string sizes, bounded `features` array (`<= 30`), valid `baseCurrency` (`'USD'` or `'INR'`), non-negative pricing, `updatedByUid == request.auth.uid`, immutable `createdAt`, and server `request.time` timestamps.
4. **Category Integrity (`/categories/{categoryId}`)**:
   - Public visitors may read ONLY active categories (`isActive == true`).
   - Only verified admins may create, update, or delete categories, with strict schema & timestamp checks.
5. **No `get()`/`exists()` inside `allow list`**: List rules evaluate `resource.data` and verified token claims directly without database lookups.

## 2. The "Dirty Dozen" Attack Payloads (All Must Result in PERMISSION_DENIED)
1. **Unauthenticated Product Create**: Anonymous request creating `/products/hacked-item`.
2. **Non-Admin Customer Product Create**: Signed-in non-admin user with verified email `customer@example.com` attempting `setDoc` on `/products/p1`.
3. **Email Spoofing Attack**: Signed-in user with `email: "deepakdas2357937738@gmail.com"` and `email_verified: false` attempting `/admins/{uid}` or `/products/p1` write.
4. **Admin Self-Escalation**: Customer creating `/admins/{customerUid}` with `role: "admin"`.
5. **Admin List Enumeration**: Signed-in non-admin attempting `getDocs(collection(db, 'admins'))`.
6. **Inactive Product Leak (Get)**: Public unauthenticated `getDoc` on a product with `isActive: false`.
7. **Unfiltered Product List Scraping**: Public unauthenticated `getDocs(collection(db, 'products'))` without `where('isActive', '==', true)`.
8. **Shadow Field Injection on Product Update**: Admin sending an extra ghost key `{ title: "Valid", isApprovedBypass: true }` on `/products/p1`.
9. **Path ID Poisoning**: Attempting to write `/products/bad$path..with..invalidchars`.
10. **Client Timestamp Tampering**: Admin writing `createdAt: Timestamp.fromDate(new Date(0))` instead of `serverTimestamp()` (`request.time`).
11. **Immutable Field Overwrite**: Admin modifying `createdAt` during a product `update`.
12. **Denial-of-Wallet Oversized Payload**: Admin writing a `features` list of > 30 items or a `description` > 10,000 characters.
