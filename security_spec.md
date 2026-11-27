# Dry Ground Recovery — Firestore Security Specification (Phase 0)

## 1. Data Invariants & Master Source of Truth
1. **Default-Deny Catch-All**: Every path not explicitly matched is denied (`allow read, write: if false`).
2. **Master Gate Parent**: `/userProfiles/{userId}` is the Master Source of Truth for every subcollection (`/workspacePins/{pinId}` and `/recoveryNotes/{noteId}`). Every subcollection `create` and `update` MUST verify via `exists()` that `/userProfiles/{userId}` exists and `get()` confirms `ownerId == request.auth.uid`.
3. **Strict Owner & PII Isolation**: No authenticated user can read, list, create, update, or delete another user's `/userProfiles/{userId}`, `/workspacePins/{pinId}`, or `/recoveryNotes/{noteId}`.
4. **Verified Identity & Bootstrapped Admin**: All writes require `request.auth != null && request.auth.token.email_verified == true`. Bootstrapped Admin (`pj.ehsani@gmail.com`) MUST also satisfy `request.auth.token.email_verified == true`.
5. **Strict Schema, Boundaries & Temporal Integrity**:
   - All document IDs validated via `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
   - Every string field has explicit `is string` + `.size()` limits matching `firebase-blueprint.json`.
   - Every `create` checks `keys().hasAll(...) && keys().hasOnly(...)` and `createdAt == request.time && updatedAt == request.time`.
   - Every `update` invokes `isValid*()` first, enforces `incoming().ownerId == existing().ownerId`, `incoming().createdAt == existing().createdAt`, `incoming().updatedAt == request.time`, and action-scoped `affectedKeys().hasOnly(...)`.
   - Terminal states (`status == 'archived'` on `WorkspacePin`, `status == 'completed'` on `RecoveryNote`) lock subsequent non-admin mutations.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `request.auth == null` reading `/userProfiles/alice` or creating a pin.
2. **Unverified Email Admin Spoof**: `request.auth.token.email == 'pj.ehsani@gmail.com'` with `email_verified: false` attempting to read another user's profile.
3. **Cross-Tenant PII Read**: Authenticated user `bob` calling `get` or `list` on `/userProfiles/alice/recoveryNotes`.
4. **Identity Spoofing on Create**: User `alice` creating `/userProfiles/alice/workspacePins/pin-1` with `{ ownerId: "bob", ... }`.
5. **Shadow / Ghost Field Injection**: Creating or updating a `WorkspacePin` with an extra undeclared field `{ isAdmin: true }` or `{ role: "admin" }`.
6. **Oversized ID Poisoning**: Creating `/userProfiles/alice/workspacePins/${"a".repeat(200)}` or ID containing spaces/slashes (`"bad id!"`).
7. **Oversized String Denial-of-Wallet**: Creating a `RecoveryNote` with `body` exceeding 4,000 characters or `title` exceeding 160 characters.
8. **Client-Forged Timestamp**: Creating a `RecoveryNote` with a client-supplied `createdAt` not equal to `request.time`.
9. **Immutable Field Tampering**: Updating a `WorkspacePin` to mutate `createdAt`, `ownerId`, or `externalId`.
10. **Terminal State Mutation Bypass**: Updating a `RecoveryNote` whose `existing().status == 'completed'` as a non-admin user.
11. **Orphaned Subcollection Write**: Creating `/userProfiles/alice/workspacePins/pin-1` before `/userProfiles/alice` exists.
12. **Array Size Overflow / Type Poisoning**: Creating `/userProfiles/alice` with `connectedServices` containing 15 elements (exceeds max 10) or non-string first element `[123]`.
