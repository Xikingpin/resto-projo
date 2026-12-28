# ADR-0003: Restaurant Membership Management Authorization Matrix

- **Status:** Accepted
- **Date:** 2026-12-29
- **Related issue:** [#41 - Implement restaurant staff and membership management API](https://github.com/Xikingpin/resto-projo/issues/41)
- **Related domain decision:** [ADR-0002 - Restaurant and Membership Domain Model](0002-restaurant-membership-domain.md)
- **Security reference:** [Application Security Baseline](../security/security-baseline.md)

## Context

Resto Pro separates global user identity from restaurant-specific membership. A user's role and access status belong to the membership connecting that user to a particular restaurant.

ADR-0002 establishes the initial role boundaries:

- An Owner has ultimate authority over the restaurant, including management of Administrator and Staff memberships.
- An Administrator manages ordinary restaurant settings and Staff memberships, but cannot assign or manage Administrator or Owner roles.
- Staff cannot manage memberships or ownership.

Issue #41 implements the restaurant membership-management API. A precise authorization contract is required for listing memberships, retrieving individual memberships, adding existing users, changing roles, and managing membership lifecycle states.

This decision approves the membership-management permission matrix only. It does not define every permission for future restaurant features or operational workflows.

## Decision

### 1. Default-deny membership authorization

Every membership operation must evaluate:

1. The authenticated user from the trusted server-side session.
2. The requested restaurant and its operational status.
3. The caller's active membership in that restaurant.
4. The caller's restaurant-specific role.
5. The target membership and its role and lifecycle status, where applicable.
6. The exact operation being requested.

Client-supplied user IDs, roles, membership statuses, and creator IDs are never authorization evidence.

All membership access is restaurant-scoped. A membership identifier from another restaurant must not disclose or modify that membership.

### 2. Approved membership-management permission matrix

The following matrix applies to the Issue #41 membership API.

| Operation | Owner | Administrator | Staff |
|---|---|---|---|
| List the restaurant roster | All memberships | Staff memberships only | Denied |
| Retrieve an individual membership | Any membership in the restaurant | Staff memberships only | Denied |
| Add an existing user as Staff | Allowed | Allowed | Denied |
| Add an existing user as Administrator | Allowed | Denied | Denied |
| Change an active non-Owner membership between Administrator and Staff | Allowed | Denied | Denied |
| Suspend a Staff membership | Allowed | Allowed | Denied |
| Reactivate a suspended or revoked Staff membership | Allowed | Allowed | Denied |
| Revoke an active or suspended Staff membership | Allowed | Allowed | Denied |
| Suspend, reactivate, or revoke an Administrator membership | Allowed | Denied | Denied |
| Change, suspend, revoke, or reactivate the Owner membership through ordinary membership endpoints | Denied | Denied | Denied |

The Owner's roster view includes Owner, Administrator, and Staff membership records, including retained lifecycle states.

The Administrator's roster view includes Staff memberships only. It does not reveal Owner or Administrator membership records. An Administrator may retrieve and manage Staff memberships only.

Staff cannot list the roster or retrieve membership details through these management endpoints.

An Administrator cannot promote Staff to Administrator, assign the Owner role, manage an Administrator membership, or perform an Owner-only operation.

Only the Owner may change the role of an active non-Owner membership. Ordinary role changes can assign only Administrator or Staff.

### 3. Preserve lifecycle and ownership integrity

Membership lifecycle operations are logical state transitions:

| Operation | Permitted source status | Result |
|---|---|---|
| Suspend | active | suspended |
| Reactivate | suspended or revoked | active |
| Revoke | active or suspended | revoked |

A pending membership cannot be transitioned by these Issue #41 lifecycle endpoints.

Membership rows are retained rather than physically deleted. The unique restaurant/user relationship remains authoritative. Attempting to create another membership for a user who already has a membership row, including a suspended or revoked row, is a conflict.

A suspended or revoked membership must be reactivated through its existing membership ID rather than duplicated.

The Owner membership is protected from ordinary role changes, suspension, revocation, and reactivation through these endpoints.

Ownership transfer is a separate high-risk workflow. It must follow the explicit acceptance and transactional requirements in ADR-0002. Issue #41 does not implement ownership transfer.

Restaurant and membership state changes must be performed transactionally. A membership change and its corresponding audit event must commit or roll back together.

### 4. Restrict account discovery

The add-member operation accepts the normalized email address of an existing registered account. It does not create user accounts or send invitations.

There is no public or restaurant-wide global user-directory endpoint. A restaurant manager may add an existing user only through an authorized, restaurant-scoped membership operation.

Unknown accounts must not disclose information outside the permitted operation. Client-supplied user identity must not override the authenticated actor.

### 5. Audit membership changes

Successful membership additions, role changes, suspensions, reactivations, and revocations must append an audit event in the same database transaction as the membership mutation.

Audit events record the trusted actor, actor role, event type, before/after role and status, server-generated request ID, and occurrence time.

Audit history is append-only. The application role may read and insert audit events but must not update or delete them.

### 6. Keep broader product permissions separate

This ADR approves the role boundaries and permissions for restaurant membership management only.

Permissions for future restaurant operations, such as menus, orders, payroll, scheduling, and other staff workflows, remain separate product and authorization decisions.

Unspecified permissions remain denied until explicitly documented and approved.

## Consequences

### Positive

- Membership visibility is explicitly limited by restaurant role.
- Administrators can manage Staff without gaining control over other Administrators or the Owner.
- Staff cannot acquire membership-management authority.
- Ownership remains protected from ordinary membership lifecycle operations.
- Membership history and audit events are retained.
- API tests can verify a stable, explicit authorization contract.

### Responsibilities

- Backend repositories and services must enforce this matrix independently of frontend behavior.
- API documentation must describe the exact permissions and response boundaries.
- Automated tests must exercise allowed and denied operations for every role.
- Future changes to this matrix require a reviewed decision update and corresponding tests.

## Approval

The project maintainer approves this membership-management authorization matrix for Issue #41.

- [x] Owner management boundaries documented.
- [x] Administrator Staff-only management boundary documented.
- [x] Staff membership-management restrictions documented.
- [x] Roster visibility boundaries documented.
- [x] Lifecycle and ownership protections documented.
- [x] Audit and tenant-isolation requirements documented.
