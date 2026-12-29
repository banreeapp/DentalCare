# Security Specification — Don Phut DentalCare

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unmapped Firestore path is denied (`allow read, write: if false`).
2. **RBAC Identity Integrity**: No user may assign or escalate their own role (`admin`, `dentist`, `staff`) during profile creation or update; self-registration is strictly locked to `role == 'patient'`. Only verified admins (`banreeapp@gmail.com` or existing admin doc with `email_verified == true`) may promote staff accounts.
3. **PII Isolation**: Patient medical records (`patients`, `treatments`) and staff queue items (`queues`) are readable only by verified hospital staff/dentists or the verified patient owning that record (`ownerUid` / `patientUid == request.auth.uid`). The public TV board (`queue_public_board`) contains zero CID, phone, or clinical diagnosis fields.
4. **Immutable Ownership & Temporal Integrity**: `createdAt`, `uid`, `ownerUid`, and `createdByUid` cannot be forged or overwritten on update; server timestamps (`request.time`) are enforced on `createdAt` and `updatedAt`.
5. **Action-Scoped Updates & Terminal Locking**: Patients may only cancel their own `pending` or `confirmed` appointments (`affectedKeys().hasOnly(['status', 'updatedAt'])`) and cannot modify `completed` or `checked_in` appointments.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Privilege Escalation on Create**: Patient creates `/users/{uid}` with `role: "admin"`. Expected: `PERMISSION_DENIED`.
2. **Role Tampering on Update**: Patient updates `/users/{uid}` changing `role: "dentist"` alongside `displayName`. Expected: `PERMISSION_DENIED`.
3. **Unverified Email Spoof**: Attacker signs in with `email: "banreeapp@gmail.com"` and `email_verified: false`. Expected: `PERMISSION_DENIED`.
4. **Ghost Field / Shadow Update**: Staff or patient includes unexpected field `isVerified: true` on `appointments` update. Expected: `PERMISSION_DENIED`.
5. **Cross-Patient PII Read**: Patient A attempts `get` on Patient B's `/patients/{hnB}` or `list` `/patients` without `ownerUid == uid`. Expected: `PERMISSION_DENIED`.
6. **Unauthorized Clinical Note Entry**: Patient attempts `create` on `/treatments/{id}` to forge dental history. Expected: `PERMISSION_DENIED`.
7. **ID Poisoning**: Attacker writes document with 300-character ID or invalid characters (`../admin`). Expected: `PERMISSION_DENIED`.
8. **Payload Bloat (Denial of Wallet)**: Attacker writes 50KB `clinicalNote` or 2KB `patientName`. Expected: `PERMISSION_DENIED`.
9. **Appointment Status Shortcutting**: Patient updates `/appointments/{id}` directly from `pending` to `completed`. Expected: `PERMISSION_DENIED`.
10. **Terminal State Mutation**: Patient attempts to cancel an appointment that is already `completed`. Expected: `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Client submits `createdAt` backdated to 2020 instead of `request.time`. Expected: `PERMISSION_DENIED`.
12. **Blanket Query Scraping**: Patient attempts `list` on `/queues` or `/line_notifications` without staff role or ownership filter. Expected: `PERMISSION_DENIED`.
