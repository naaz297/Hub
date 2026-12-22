# CampusCart Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: Every document path not explicitly matched is denied for both read and write.
2. **PII Isolation**: User profiles (`users/{userId}`) contain email and phone; only the owner (`request.auth.uid == userId`) or a verified admin (`isAdmin()`) may `get` or `list` them.
3. **Order Ownership**: Orders (`orders/{orderId}`) contain delivery address and phone; only the buyer (`resource.data.userId == request.auth.uid`) or a verified admin (`isAdmin()`) may `get` or `list` them.
4. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
5. **No Self-Assigned Admin**: Users may only create/update their profile with `role == 'STUDENT'`, and `admins/{uid}` is locked against client writes.
6. **Immutable Ownership & Timestamps**: `uid`, `userId`, `createdAt` cannot change on update; `createdAt` and `updatedAt`/`lastLoginAt` must equal `request.time`.
7. **Strict Order Lifecycle**: Buyers can only create orders in initial states (`PLACED` for `COD`, `PAYMENT_SUBMITTED` for `UPI`/`PAYTM`). Only verified admins can transition order status, and terminal states (`DELIVERED`, `CANCELLED`) can only be adjusted by verified admins.
8. **Shadow Field Rejection**: All `create` writes enforce exact `hasAll` + `hasOnly` key sets; all `update` writes enforce `affectedKeys().hasOnly(...)` and validate full document shape via `isValid[Entity]()`.
9. **Bounded Data**: Every string checks `.size()`; `lineItems` array is bounded `>= 1 && <= 25` and validates element 0 is a map.
10. **Path ID Hardening**: All single-document operations validate document IDs with `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Attack Payloads (All Must Be Denied)
1. **Unauthenticated Read of `/users/u1`**: No auth token -> `PERMISSION_DENIED`.
2. **Cross-User PII Read**: Signed-in student `u2` calls `get /users/u1` -> `PERMISSION_DENIED`.
3. **Blanket User List Scraping**: Signed-in student `u2` calls `list /users` -> `PERMISSION_DENIED`.
4. **Self-Assigned Admin Role**: Signed-in student `u1` creates `/users/u1` with `{ ..., role: "ADMIN" }` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Student `u1` creates `/users/u1` with extra key `{ ..., isVerified: true }` -> `PERMISSION_DENIED`.
6. **Spoofed Admin Email (Unverified)**: Attacker with `email: "naazparween942@gmail.com"` and `email_verified: false` lists `/orders` -> `PERMISSION_DENIED`.
7. **Spoofed Order Owner**: Student `u2` creates `/orders/ord1` with `userId: "u1"` -> `PERMISSION_DENIED`.
8. **Order State Shortcut**: Student `u1` creates `/orders/ord1` with `status: "DELIVERED"` -> `PERMISSION_DENIED`.
9. **Negative/Zero Order Total**: Student `u1` creates `/orders/ord1` with `total: 0` or `total: -500` -> `PERMISSION_DENIED`.
10. **Fake Timestamp**: Student `u1` creates `/orders/ord1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
11. **ID Poisoning**: Creating `/orders/bad$id/../../../x` or a 200-char ID -> `PERMISSION_DENIED`.
12. **Client Modifying Order Status**: Student `u1` updates `/orders/ord1` setting `status: "CONFIRMED"` -> `PERMISSION_DENIED`.
