# DOMORA Phase 1 — Security Specification

## 1. Data Invariants
1. **Default Deny**: All paths are denied unless explicitly matched and verified.
2. **Tenant Isolation**: Every condominium, building, apartment, villa, invitation, and audit log carries an immutable `companyId`. Reads and writes require matching the authenticated user's active `companyId` (or verified super admin status).
3. **Zero Privilege Escalation**: A user creating their own profile cannot assign `super_admin`. Role, `companyId`, and `status` changes require super admin or same-company admin (never elevating to `super_admin`).
4. **Immutable Audit Logs**: `audit_logs` records can only be created by active authenticated users for their own `companyId` and `actorId == request.auth.uid`; updates and deletes are strictly forbidden.
5. **Relational Integrity**: Buildings, apartments, and villas verify parent condominium (and building, for apartments) existence and matching `companyId` on creation.
6. **Temporal Integrity**: `createdAt` and `updatedAt` are validated against `request.time`.

## 2. Adversarial Scenarios ("Dirty Dozen")
1. Cross-tenant `condominiums` list without matching `companyId` -> DENIED.
2. Self-assigning `role: "super_admin"` during `users/{uid}` creation -> DENIED.
3. Unverified email attempting privileged super admin access -> DENIED.
4. Injecting a ghost field (`isVerified: true`) on `companies` create -> DENIED (`hasOnly`).
5. Modifying `companyId` or `ownerId` during `condominiums` update -> DENIED (immutable check).
6. Reading another company's `users/{otherUid}` PII profile -> DENIED.
7. Deleting or modifying an `audit_logs` entry -> DENIED.
8. Creating an `apartment` pointing to a `buildingId` from a different company -> DENIED.
9. Passing a 1500-character junk document ID -> DENIED (`isValidId`).
10. Spoofing `createdAt` with a backdated client timestamp -> DENIED (`== request.time`).
11. Suspended user attempting to create or edit condominiums -> DENIED (`status == 'active'`).
12. Company admin attempting to invite a `super_admin` -> DENIED (enum check excludes `super_admin`).
