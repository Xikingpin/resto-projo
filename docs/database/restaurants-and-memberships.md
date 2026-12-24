# Restaurant and Membership Domain Model

**Status:** Proposed architecture for Issue #16
**Scope:** Domain and database design only. This document does not implement migrations, APIs, invitations, or authorization middleware.

## 1. Purpose

Resto Pro supports multiple independently managed restaurants. A person may own or work at more than one restaurant, and a restaurant may have multiple users with different responsibilities.

The domain therefore separates:

- **User identity:** a person’s global account and authentication identity.
- **Restaurant:** an independently managed business entity.
- **Restaurant membership:** the relationship between one user and one restaurant, including that user's restaurant-specific role and membership status.

A user's account is not itself a restaurant role. Roles belong to memberships, not to the global user record.

## 2. Entity relationships

The core relationship is many-to-many:

- One user can have memberships in multiple restaurants.
- One restaurant can have memberships for multiple users.
- Each user can have at most one current membership row for a given restaurant.
- Each membership has one role and one lifecycle status.

Conceptual relationship:

`users 1 ── many restaurant_memberships many ── 1 restaurants`

The existing `users` table remains the global identity store. It must not gain a `restaurant_id`, a restaurant-specific role, or a global Owner/Administrator/Staff field.

There is no public global user directory. Restaurant staff views are scoped to the relevant restaurant and expose only the profile information needed for that task.

## 3. Restaurants

A restaurant is an independently managed tenant in the application.

### 3.1 Proposed attributes

| Attribute | Type | Required | Meaning |
|---|---|---:|---|
| `id` | UUID | Yes | Primary key |
| `name` | TEXT | Yes | Non-empty restaurant name, trimmed before storage |
| `status` | TEXT | Yes | `active`, `suspended`, or `archived` |
| `created_by_user_id` | UUID | Yes | User who originally created the restaurant |
| `created_at` | TIMESTAMPTZ | Yes | Creation time |
| `updated_at` | TIMESTAMPTZ | Yes | Last update time |

The table should use a UUID primary key, a foreign key from `created_by_user_id` to `users(id)`, and a check constraint restricting restaurant status to the defined values.

`created_by_user_id` records immutable creation provenance. It is not the canonical current owner. Current ownership is represented by an Owner membership.

Restaurant names are not globally unique. Different businesses may legitimately use the same name. Any future uniqueness requirement should be based on an explicit business rule and scope.

Optional business-profile attributes such as address, phone, website, description, and branding are outside this domain decision. They should be introduced when their product requirements are defined.

### 3.2 Restaurant lifecycle

| Status | Meaning | Normal operations |
|---|---|---|
| `active` | Restaurant is operating in the application | Permitted subject to membership and role authorization |
| `suspended` | Restaurant access has been temporarily disabled | Denied; only explicitly authorized recovery or support workflows may proceed |
| `archived` | Restaurant is no longer operational in the application | Denied for normal operations; historical records are retained |

Suspension and archival must not silently delete memberships or historical business data. Restoration from suspension should be an explicit authorized action. Archived restaurants are retained for historical integrity rather than hard-deleted as an ordinary lifecycle operation.

## 4. Restaurant memberships

A membership connects one existing user to one restaurant. It is the source of truth for that user's role and access status within that restaurant.

### 4.1 Proposed attributes

| Attribute | Type | Required | Meaning |
|---|---|---:|---|
| `id` | UUID | Yes | Primary key |
| `restaurant_id` | UUID | Yes | Restaurant to which the membership belongs |
| `user_id` | UUID | Yes | User who holds the membership |
| `role` | TEXT | Yes | `owner`, `administrator`, or `staff` |
| `status` | TEXT | Yes | `pending`, `active`, `suspended`, or `revoked` |
| `created_by_user_id` | UUID | Yes | User who created the membership; initial Owner membership is self-created |
| `created_at` | TIMESTAMPTZ | Yes | Membership creation time |
| `updated_at` | TIMESTAMPTZ | Yes | Last membership update time |
| `activated_at` | TIMESTAMPTZ | No | Most recent activation time, when applicable |
| `suspended_at` | TIMESTAMPTZ | No | Most recent suspension time, when applicable |
| `revoked_at` | TIMESTAMPTZ | No | Revocation time, when applicable |

The table should have UUID primary key and foreign keys to `restaurants(id)` and `users(id)`. `created_by_user_id` also references `users(id)`.

Foreign keys should use restrictive deletion behavior rather than cascading deletion. Removing a user or restaurant must not accidentally erase ownership or membership history. Normal lifecycle operations use suspension, revocation, or archival instead of hard deletion.

### 4.2 Membership uniqueness

The database must enforce:

`UNIQUE (restaurant_id, user_id)`

This guarantees at most one current membership row for a user in a restaurant. It prevents duplicate memberships with conflicting roles or statuses.

The row represents the current relationship, not a complete history of every change. If the user is suspended, reactivated, or has a role changed, the same membership row is updated. A separate audit-event design can preserve the history of those transitions when implemented.

### 4.3 Membership status

| Status | Meaning | Access |
|---|---|---|
| `pending` | An existing registered user has been added but has not accepted or completed the membership process | None |
| `active` | Membership is accepted and enabled | Subject to role and restaurant status |
| `suspended` | Membership is temporarily disabled | None |
| `revoked` | Membership has ended | None |

A pending membership is for a user who already has an account. An invitation to an email address that does not yet have an account is a separate concept described in Section 9.

A revoked membership remains as a record. If the same user is later added again, the existing membership row is reactivated or updated rather than inserting a duplicate row.

The timestamps in this proposal identify the latest relevant lifecycle transitions. They do not replace a future append-only audit trail.

### 4.4 Role and status constraints

The database should enforce role values using a `CHECK` constraint:

- `owner`
- `administrator`
- `staff`

It should enforce membership status values using a `CHECK` constraint:

- `pending`
- `active`
- `suspended`
- `revoked`

Use text columns with check constraints rather than PostgreSQL native ENUM types. This keeps future role and lifecycle changes manageable through ordinary migrations.

An Owner membership must always have status `active`. A check constraint should reject an Owner membership in pending, suspended, or revoked status. Ownership changes must be performed as explicit transactions, not by temporarily placing the sole Owner in an invalid state.

## 5. Restaurant roles

Roles are assigned per membership. The same user can be an Owner in one restaurant, an Administrator in another, and Staff in a third.

### 5.1 Owner

The Owner is the accountable ownership authority for one restaurant.

The Owner may:

- View and manage the restaurant.
- Manage Administrator and Staff memberships.
- Assign or change membership roles, subject to the ownership rules.
- Initiate and approve ownership transfer.
- Suspend or archive the restaurant.
- Perform other explicitly owner-restricted actions.

Each restaurant must have exactly one active Owner membership.

### 5.2 Administrator

An Administrator manages the restaurant's ordinary operations and Staff access.

The Administrator may:

- View and update ordinary restaurant settings.
- Invite or add Staff.
- Suspend, revoke, or reactivate Staff memberships.
- Perform operational tasks explicitly permitted to Administrators.

An Administrator may not:

- Assign the Owner role.
- Assign or manage Administrator memberships.
- Transfer ownership.
- Suspend, revoke, or demote the Owner.
- Archive the restaurant.

An Administrator cannot promote Staff to Administrator. Only the Owner may grant or change Administrator access.

### 5.3 Staff

Staff members perform restaurant operations allowed by the application's future permission rules.

Staff cannot:

- Manage memberships or assign roles.
- Change ownership.
- Manage restaurant administrators.
- Suspend, revoke, or reactivate other members.

Staff operational permissions must be explicitly defined by future product requirements. An action not granted to Staff is denied by default.

### 5.4 Initial role/action boundary

| Action | Owner | Administrator | Staff |
|---|---:|---:|---:|
| View active restaurant | Yes | Yes | Yes |
| Update ordinary restaurant settings | Yes | Yes | No, unless explicitly granted |
| Add or manage Staff | Yes | Yes | No |
| Add or manage Administrators | Yes | No | No |
| Assign Owner role | Through ownership transfer only | No | No |
| Transfer ownership | Yes | No | No |
| Suspend or archive restaurant | Yes | No | No |
| Perform permitted operational tasks | Yes | Yes | Yes, as explicitly granted |

This is a high-level authorization boundary, not a complete permission catalogue. Fine-grained permissions and operational capabilities are outside Issue #16.

## 6. Ownership invariants

Ownership is represented by the Owner membership. There is no separate `owner_id` column on `restaurants`, because storing ownership in two places would create competing sources of truth.

The following invariants apply:

1. Every active restaurant has exactly one active Owner membership.
2. A restaurant must never have two active Owner memberships.
3. An Owner membership must always be active.
4. A user may own multiple restaurants.
5. A user may hold only one membership per restaurant.
6. The Owner cannot leave, be suspended, be revoked, or be demoted while they are the sole Owner.
7. Ownership transfer must not leave the restaurant without an active Owner.

### 6.1 Database enforcement

A partial unique index should enforce at most one active Owner per restaurant:

`UNIQUE (restaurant_id) WHERE role = 'owner' AND status = 'active'`

The membership check constraint ensures that an Owner role always has active status.

A normal unique index cannot by itself guarantee that every restaurant has at least one Owner. The at-least-one rule must therefore be maintained by transactional application logic and tested as a domain invariant.

### 6.2 Restaurant creation

Creating a restaurant and assigning its creator as the initial Owner must happen in one database transaction:

1. Insert the restaurant with `created_by_user_id` set to the authenticated user.
2. Insert an active Owner membership for that user.
3. Commit only if both inserts succeed.

If either insert fails, the transaction rolls back. A restaurant must not be left without its initial Owner.

### 6.3 Ownership transfer

Ownership transfer must be an explicit, atomic operation.

The design requires:

1. The current Owner must be authenticated and authorized.
2. The recipient must be an existing active member of the same restaurant.
3. The recipient must explicitly accept the transfer.
4. The transaction must lock the restaurant row before changing ownership, so concurrent transfers cannot race.
5. The recipient's membership becomes Owner.
6. The former Owner's resulting role or membership disposition must be explicitly selected as part of the transfer; it must not be silently assumed.
7. The transaction must preserve exactly one active Owner when it commits.

The database's partial unique index protects the at-most-one rule. The transaction and row lock protect the complete transfer and the at-least-one rule.

## 7. Database indexes and integrity

In addition to primary keys, foreign keys, check constraints, and the unique membership constraint, the proposed indexes are:

| Index | Purpose |
|---|---|
| Unique `(restaurant_id, user_id)` | Prevent duplicate current memberships |
| Partial unique `(restaurant_id)` for active Owner memberships | Enforce at most one active Owner |
| `(user_id, status)` | Find a user's active restaurant memberships efficiently |
| `(restaurant_id, status, role)` | Find and manage members within a restaurant |

The application should use explicit foreign-key constraints and parameterized SQL. Referential integrity must not depend only on frontend validation.

Where future restaurant-owned tables reference other restaurant-owned records, composite foreign keys should be considered so that a row belonging to one restaurant cannot reference a parent record belonging to another restaurant.

## 8. Tenant isolation and authorization

A restaurant is a tenant boundary. Authentication alone does not grant access to every restaurant.

For every protected restaurant operation, the backend must verify:

1. The user is authenticated.
2. The restaurant exists and is in a state that permits the requested operation.
3. The authenticated user has an active membership in that restaurant.
4. The membership role permits the requested action.
5. Any additional permission required by the operation is granted.

The authenticated user ID must come from the trusted server-side session (`req.authenticatedUser.id`). The backend must never trust a client-supplied user ID, role, or membership status as proof of authorization.

Every restaurant-scoped data query must constrain the requested restaurant and verify the caller's active membership. Queries must not load records across restaurants and rely on the frontend to hide unauthorized results.

Every future restaurant-owned data table must carry a restaurant scope, directly or through an integrity-preserving relationship. Cross-restaurant references must be rejected by database constraints where applicable.

The current application database role has ordinary table privileges and is not inherently aware of tenant membership. PostgreSQL foreign keys and constraints protect data integrity; they do not authenticate a user or automatically enforce tenant-level row access.

This initial architecture relies on explicit backend authorization and restaurant-scoped data access. PostgreSQL Row-Level Security is not introduced by this decision. It may be evaluated separately as defense in depth, with particular attention to transaction-local tenant context and pooled-connection isolation.

## 9. Future invitations

An invitation to an email address that does not yet have a user account is not a membership. It must not create a fake user record.

A future `restaurant_invitations` entity should be separate from `restaurant_memberships`.

Conceptual attributes include:

- Invitation ID.
- Restaurant ID.
- Normalized invite email.
- Intended role, restricted to Administrator or Staff.
- Inviting user ID.
- Hash of a one-time invitation token.
- Invitation status.
- Expiration time.
- Creation time.

Possible invitation statuses are `pending`, `accepted`, `declined`, `revoked`, and `expired`.

Future invitation rules:

- Only an authorized Owner or Administrator may invite Staff.
- Only an Owner may invite an Administrator.
- An invitation must be scoped to one restaurant.
- Tokens must be random, single-use, stored as hashes, and expire.
- Acceptance must verify that the accepting account's normalized email matches the invited email.
- Acceptance creates or activates the corresponding membership.
- Pending invitations for the same restaurant and normalized email should be unique.
- Invitation responses must not disclose whether an unrelated email address has an account.

Invitation delivery, token handling, acceptance APIs, and implementation are outside Issue #16.

## 10. Deletion, retention, and auditability

Restaurant and membership records should not be hard-deleted as routine lifecycle operations.

- Membership removal uses revocation.
- Temporary access removal uses suspension.
- Restaurant closure uses archival.
- Foreign keys use restrictive deletion behavior to prevent accidental loss of related records.

The membership row stores the current relationship and latest lifecycle state. A future audit-event model should record who performed role changes, invitations, suspensions, revocations, reactivations, and ownership transfers, together with timestamps and relevant before/after values.

Audit events must not be treated as a replacement for current membership state when making authorization decisions.

## 11. Implementation boundaries

Issue #16 defines the domain architecture and database design. It does not implement:

- Database migrations or schema changes.
- Restaurant or membership repositories.
- Restaurant or membership API endpoints.
- Frontend restaurant or staff-management interfaces.
- Invitation delivery or acceptance.
- Fine-grained operational permission enforcement.
- PostgreSQL Row-Level Security.
- A complete audit-event subsystem.

Those items should be handled by separate issues after this design is reviewed and accepted.

## 12. Acceptance checklist

- [x] Global user identity is separate from restaurant membership.
- [x] One user can belong to multiple restaurants.
- [x] One restaurant can have multiple users.
- [x] Owner, Administrator, and Staff roles are defined.
- [x] Roles are scoped to memberships.
- [x] Restaurant and membership lifecycle states are defined.
- [x] Duplicate user/restaurant memberships are prevented by a unique constraint.
- [x] Exactly-one-owner invariant and its database/application enforcement are specified.
- [x] Restaurant creation and initial ownership are atomic.
- [x] Ownership transfer rules are specified.
- [x] Future invitations are modeled separately from memberships.
- [x] Tenant isolation and trusted identity requirements are documented.
- [x] Referential integrity, indexes, and retention rules are specified.
- [x] Implementation work is explicitly out of scope for this issue.
## 13. Implemented database schema (Issue #17)

**Implementation status:** Implemented by migration
`backend/migrations/1798100695810_create-restaurants-and-memberships.js`.

The migration creates `public.restaurants` and
`public.restaurant_memberships`. It reuses the existing `public.users`
table and does not add restaurant ownership or restaurant-specific role
columns to global user records.

### 13.1 Implemented restaurants table

| Column | PostgreSQL type | Required | Default or constraint |
|---|---|---:|---|
| `id` | UUID | Yes | `gen_random_uuid()`, primary key |
| `name` | TEXT | Yes | Must be non-empty and already trimmed |
| `status` | TEXT | Yes | `active`, `suspended`, or `archived` |
| `created_by_user_id` | UUID | Yes | Foreign key to `users(id)` |
| `created_at` | TIMESTAMPTZ | Yes | `CURRENT_TIMESTAMP` |
| `updated_at` | TIMESTAMPTZ | Yes | `CURRENT_TIMESTAMP`, maintained by trigger |

Restaurant names are not unique. Optional business-profile attributes remain
deferred. This migration does not introduce address, phone, website,
description, or branding fields.

### 13.2 Implemented restaurant memberships table

| Column | PostgreSQL type | Required | Default or constraint |
|---|---|---:|---|
| `id` | UUID | Yes | `gen_random_uuid()`, primary key |
| `restaurant_id` | UUID | Yes | Foreign key to `restaurants(id)` |
| `user_id` | UUID | Yes | Foreign key to `users(id)` |
| `role` | TEXT | Yes | `owner`, `administrator`, or `staff` |
| `status` | TEXT | Yes | `pending`, `active`, `suspended`, or `revoked` |
| `created_by_user_id` | UUID | Yes | Foreign key to `users(id)` |
| `created_at` | TIMESTAMPTZ | Yes | `CURRENT_TIMESTAMP` |
| `updated_at` | TIMESTAMPTZ | Yes | `CURRENT_TIMESTAMP`, maintained by trigger |
| `activated_at` | TIMESTAMPTZ | No | No default |
| `suspended_at` | TIMESTAMPTZ | No | No default |
| `revoked_at` | TIMESTAMPTZ | No | No default |

All four foreign-key relationships use `ON DELETE RESTRICT` and
`ON UPDATE RESTRICT`. Missing referenced restaurants or users are rejected.

### 13.3 Integrity constraints and indexes

The migration implements:

- Non-empty and already-trimmed restaurant names.
- Valid restaurant lifecycle states.
- Valid membership roles and lifecycle states.
- A check requiring Owner memberships to be active.
- Unique `(restaurant_id, user_id)` membership pairs.
- Partial unique index `restaurant_memberships_active_owner_per_restaurant_uidx`
  on `restaurant_id` for active Owner memberships.
- Index `restaurant_memberships_user_status_idx` on `(user_id, status)`.
- Index `restaurant_memberships_restaurant_status_role_idx` on
  `(restaurant_id, status, role)`.

The partial unique index enforces **at most one** active Owner per
restaurant. The database does not independently guarantee at least one
Owner. Restaurant creation and ownership transfers must therefore use
transactions that preserve exactly one active Owner when they commit.
Initial restaurant creation must insert the restaurant and its Owner
membership atomically.

### 13.4 Timestamp and database access behavior

Both new tables use the shared PostgreSQL trigger function
`public.set_restaurant_domain_updated_at()` to maintain `updated_at`
on updates.

Database migrations run under `resto_projo_migrator`. Application queries
run under `resto_projo_app`. The migration role's default privileges must
grant application table CRUD privileges and required sequence privileges
in every database where migrations are installed.

These grants do not provide tenant authorization. Backend operations must
still authenticate the caller, verify active restaurant membership and
role, and scope every restaurant-owned query to the requested restaurant.

### 13.5 Migration and rollback

The migration is version-controlled and reversible:

- `npm run migrate:up` applies pending migrations.
- `npm run migrate:down` rolls back the latest migration.

**Rollback warning:** The down migration drops `restaurant_memberships`,
`restaurants`, and the new timestamp function. Dropping these tables deletes
their restaurant and membership data. Rollback must only be performed as
part of a controlled recovery plan with an appropriate backup and an
understanding of the data-loss consequences.

Rollback and reapplication were tested against the isolated
`resto_projo_test` database. Existing user and session records were
verified to survive both operations.

### 13.6 Integration tests and CI

Restaurant and membership schema tests are located in:

`backend/tests/restaurant-memberships.schema.test.js`

The tests cover restaurant and membership creation, many-to-many
relationships, independent roles, duplicate membership rejection,
foreign keys, required fields, role and status checks, Owner constraints,
restrictive deletion, and timestamp triggers.

Run the complete backend suite from the repository root:

`npm test --prefix backend`

The test command runs files sequentially against `resto_projo_test`.
GitHub Actions provisions an isolated PostgreSQL 18 service, creates
separate database roles, applies migrations, verifies rollback and
reapplication, and runs the backend tests.
### 13.7 Immutable creation provenance

The shared `set_restaurant_domain_updated_at()` trigger function also
protects `created_by_user_id` on both tables. An attempt to change the
original creator raises PostgreSQL check-violation SQLSTATE `23514`.

The creator fields record historical creation provenance. Ownership changes
must be represented through membership transactions, not by rewriting
the restaurant or membership creator fields.