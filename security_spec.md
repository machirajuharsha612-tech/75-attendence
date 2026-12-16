# AttendEase AI Security Specification

## 1. Data Invariants
1. **Identity Isolation**: A user may only read, list, create, update, or delete their own `/users/{userId}` document and subcollections (`/subjects`, `/attendanceLogs`, `/timetable`, `/notes`, `/reminders`, `/vaultFiles`), and must have a verified email (`request.auth.token.email_verified == true`).
2. **Master Gate Parent Existence**: Subcollection records under `/users/{userId}/...` cannot exist without a valid parent `/users/{userId}` document (checked via `exists()` or `existsAfter()`).
3. **Immutable Ownership & Timestamps**: `ownerId` (or `uid` on `/users/{userId}`) and `createdAt` cannot be modified after creation, and `createdAt`/`updatedAt` must equal `request.time`.
4. **Numeric Domain Integrity**: `targetAttendance` is bounded between 65 and 95; `attended >= 0`, `total >= 0`, and `attended <= total <= 500`.
5. **Bounded Strings & Arrays**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), all string fields have explicit `.size()` bounds, and `tags` arrays in notes are bounded to `<= 10` items with string type checks.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B attempts `get` on `/users/userA/subjects/sub1`.
2. **Cross-Tenant List**: User B attempts `list` on `/users/userA/notes` without matching `ownerId`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` writes to `/users/{uid}/subjects/sub1`.
4. **Owner Spoofing on Create**: User A writes `/users/userA/subjects/sub1` with `ownerId: "userB"`.
5. **Shadow / Ghost Field Injection**: User A creates a subject with extra field `isAdmin: true`.
6. **ID Poisoning**: User A writes to `/users/userA/subjects/invalid$id#123` or 200-char ID.
7. **Attendance Math Tampering**: User A creates a subject with `attended: 25, total: 10` (`attended > total`).
8. **Target Range Bypass**: User A sets `targetAttendance: 150` or `10` on `/users/userA`.
9. **Client Timestamp Forgery**: User A writes `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()`.
10. **Immutable Field Mutation**: User A updates `createdAt` or `ownerId` on an existing note.
11. **Unbounded Array / Payload Exhaustion**: User A creates a note with 25 tags or 100KB content.
12. **Orphan Subcollection Write**: User A creates a timetable slot when `/users/userA` does not exist and is not created in the same batch.
