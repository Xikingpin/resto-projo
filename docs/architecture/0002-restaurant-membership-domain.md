# ADR-0002: Restaurant and Membership Domain Model

- **Status:** Proposed
- **Date:** 2026-12-23
- **Related issue:** [#16 - Define restaurant, membership and role architecture](https://github.com/Xikingpin/resto-projo/issues/16)
- **Related decisions:** [ADR-0001 - Backend Architecture and Technology](0001-backend-architecture.md)
- **Domain specification:** [Restaurant and Membership Domain Model](../database/restaurants-and-memberships.md)

## Context

Resto Pro needs to support multiple restaurants and multiple people working within each restaurant.

A person may own one restaurant and work at another. A restaurant may have an Owner, Administrators, and Staff. The same person may therefore have different responsibilities in different restaurants.

The existing `users` table represents global account identity and authentication. It is not a restaurant staff directory and does not represent restaurant-specific authorization.

The architecture must preserve that separation while establishing clear rules for:

- Restaurant ownership.
- User-to-restaurant membership.
- Restaurant-specific roles.
- Membership and restaurant lifecycle.
- Ownership transfer.
- Tenant isolation and backend authorization.
- Future invitations for people who do not yet have accounts.

This decision defines the domain and its database design. It does not implement migrations, APIs, frontend interfaces, invitations, or fine-grained operational permissions.

## Decision

### 1. Separate global identity from restaurant membership

The existing `users` entity remains the global identity record.

A user has no global restaurant role and does not belong to a single restaurant by virtue of having an account.

Restaurant access is represented by a separate `restaurant_memberships` entity linking a user to a restaurant.

This is a many-to-many relationship:

- One user may have memberships in many restaurants.
- One restaurant may have memberships for many users.
- Each user may have at most one current membership in a given restaurant.

The membership is the source of truth for the user's role and status within that restaurant.

### 2. Represent ownership through membership

Ownership is represented by a membership whose role is `owner`.

A separate `owner_id` column on the restaurant is rejected because it would duplicate ownership state and create the possibility of disagreement between the restaurant record and its Owner membership.

Each active restaurant must have exactly one active Owner membership.

The database will enforce the at-most-one rule with a partial unique index on `restaurant_id` for memberships where `role = 'owner'` and `status = 'active'`.

The Owner role must always have active status.

The at-least-one rule cannot be guaranteed by that unique index alone. Application transactions must preserve it during restaurant creation, ownership transfer, and any future operation that changes an Owner membership.

### 3. Create the restaurant and initial Owner atomically

Restaurant creation and creation of the creator's Owner membership must occur in one database transaction.

The transaction:

1. Inserts the restaurant.
2. Records the authenticated creator in `created_by_user_id`.
3. Inserts the creator's active Owner membership.
4. Commits only when both records are successfully created.

A failure in either operation must roll back the entire transaction.

`created_by_user_id` is immutable creation provenance. It is not a second ownership field and does not change when ownership transfers.

### 4. Use three restaurant-specific roles

The initial role set is:

- `owner`
- `administrator`
- `staff`

Roles belong to memberships, not users.

**Owner**

The Owner has ultimate authority over the restaurant, including management of Administrator memberships, ownership transfer, and restaurant suspension or archival.

**Administrator**

An Administrator manages ordinary restaurant settings and Staff memberships. Administrators cannot assign or manage Administrator or Owner roles, transfer ownership, or archive the restaurant.

**Staff**

Staff perform operational work permitted by future product-specific permissions. Staff cannot manage memberships or ownership.

This is a baseline authorization boundary, not a complete permission catalogue. Unspecified or ungranted actions are denied by default.

Role values will be stored as text and constrained with database check constraints rather than PostgreSQL native ENUM types. This allows future role changes through ordinary migrations without requiring enum-specific migration handling.

### 5. Define explicit lifecycle states

Restaurant status:

- `active`
- `suspended`
- `archived`

Membership status:

- `pending`
- `active`
- `suspended`
- `revoked`

Only active memberships grant normal restaurant access. The restaurant must also be in a state that permits the requested operation.

A pending membership represents an existing registered user who has not completed the membership acceptance process. An unregistered invitee is represented by a separate future invitation entity.

Revoked memberships are retained rather than hard-deleted. Re-adding the same user reuses the existing membership row, preserving the unique restaurant/user relationship. A future audit-event model will preserve the history of transitions.

### 5.1 Restaurant archival semantics

The `DELETE /api/v1/restaurants/:id` endpoint represents logical archival, not physical deletion of the restaurant record.

The operation must:

1. Be authorized by the restaurant's active Owner.
2. Change the restaurant status to `archived`.
3. Retain the restaurant record, memberships, and related historical business records.
4. Avoid cascading deletion of memberships or dependent historical data.
5. Deny normal restaurant access and operations after archival.

There is no ordinary hard-delete endpoint for restaurants. Any future permanent data-erasure process must be designed separately with explicit legal, privacy, retention, and referential-integrity requirements.

### 6. Enforce membership uniqueness and referential integrity

The database will enforce:

- A unique `(restaurant_id, user_id)` membership pair.
- Valid role and membership status values.
- The Owner-active-status invariant.
- At most one active Owner per restaurant.
- Foreign keys from memberships to restaurants and users.
- Restrictive deletion behavior to avoid cascading away ownership or membership records.

Indexes will support lookups of a user's memberships and management of memberships within a restaurant.

Future restaurant-owned records must carry restaurant scope. Where one restaurant-owned record references another, composite foreign keys should be considered to prevent cross-restaurant references.

### 7. Make ownership transfer explicit and atomic

Ownership transfer is a high-risk operation and must not be implemented as an ordinary role update.

The transfer must:

1. Be initiated by the currently authorized Owner.
2. Target an existing active member of the same restaurant.
3. Require explicit acceptance by the recipient.
4. Lock the restaurant row while the transfer is performed.
5. Change the recipient's membership to Owner.
6. Explicitly determine the former Owner's resulting role or membership disposition.
7. Commit as one transaction while preserving exactly one active Owner.

The partial unique index prevents two active Owners. Transactional application logic and row locking preserve the at-least-one Owner invariant and serialize competing transfers.

The sole Owner cannot leave, be suspended, be revoked, or be demoted without a completed transfer.

### 8. Enforce tenant isolation in the backend

Authentication does not automatically grant access to every restaurant.

For each protected restaurant operation, the backend must verify:

- The authenticated user.
- The requested restaurant.
- The restaurant's operational status.
- The user's active membership in that restaurant.
- The membership role and any additional permission required for the operation.

The user's identity must be derived from the trusted server-side session, specifically `req.authenticatedUser.id`. Client-supplied user IDs, role values, and membership status are not authorization evidence.

Restaurant-scoped queries must constrain the restaurant and verify the caller's active membership. The frontend must never be relied upon to enforce tenant isolation.

The current PostgreSQL application role is not tenant-aware. Ordinary database privileges and foreign-key constraints do not provide row-level tenant authorization by themselves.

This decision therefore requires explicit backend authorization and restaurant-scoped data access. PostgreSQL Row-Level Security is deferred. It may be evaluated later as defense in depth, with transaction-local tenant context and pooled-connection leakage tested before adoption.

### 9. Keep invitations separate from memberships

Invitations to people without accounts will use a future `restaurant_invitations` entity.

An invitation is scoped to a restaurant and normalized email address. It records the intended role, inviter, token hash, status, and expiry.

An invitation does not create a placeholder user. Acceptance must verify the invited email against the accepting account and then create or activate the corresponding membership.

Only an Owner may invite an Administrator. An Owner or Administrator may invite Staff.

Invitation delivery, token processing, and acceptance endpoints are outside this decision's implementation scope.

## Alternatives considered

### A. Store `restaurant_id` and role on `users`

**Rejected.**

This would restrict a user to one restaurant or require awkward multi-value role structures. It would also incorrectly make restaurant-specific authorization part of global identity.

### B. Store `owner_id` on `restaurants` as the ownership source of truth

**Rejected.**

This would duplicate ownership state if an Owner membership also exists. The two values could disagree, requiring additional synchronization rules.

Ownership is instead represented by the Owner membership.

### C. Use a separate owners table

**Rejected for the initial model.**

A separate ownership relationship would introduce another relationship to synchronize with restaurant memberships. The membership model already supports ownership and ordinary staff roles.

### D. Hard-delete memberships when access is removed

**Rejected.**

Hard deletion loses the current relationship's history and makes reactivation and auditability more difficult. Revocation and suspension provide explicit lifecycle states while retaining the record.

### E. Create user accounts automatically when someone is invited

**Rejected.**

An invitation is not proof that an account exists or that the invited person has accepted access. Invitations are modeled separately and create memberships only after valid acceptance.

### F. Rely on frontend filtering or the database application role for tenant isolation

**Rejected.**

Frontend filtering is not an authorization boundary. The current application database role does not identify the authenticated user or their restaurant memberships. Backend authorization and restaurant-scoped queries are required.

### G. Introduce PostgreSQL Row-Level Security immediately

**Deferred.**

RLS could provide defense in depth, but it requires a carefully designed tenant context for pooled connections and transaction boundaries. The initial design uses explicit backend checks and scoped queries. RLS can be evaluated in a separate decision once its operational guarantees can be tested.

## Consequences

### Positive

- A user can participate in multiple restaurants.
- A restaurant can have multiple users with distinct responsibilities.
- Roles are scoped to the relationship where they apply.
- Ownership has one canonical representation.
- Database constraints protect key relationship invariants.
- Ownership transfer has explicit transactional guarantees.
- Tenant authorization requirements are defined before restaurant APIs are implemented.
- Future invitations do not require fake user accounts.
- Revocation and archival preserve records for future auditability.

### Trade-offs and responsibilities

- Every protected restaurant operation must perform membership and role checks.
- Restaurant-scoped repository methods must consistently constrain their queries.
- Ownership transfer requires careful transaction design, locking, and tests.
- Exactly-one-owner enforcement is partly an application-level invariant.
- Membership rows represent current state; a separate audit-event model will be needed for a complete transition history.
- Fine-grained Staff permissions remain a future product and architecture decision.
- RLS is not part of the initial implementation.

## Implementation boundaries

This ADR and its companion database specification define architecture only.

No schema migrations, repository changes, API routes, frontend staff-management interfaces, invitation workflows, or fine-grained permission enforcement are introduced by Issue #16.

Implementation should proceed through separately scoped issues after this design is reviewed and accepted.

## References

- [ADR-0001: Backend Architecture and Technology](0001-backend-architecture.md)
- [Restaurant and Membership Domain Model](../database/restaurants-and-memberships.md)
- [Issue #16: Define restaurant, membership and role architecture](https://github.com/Xikingpin/resto-projo/issues/16)
