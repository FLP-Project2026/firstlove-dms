# FL-DMS Security Specification (Phase 0)

## Data Invariants
1. All internal collections (`deliveries`, `delivery_runs`, `delivery_proofs`, `couriers`, `outlets`, `users`, `import_batches`, `import_mappings`, `audit_logs`) require verified Head Office authentication (`request.auth != null && request.auth.token.email_verified == true`) for reads and list queries.
2. Unauthenticated couriers may ONLY access their exact assigned run via `/courier_links/{accessToken}` using a 64-character lowercase hex CSPRNG token (`256-bit` entropy). Listing `/courier_links` is forbidden to non-staff.
3. Courier updates to `/deliveries/{deliveryId}` are restricted to exact secret-token matches (`incoming().lastActionToken == existing().runAccessToken`), valid state transitions (`assigned -> in_transit`, `assigned/in_transit -> delivered` with atomic `existsAfter` proof record, `assigned/in_transit -> failed` with non-empty reason), and strict `affectedKeys().hasOnly(...)` allowlists.
4. Once a delivery reaches `delivered`, `failed`, or `returned`, couriers can never modify it again. Only verified Admins can issue explicit corrections (which must be logged in `audit_logs`).
5. `delivery_proofs` records cannot be deleted by anyone and cannot be edited by couriers. Photo binaries are stored exclusively in Firebase Storage under `delivery_proofs/{deliveryId}/`, never as base64 in Firestore.
6. `audit_logs` are strictly append-only (`update` and `delete` denied for all users).
7. Self-assigned admin/role escalation in `/users/{userId}` is blocked; only the bootstrapped admin (`firstlove.project26@gmail.com` with `email_verified == true`) or an active DB-verified admin may manage user roles.
8. All timestamps (`createdAt`, `updatedAt`, `deliveredAt`, `failedAt`, `startedAt`, `timestamp`) must match `request.time`.

## Adversarial ("Dirty Dozen") Test Scenarios
1. **Unverified email spoofing**: Auth token with `email == 'firstlove.project26@gmail.com'` and `email_verified == false` attempting read/write on `/deliveries` -> DENIED.
2. **Blanket list scraping**: Unauthenticated user or courier attempting `list` on `/courier_links` or `/deliveries` -> DENIED.
3. **Self-assigned admin**: Signed-in non-admin user creating `/users/{uid}` with `role: 'admin'` -> DENIED.
4. **Cross-run courier hijack**: Courier holding Token A attempting to update a delivery assigned to Token B -> DENIED.
5. **Proof bypass shortcut**: Courier updating delivery status from `in_transit` to `delivered` without creating a matching `delivery_proofs/{lastProofId}` document in the same batch -> DENIED.
6. **Completed delivery tamper**: Courier trying to edit `receivedBy` or revert status on an already `delivered` order -> DENIED.
7. **Shadow field injection**: Submitting an extra unknown field (`isApproved: true`) on `deliveries` or `delivery_proofs` create -> DENIED.
8. **Address/recipient mutation by courier**: Courier including `address` or `recipient` in `update` payload -> DENIED.
9. **ID poisoning**: Creating a document with a 1500-char or special-char ID -> DENIED by `isValidId()`.
10. **Forged client timestamp**: Sending `deliveredAt` in the past instead of `serverTimestamp()` -> DENIED by `== request.time`.
11. **Audit log tampering**: Admin or courier attempting `update` or `delete` on `/audit_logs/{logId}` -> DENIED.
12. **Failed delivery without reason**: Courier setting status to `failed` with empty `failureReason` -> DENIED.
