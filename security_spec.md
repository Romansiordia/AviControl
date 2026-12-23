# Security Specification — AviControl Multi-Client / Multi-Role Firestore

## 1. Data Invariants
1. Workspace ownership: The bootstrapped admin (`romansiordias@gmail.com`, verified email) retains full ownership and administrative control over `/accessGrants`, `/memberships`, `/clients`, `/farms`, `/flocks`, and `/flocks/{flockId}/weeks`.
2. Every document in `clients`, `farms`, `flocks`, and `flocks/{flockId}/weeks` is bound to `ownerId` matching the workspace owner (the admin).
3. Access authorization (`/accessGrants/{grantId}`) stores email (`emailLower`), role (`admin` | `editor` | `viewer`), scope (`all` | `client`), target `clientId` (`ALL` or existing `/clients/{clientId}`), and `active` flag. Plaintext passwords are NEVER stored in Firestore.
4. Verified Membership (`/memberships/{userId}`) maps `request.auth.uid` to an active `/accessGrants/{grantId}` ONLY when `email_verified == true` and `request.auth.token.email.lower() == grant.emailLower`, with all role/scope/clientId/ownerId fields locked verbatim to the grant.
5. Instant Revocation: Every workspace read/write by a non-owner member validates BOTH `/memberships/{uid}` (`active == true`) AND the live `/accessGrants/{grantId}` (`active == true` and matching role/scope/clientId/ownerId).
6. Role Enforcement: `viewer` members can NEVER create, update, or delete any document. `editor` members can manage farms/flocks/weeks ONLY within their authorized `scope` (`all` or their exact `clientId`). Only admins can manage `/accessGrants` or create/delete clients.
7. Referential Integrity: A `farm` requires existing `clientId` under the same `ownerId`; a `flock` requires existing `clientId` and `farmId` belonging to `clientId`; `weeks/{weekId}` requires parent `flock` (Master Gate).
8. `ownerId`, `createdAt`, `clientId`, `farmId`, and `ageWeek` are strictly immutable after creation. All timestamps equal `request.time`.
9. All document IDs match `^[a-zA-Z0-9_\-]+$` with length <= 128.
10. User profiles (`users/{userId}`) isolate PII strictly to `request.auth.uid == userId`.
11. Optional Google Sheets links stored on `/clients/{clientId}` and `/flocks/{flockId}` (`sheetSpreadsheetUrl`) MUST be empty or match `^https://docs\.google\.com/spreadsheets/.*`, preventing arbitrary URL/script injection.

## 2. The "Dirty Dozen" Attack Payloads (All MUST return PERMISSION_DENIED)
1. **Unauthenticated read/list** on `/clients`, `/farms`, `/flocks`, `/accessGrants`, `/memberships`.
2. **Identity / Privilege Spoofing on Membership**: user creating `/memberships/{uid}` with `role: "admin"` or `scope: "all"` when their `/accessGrants` doc is `role: "viewer"`, `scope: "client"`.
3. **Unverified Email Write / Claim**: Email/Password user with `email_verified: false` attempting to claim a grant or write data.
4. **Revoked / Paused User Access**: member whose `/accessGrants/{id}` was toggled to `active: false` attempting to read or write `/flocks` or `/weeks`.
5. **Cross-Client Read/Write**: `client`-scoped editor for Client A attempting to read or write farms, flocks, or weeks belonging to Client B.
6. **Viewer Mutation**: `viewer` user attempting to update `/flocks/{id}/weeks/w_20`.
7. **Shadow Field Injection**: creating `/accessGrants/g1` or `/clients/c1` with extra unexpected keys.
8. **Orphaned Farm / Cross-Owner Farm Attachment**: creating `/farms/f1` pointing to nonexistent or unauthorized `clientId`.
9. **Orphaned Weekly Record**: writing `/flocks/missing/weeks/w_18`.
10. **ID Poisoning**: creating documents with spaces, slashes, `@`, or >128 chars.
11. **Client-Spoofed Timestamp / Immutable Field Mutation**: forging `createdAt` or changing `ownerId`/`clientId`/`farmId` on update.
12. **PII / Grant Blanket List**: User B listing `/users` or listing `/accessGrants` where `emailLower != UserB.email`.
