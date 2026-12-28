# Restaurant Membership Management API

**Status:** Implemented API reference
**Scope:** Restaurant-scoped membership management
**Base path:** `/api/v1`

This document describes the restaurant membership endpoints, their authorization boundaries, accepted request bodies, lifecycle transitions, and externally visible errors.

The API manages memberships for users who already have registered accounts. It does not implement account creation, invitations, email delivery, or ownership transfer.

## Authentication and request security

All endpoints require an authenticated application session.

State-changing requests must satisfy the application's CSRF validation and trusted-origin security checks. The acting user and their role are derived from the authenticated server-side session and restaurant membership.

The API does not accept client-supplied actor identities, actor roles, lifecycle timestamps, creator identities, or audit metadata as authoritative values.

An active restaurant is required. Inactive or inaccessible restaurants are not exposed through these endpoints.

## Approved permission matrix

The following matrix applies to the membership-management endpoints in this document.

| Operation | Owner | Administrator | Staff |
| --- | --- | --- | --- |
| List memberships | All memberships | Staff memberships only | Denied |
| Retrieve a membership | Any membership | Staff memberships only | Denied |
| Add Staff | Allowed | Allowed | Denied |
| Add Administrator | Allowed | Denied | Denied |
| Change an active non-Owner role | Allowed | Denied | Denied |
| Suspend Staff | Allowed | Allowed | Denied |
| Reactivate Staff | Allowed | Allowed | Denied |
| Revoke Staff | Allowed | Allowed | Denied |
| Suspend, reactivate, or revoke Administrator | Allowed | Denied | Denied |
| Change or manage the Owner membership through these endpoints | Denied | Denied | Denied |

An Administrator's roster view is limited to Staff memberships. An authorized Administrator receives an empty array when no Staff memberships exist.

Only an Owner may change the role of an active non-Owner membership. The permitted role values are `administrator` and `staff`.

The Owner membership cannot be changed through these endpoints. Ownership transfer is a separate workflow requiring its own approved process.

## Endpoint summary

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/v1/restaurants/:restaurantId/memberships` | List memberships visible to the caller |
| GET | `/api/v1/restaurants/:restaurantId/memberships/:membershipId` | Retrieve one visible membership |
| POST | `/api/v1/restaurants/:restaurantId/memberships` | Add an existing registered user |
| PATCH | `/api/v1/restaurants/:restaurantId/memberships/:membershipId` | Change an eligible membership role |
| POST | `/api/v1/restaurants/:restaurantId/memberships/:membershipId/suspend` | Suspend an eligible membership |
| POST | `/api/v1/restaurants/:restaurantId/memberships/:membershipId/reactivate` | Reactivate an eligible membership |
| DELETE | `/api/v1/restaurants/:restaurantId/memberships/:membershipId` | Revoke an eligible membership |

## Membership response shape

Membership responses expose membership information and a restricted user profile. Password hashes, membership creator IDs, session data, and internal database fields are not exposed.

### Example membership

```json
{
  "id": "00000000-0000-4000-8000-000000000010",
  "restaurant_id": "00000000-0000-4000-8000-000000000020",
  "role": "staff",
  "status": "active",
  "created_at": "2026-12-29T10:00:00.000Z",
  "updated_at": "2026-12-29T10:00:00.000Z",
  "activated_at": "2026-12-29T10:00:00.000Z",
  "suspended_at": null,
  "revoked_at": null,
  "user": {
    "id": "00000000-0000-4000-8000-000000000030",
    "name": "Example Staff Member",
    "email": "staff@example.test"
  }
}
```

The identifiers and timestamps above are illustrative.

## List restaurant memberships

### GET `/api/v1/restaurants/:restaurantId/memberships`

Returns membership records visible to the authenticated caller within the active restaurant.

- Owner: all memberships.
- Administrator: Staff memberships only.
- Staff: denied.

An authorized Administrator receives an empty array when no Staff memberships exist. An unauthorized or inaccessible restaurant returns not found.

**Success:** `200 OK`

```json
{
  "data": {
    "memberships": []
  }
}
```

## Retrieve an individual membership

### GET `/api/v1/restaurants/:restaurantId/memberships/:membershipId`

Retrieves a membership only when it belongs to the requested restaurant and is visible under the caller's role.

- Owner: any membership in the restaurant.
- Administrator: Staff memberships only.
- Staff: denied.

Missing, cross-restaurant, and out-of-scope membership identifiers share the same not-found response.

**Success:** `200 OK`

```json
{
  "data": {
    "membership": {
      "id": "00000000-0000-4000-8000-000000000010",
      "restaurant_id": "00000000-0000-4000-8000-000000000020",
      "role": "staff",
      "status": "active",
      "created_at": "2026-12-29T10:00:00.000Z",
      "updated_at": "2026-12-29T10:00:00.000Z",
      "activated_at": "2026-12-29T10:00:00.000Z",
      "suspended_at": null,
      "revoked_at": null,
      "user": {
        "id": "00000000-0000-4000-8000-000000000030",
        "name": "Example Staff Member",
        "email": "staff@example.test"
      }
    }
  }
}
```

## Add an existing registered user

### POST `/api/v1/restaurants/:restaurantId/memberships`

Adds an existing registered account to the restaurant as an active Administrator or Staff member, according to the permission matrix.

**Request:**

```json
{
  "email": "staff@example.com",
  "role": "staff"
}
```

Rules:

- Owner may add Administrator or Staff.
- Administrator may add Staff only.
- Staff cannot add memberships.
- Email addresses are trimmed and normalized to lowercase.
- The target account must already exist.
- Unknown accounts return the generic membership not-found response.
- Additional body properties, including `userId`, `actorUserId`, `status`, and creator fields, are rejected.
- The endpoint does not create an account or send an invitation.

**Success:** `201 Created`

```json
{
  "data": {
    "membership": {
      "id": "00000000-0000-4000-8000-000000000010",
      "restaurant_id": "00000000-0000-4000-8000-000000000020",
      "role": "staff",
      "status": "active",
      "created_at": "2026-12-29T10:00:00.000Z",
      "updated_at": "2026-12-29T10:00:00.000Z",
      "activated_at": "2026-12-29T10:00:00.000Z",
      "suspended_at": null,
      "revoked_at": null,
      "user": {
        "id": "00000000-0000-4000-8000-000000000030",
        "name": "Example Staff Member",
        "email": "staff@example.com"
      }
    }
  }
}
```

The database enforces one membership row per restaurant/user pair. If the user already has a membership row, including a suspended or revoked row, a new membership cannot be created.

A duplicate attempt returns `409 MEMBERSHIP_CONFLICT`. A retained membership must be reactivated through its existing membership ID rather than duplicated.

## Change a membership role

### PATCH `/api/v1/restaurants/:restaurantId/memberships/:membershipId`

Only an Owner may change the role of an active non-Owner membership.

**Request:**

```json
{
  "role": "administrator"
}
```

Permitted values:

- `administrator`
- `staff`

Rules:

- Only active memberships can be changed.
- The Owner membership cannot be changed.
- Administrators cannot change membership roles.
- Staff cannot change membership roles.
- A same-role request returns a membership conflict.
- Caller-supplied lifecycle and creator fields are rejected.

**Success:** `200 OK`

```json
{
  "data": {
    "membership": {}
  }
}
```

The membership object follows the response shape defined above.

## Suspend a membership

### POST `/api/v1/restaurants/:restaurantId/memberships/:membershipId/suspend`

Suspends an active non-Owner membership.

Permissions:

- Owner: may suspend Administrator or Staff.
- Administrator: may suspend Staff only.
- Staff: denied.

The request body may be omitted or be an empty JSON object:

```json
{}
```

Client-supplied status, timestamps, and audit metadata are rejected.

A successful transition changes `status` to `suspended` and sets `suspended_at`.

**Success:** `200 OK`

```json
{
  "data": {
    "membership": {}
  }
}
```

## Reactivate a membership

### POST `/api/v1/restaurants/:restaurantId/memberships/:membershipId/reactivate`

Reactivates a suspended or revoked non-Owner membership.

Permissions:

- Owner: may reactivate Administrator or Staff.
- Administrator: may reactivate Staff only.
- Staff: denied.

The request body may be omitted or be an empty JSON object.

A successful transition changes `status` to `active` and updates `activated_at`.

Reactivation does not create a new membership row.

**Success:** `200 OK`

```json
{
  "data": {
    "membership": {}
  }
}
```

## Revoke a membership

### DELETE `/api/v1/restaurants/:restaurantId/memberships/:membershipId`

Revokes a membership logically. It does not physically delete the membership row.

Permissions:

- Owner: may revoke Administrator or Staff.
- Administrator: may revoke Staff only.
- Staff: denied.

The request body may be omitted or be an empty JSON object. Caller-supplied lifecycle or audit metadata is rejected.

Only active or suspended memberships can be revoked. Revocation changes `status` to `revoked` and sets `revoked_at`.

The Owner membership cannot be revoked through this endpoint.

**Success:** `200 OK`

```json
{
  "data": {
    "membership": {}
  }
}
```

## Lifecycle and audit behavior

Membership lifecycle transitions are:

| Operation | Required current status | Result |
| --- | --- | --- |
| Suspend | active | suspended |
| Reactivate | suspended or revoked | active |
| Revoke | active or suspended | revoked |

Invalid lifecycle transitions return `409 MEMBERSHIP_CONFLICT`.

Membership creation, role changes, suspension, reactivation, and revocation append corresponding audit events in the same database transaction as the membership mutation.

The audit record uses the authenticated actor, the server-verified actor role, before/after membership state, and the server-generated request ID.

Client-supplied request IDs or audit metadata are not trusted.

A failed audit insertion must roll back the membership mutation. Audit records are append-only.

Ownership transfer is outside this API and must use a separately approved transactional workflow.

## HTTP errors

| HTTP status | Error code | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Invalid UUID, request body, role, email, or unexpected field |
| 401 | `UNAUTHENTICATED` | A valid authenticated session is required |
| 403 | `CSRF_TOKEN_INVALID` or shared origin security error | State-changing request failed security validation |
| 404 | `MEMBERSHIP_NOT_FOUND` | Restaurant or membership is missing, inactive, outside the caller's visibility, or inaccessible |
| 409 | `MEMBERSHIP_CONFLICT` | Duplicate membership or invalid lifecycle/role transition |
| 500 | `INTERNAL_SERVER_ERROR` | Unexpected server-side failure |

Not-found responses deliberately conceal cross-restaurant references and membership records outside the caller's permitted scope.

Unexpected database and internal errors must not expose SQL, constraint names, database details, stack traces, or credentials.

## Related documentation

- [ADR-0003: Restaurant Membership Management Authorization Matrix](../../../docs/architecture/0003-membership-management-authorization.md)
- [ADR-0002: Restaurant and Membership Domain Model](../../../docs/architecture/0002-restaurant-membership-domain.md)
- [Application Security Baseline](../../../docs/security/security-baseline.md)
- [Authentication Sessions](auth-sessions.md)
