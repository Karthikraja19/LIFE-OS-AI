# LIFE OS AI — Security Specification

## 1. Data Invariants
1. All personal life records live strictly under `/users/{userId}/...` and are readable/writable only by the verified owner (`request.auth.uid == userId`).
2. Every document enforces `ownerId == request.auth.uid` on create and keeps `ownerId` and `createdAt` immutable on update.
3. All write operations require `request.auth.token.email_verified == true`.
4. All document IDs match `^[a-zA-Z0-9_\-]+$` and are at most 128 characters.
5. All string fields enforce explicit `.size()` limits; all arrays enforce bounded `.size() <= MAX` limits.
6. All `createdAt` and `updatedAt` timestamps match `request.time`.
7. No blanket `isSignedIn()` reads or client-delegated `allow list` rules exist anywhere.
8. Completed/shadow fields are rejected via `hasAll`/`hasOnly` on create and `affectedKeys().hasOnly(...)` on update.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-user read**: Authenticated user `alice` tries to `get /users/bob/tasks/t1` → DENIED.
2. **Cross-user list**: Authenticated user `alice` tries to `list /users/bob/expenses` → DENIED.
3. **Owner spoofing on create**: `alice` creates `/users/alice/goals/g1` with `ownerId: "bob"` → DENIED.
4. **Shadow field injection**: `alice` creates `/users/alice/tasks/t1` with extra field `isAdmin: true` → DENIED.
5. **Unverified email write**: Token has `email_verified: false` attempting `create /users/alice/tasks/t1` → DENIED.
6. **ID poisoning**: `alice` creates `/users/alice/habits/bad id with spaces!!!` → DENIED.
7. **Timestamp forgery**: `alice` creates `/users/alice/tasks/t1` with client-supplied `createdAt` != `request.time` → DENIED.
8. **Immutable field mutation**: `alice` updates `/users/alice/tasks/t1` attempting to modify `ownerId` or `createdAt` → DENIED.
9. **Oversized string DoS**: `alice` creates `/users/alice/journalEntries/j1` with 10KB `content` (>2500 limit) → DENIED.
10. **Unbounded array injection**: `alice` creates `/users/alice/habits/h1` with 200 items in `completedDates` (>120 limit) → DENIED.
11. **Invalid enum / value poisoning**: `alice` creates `/users/alice/goals/g1` with `priority: "extreme"` or `progress: 999` → DENIED.
12. **Orphan message without parent conversation**: `alice` creates `/users/alice/conversations/nonexistent/messages/m1` → DENIED.
