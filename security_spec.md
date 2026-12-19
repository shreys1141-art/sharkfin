# Security Specification — My Finances (US Market)

## 1. Data Invariants
1. **Strict Owner Isolation**: Every financial record (`profile`, `accounts`, `transactions`, `budgets`, `subscriptions`, `goals`) lives under `/users/{userId}/...` and may only be read, listed, created, updated, or deleted when `request.auth.uid == userId` and `resource.data.ownerId == request.auth.uid` (for reads/deletes/updates) or `request.resource.data.ownerId == request.auth.uid` (for creates/updates).
2. **PII Isolation**: User email is stored solely under `/users/{userId}/profile/info` and is readable strictly by the owning UID (`request.auth.uid == userId`).
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` can never be mutated on update. `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on both create and update.
4. **Verified Auth Gate**: All mutations require `request.auth != null && request.auth.token.email_verified == true`.
5. **Bounded Payloads & Strict Keys**: Every collection enforces `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, strict numeric ranges (no NaN/unbounded inflation), enum allowlists, ISO date patterns (`^\d{4}-\d{2}-\d{2}$`), and string `.size()` ceilings.
6. **Path ID Hardening**: All document IDs (`userId`, `accountId`, `transactionId`, `budgetId`, `subscriptionId`, `goalId`, `docId`) must pass `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) on single-document operations (`get`, `create`, `update`, `delete`).
7. **Default Deny**: Catch-all `match /{document=**} { allow read, write: if false; }` prevents access to any undeclared collection.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B reads `/users/userA/accounts/acc_1` -> DENIED (`request.auth.uid != userId`).
2. **Cross-Tenant List**: User B runs `list` on `/users/userA/transactions` -> DENIED.
3. **Owner Spoofing on Create**: User A creates `/users/userA/accounts/acc_evil` with `{ ownerId: "userB", ... }` -> DENIED.
4. **Owner Reassignment on Update**: User A updates `/users/userA/accounts/acc_1` changing `ownerId` to `"userB"` -> DENIED.
5. **Shadow / Ghost Field Injection**: User A creates or updates a transaction with extra field `isAdmin: true` or `verified: true` -> DENIED (`hasOnly` / `affectedKeys().hasOnly`).
6. **Unverified Email Write**: User A with `email_verified: false` creates a budget -> DENIED.
7. **Timestamp Forgery on Create**: User A sends `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> DENIED.
8. **Immutable `createdAt` Tamper on Update**: User A modifies `createdAt` during an account balance update -> DENIED.
9. **ID Poisoning Attack**: User A creates `/users/userA/goals/` with a 200-character or punctuation-filled ID -> DENIED (`isValidId`).
10. **Value Poisoning (Negative/Zero Expense Amount)**: User A creates a transaction with `amount: -500` or `amount: "100"` -> DENIED.
11. **Malformed Date String**: User A creates a subscription with `nextBillingDate: "next tuesday"` -> DENIED (regex guard).
12. **PII Leak Attempt**: User B reads `/users/userA/profile/info` -> DENIED.
