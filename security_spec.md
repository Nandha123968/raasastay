# Raasa Stays Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every unmatched path under `/databases/{database}/documents` is explicitly denied for reads and writes.
2. **Verified Admin Control**: Storefront CMS (`siteConfig/main`) and public `galleryItems` mutations require `isAdmin()`, verified via `request.auth.token.email_verified == true` and either the bootstrapped owner email (`raasastays@gmail.com`) or an existing `/admins/{uid}` allowlist document.
3. **Zero Privilege Escalation**: Users creating `/users/{uid}` may only create their own document with `role == 'guest'` and cannot mutate `role`, `uid`, `email`, or `createdAt`; `/admins/{uid}` is writable strictly by existing verified admins.
4. **PII Isolation**: Guest reservations (`/reservations/{reservationId}`) contain `guestName` and `guestEmail` and are readable/listable exclusively by the reservation's owner (`userId == request.auth.uid`) or verified admins (`isAdmin()`).
5. **Immutable & Server-Stamped Lifecycle**: `createdAt`, `userId`, `confirmationCode`, and `quote` cannot be rewritten on reservation updates; `updatedAt` and `createdAt` must equal `request.time`.
6. **Anti-Shadow-Key & Type Bounds**: Every `create` checks `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` checks `affectedKeys().hasOnly(...)`; every ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars); every string and array enforces explicit size limits.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated CMS Tamper (`siteConfig/main`)**: `auth == null` attempting to overwrite `brand`/`stays` -> `PERMISSION_DENIED`.
2. **Non-Admin Signed-In CMS Tamper (`siteConfig/main`)**: Guest user (`uid: "guest1"`) updating `seo.metaTitle` -> `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: User with admin email but `email_verified == false` writing to `siteConfig/main` -> `PERMISSION_DENIED`.
4. **Self-Assigned Admin Escalation (`/admins/guest1`)**: Non-admin user creating `/admins/guest1` -> `PERMISSION_DENIED`.
5. **Self-Promoted Role on Signup (`/users/guest1`)**: New user creating `/users/guest1` with `role: "admin"` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection on Profile Update (`/users/guest1`)**: Owner updating `/users/guest1` with extra `{ isAdmin: true }` -> `PERMISSION_DENIED`.
7. **Cross-User Reservation Spoofing (`/reservations/res1`)**: Signed-in `guest1` creating reservation with `userId: "victimUid"` -> `PERMISSION_DENIED`.
8. **Unauthenticated PII Read/List (`/reservations`)**: `auth == null` or non-owner listing reservations -> `PERMISSION_DENIED`.
9. **Terminal State / Price Tampering (`/reservations/res1`)**: Owner cancelling a reservation while modifying `quote.totalAmount` or `status: "confirmed"` after cancellation -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Creating a reservation or gallery item with backdated `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Path ID Poisoning (`/galleryItems/<1500-char-id>`)**: Admin creating document with oversized or invalid-character document ID -> `PERMISSION_DENIED`.
12. **Shadow Field & Oversized Array Bomb (`/reservations/res2`)**: Signed-in user submitting `selectedAddOns` with 50 items or invalid URL/extra field -> `PERMISSION_DENIED`.
