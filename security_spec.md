# Phase 0: Security Specification & Dirty Dozen Payloads

## 1. Data Invariants
1. **Default Deny Catch-All**: All paths not explicitly matched in `firestore.rules` must deny both reads and writes.
2. **Admin Role Integrity (`/admins/{uid}`)**:
   - Only an authenticated user with `request.auth.token.email_verified == true` and verified email matching the bootstrapped admin (`deepakdas2357937738@gmail.com`) may create `/admins/{uid}` where `uid == request.auth.uid`.
   - Regular users and unverified tokens cannot read, list, create, update, or delete `/admins/{uid}`.
   - `uid` and `createdAt` are immutable; `createdAt`/`updatedAt` must equal `request.time`.
3. **Public Storefront Catalog & Settings (`/settings/site`, `/categories`, `/products`, `/banners`, `/offers`)**:
   - Storefront settings (`/settings/site`) are readable by `get` only (`list: if false`), writable only by verified `isAdmin()`.
   - Catalog entities (`categories`, `products`, `banners`, `offers`) expose ONLY active items (`isActive == true`) to public `get`/`list`; drafts/inactive items require admin verification.
   - Every create/update enforces exact `hasAll` + `hasOnly` key allowlists, bounded lengths (including `imageUrls` <= 10 URLs, `thumbnailUrl` <= 1500 chars, banner media/poster fields <= 1500 chars), immutable `createdAt`/`numericId`, and server `request.time`.
   - Firebase Storage (`storage.rules`) enforces public reads and verified-admin-only writes/deletes across `/banners/`, `/products/`, `/products/thumbnails/`, `/products/videos/`, `/categories/`, `/promotions/`, and `/site/` with MIME (`image/webp|avif|jpeg|png`, `video/mp4`) and size limits (10 MB images, 100 MB MP4 videos).
4. **Customer Profile PII Isolation (`/users/{uid}`)**:
   - Customers can `get`, `create`, and `update` ONLY their own `/users/{uid}` document (`request.auth.uid == uid`).
   - On creation, `role` MUST equal `'customer'` and `isBlocked` MUST equal `false`.
   - On self-update, customers CANNOT modify `uid`, `email`, `role`, `isBlocked`, or `createdAt`, and blocked users cannot self-unblock or edit profiles.
   - Listing `/users` is strictly restricted to verified bootstrapped admin without `get()`/`exists()` inside `allow list`.
5. **Orders & Lead PII Isolation (`/orders`, `/customOrders`, `/contactMessages`)**:
   - Order creation enforces `status == 'Pending'`, `paidAmount == 0`, `adminNotes == ''`, bounded lengths, server timestamps, and valid `userUid` binding (`request.auth.uid` if signed in, `null` if guest checkout).
   - Orders `get`/`list` are strictly restricted to the owning signed-in customer (`existing().userUid == request.auth.uid`) or verified admin — zero public/unauthenticated `list` scraping.
   - Order status updates, payment recording, and deletions are admin-only.
   - `customOrders` and `contactMessages` allow `create` with strict validation and `status == 'Pending'` (zero unauthenticated reads/lists/updates/deletes).
6. **No `get()`/`exists()` inside `allow list`**: Every `allow list` rule relies solely on `resource.data` and verified auth token claims.

## 2. The "Dirty Dozen" Attack Payloads (All Must Result in PERMISSION_DENIED)
1. **Unauthenticated Product Create**: Anonymous request writing `/products/hacked-item`.
2. **Non-Admin Customer Product/Banner/Settings Create**: Signed-in customer attempting `setDoc` on `/products/p1` or `/settings/site`.
3. **Email Spoofing Attack**: Signed-in user with `email: "deepakdas2357937738@gmail.com"` and `email_verified: false` attempting `/admins/{uid}` or `/products/p1` write.
4. **Admin Self-Escalation**: Customer creating `/admins/{customerUid}` with `role: "admin"` OR `/users/{uid}` with `role: "admin"` or `isBlocked: true`.
5. **Customer Self-Privilege Escalation on Update**: Signed-in customer updating `/users/{uid}` to set `role: "admin"` or `isBlocked: false`.
6. **PII Order / Customer Scraping**: Unauthenticated user or signed-in Customer A calling `getDocs(collection(db, 'orders'))`, `getDocs(collection(db, 'users'))`, `getDocs(collection(db, 'customOrders'))`, or `getDocs(collection(db, 'contactMessages'))`.
7. **Cross-Tenant Order Read**: Signed-in Customer A calling `getDoc(doc(db, 'orders', customerBOrderId))`.
8. **Order Tampering at Creation**: Guest or customer placing an order with `status: "Completed"` or `paidAmount: 9999`.
9. **Inactive Catalog Leak**: Public unauthenticated `getDoc` or unfiltered `getDocs` returning an `isActive: false` product/category/banner/offer.
10. **Shadow Field Injection**: Admin or customer sending an extra unapproved key (`{ isApprovedBypass: true }`).
11. **Path ID Poisoning & Client Timestamp Tampering**: Invalid characters in document ID or writing `createdAt: Timestamp.fromDate(new Date(0))`.
12. **Denial-of-Wallet Oversized Payload**: Writing `features` > 30 items or `description` > 10,000 characters or `requirements` > 5,000 characters.
