# Clinic Care OPD — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document under `/users/{userId}` must belong to `request.auth.uid == userId`, with `email_verified == true`, and must not contain PII (`email`, `phone`) or self-assigned RBAC fields (`role`, `isAdmin`).
2. PII (`email`) is strictly isolated in `/users/{userId}/private/info` and readable/writable only by the verified owner (`request.auth.uid == userId`) or a verified admin.
3. Staff roles (`/staff_roles/{userId}`) can never be self-assigned or modified by a non-admin user; only verified admins (`isAdmin()`) may create or update `/staff_roles/{userId}`.
4. Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. `createdAt` is immutable on update and must equal `request.time` on creation; `updatedAt` must equal `request.time` on both create and update.
6. No unauthenticated writes, no blanket `list` queries, and no shadow/unvalidated fields (`hasAll` + `hasOnly`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: `create /users/uid1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `create /users/uid1` with `email == 'agborkaphilomina@gmail.com'` and `email_verified == false` -> `PERMISSION_DENIED`.
3. **UID Spoofing on Create**: `create /users/uid1` as `uid2` with `data.uid == 'uid1'` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: `create /users/uid1` with valid fields plus `isAdmin: true` or `role: 'OPD_SUPERVISOR'` -> `PERMISSION_DENIED`.
5. **Privilege Escalation on Staff Roles**: `create /staff_roles/uid2` as `uid2` (non-admin) -> `PERMISSION_DENIED`.
6. **PII Cross-Read Attack**: `get /users/uid1/private/info` as `uid2` (non-owner, non-admin) -> `PERMISSION_DENIED`.
7. **PII List Scraping**: `list /users/uid1/private` as `uid2` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: `create /users/bad$id!!` with invalid characters or >128 chars -> `PERMISSION_DENIED`.
9. **Type / Size Poisoning**: `update /users/uid1` with `displayName` of 500 characters or boolean type -> `PERMISSION_DENIED`.
10. **Immortal Field Tampering**: `update /users/uid1` modifying `createdAt` or `uid` -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: `create /users/uid1` with client-forged `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
12. **Blanket Users Collection List**: `list /users` as `uid2` -> `PERMISSION_DENIED`.
