# Security Specification — মেঘঝাঁপি (MEGHJHANPI)

## 1. Data Invariants
1. Only the allowlisted owner email (`raghib.rm2008@gmail.com`) with `request.auth.token.email_verified == true` may read or write any document under `/users/{ownerId}/**`.
2. Every document's path `{ownerId}` must match `request.auth.uid`, and its internal `ownerId` field must equal `request.auth.uid`.
3. `ownerId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must match `request.time`.
4. All document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. No unknown/shadow fields allowed on create (`keys().hasOnly(...)`) or update (`diff().affectedKeys().hasOnly(...)`).
6. File metadata `size` must be an integer `>= 0` and `<= 5368709120` (5 GB), `tags` array max length is 12.
7. Uploaded file binaries live strictly in Firebase Storage under `users/{uid}/files/{fileId}/...`, never as permanent base64 blobs inside Firestore.
8. Non-owner authenticated users and unauthenticated visitors receive `PERMISSION_DENIED` on every read/write/list path.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Read**: `auth = null` reading `/users/ownerUid/files/f1` -> DENIED.
2. **Wrong Email Authenticated**: `auth.token.email = "other@gmail.com", email_verified = true` -> DENIED.
3. **Spoofed Unverified Email**: `auth.token.email = "raghib.rm2008@gmail.com", email_verified = false` -> DENIED.
4. **Path/Owner UID Mismatch**: `auth.uid = "uidA"` writing to `/users/uidB/files/f1` -> DENIED.
5. **Shadow Field Injection on Create**: adding `isAdmin: true` or `publicShare: true` to a `FileItem` -> DENIED.
6. **Shadow Field Injection on Update**: updating `storagePath` during a rename action -> DENIED.
7. **ID Poisoning**: creating a folder with ID `"a".repeat(200)` or `"../etc"` -> DENIED.
8. **Type Poisoning**: setting `file.size = "huge"` or `file.size = -10` -> DENIED.
9. **Tag Array Bomb**: setting `file.tags` with 50 items -> DENIED.
10. **Immutable Timestamp Forgery**: setting `createdAt` to a client-supplied past date -> DENIED.
11. **Owner Reassignment**: updating `folder.ownerId` to a different UID -> DENIED.
12. **Blanket List Query**: attempting `list` on `/users/otherUid/files` -> DENIED.
