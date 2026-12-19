# Security Specification — AviControl Multi-Client / Multi-Farm Firestore

## 1. Data Invariants
1. Every document in `clients`, `farms`, `flocks`, and `flocks/{flockId}/weeks` is bound to a verified `ownerId == request.auth.uid`.
2. A `farm` cannot be created unless its referenced `clientId` exists in `/clients/{clientId}` and belongs to `request.auth.uid`.
3. A `flock` cannot be created unless both `clientId` and `farmId` exist and belong to `request.auth.uid`.
4. A `weeks/{weekId}` subcollection document cannot be created/updated/deleted unless the parent `/flocks/{flockId}` exists and belongs to `request.auth.uid` (Master Gate).
5. `ownerId`, `createdAt`, `clientId`, `farmId`, and `ageWeek` are strictly immutable after creation.
6. All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
7. All document IDs match `^[a-zA-Z0-9_\-]+$` with length <= 128.
8. User profiles (`users/{userId}`) isolate PII (`email`) strictly to the owner (`request.auth.uid == userId`).
9. Every `allow list` enforces `resource.data.ownerId == request.auth.uid` on the server—no blanket `isSignedIn()` reads or lists.
10. Archived flocks (`status == 'archived'`) block further client edits unless reopened/modified by an admin.

## 2. The "Dirty Dozen" Attack Payloads (All MUST return PERMISSION_DENIED)
1. **Unauthenticated read/list** on `/clients`, `/farms`, `/flocks`.
2. **Identity Spoofing on create**: creating `/clients/c1` with `ownerId: "victim-uid"` instead of `request.auth.uid`.
3. **Unverified email write**: authenticated user with `email_verified: false` creating `/clients/c1`.
4. **Shadow Field Injection**: creating `/clients/c1` with extra key `isAdmin: true`.
5. **Orphaned Farm**: creating `/farms/f1` pointing to nonexistent `clientId: "missing"`.
6. **Cross-Owner Farm Attachment**: creating `/farms/f1` pointing to another user's `clientId`.
7. **Orphaned Weekly Record**: writing `/flocks/missing/weeks/w_18`.
8. **ID Poisoning**: creating `/flocks/<150-char-junk>` or ID with spaces/slashes.
9. **Client-Spoofed Timestamp**: creating `/flocks/f1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Immutable Field Mutation**: updating `/flocks/f1` to change `ownerId`, `clientId`, or `farmId`.
11. **Value Poisoning**: updating `/flocks/f1/weeks/w_20` with `productionActual: 999` or string `"invalid"`.
12. **PII Blanket Read**: User B attempting `get` on `/users/{userA}` to read User A's email.
