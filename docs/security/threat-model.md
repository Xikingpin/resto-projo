# Resto Pro — Application Threat Model

- **Project:** Resto Pro
- **Assessment:** Issue #27 — Application Security Baseline and Threat Model
- **Architecture reference:** ADR-0001
- **Assessment date:** 22 December 2026
- **Status:** Initial assessment
- **Assessment method:** Repository inspection, database privilege verification, local dependency audits and architecture review.

---

## 1. Purpose

This document identifies the assets, system boundaries, attack surfaces and security threats affecting Resto Pro.

It establishes a threat model for the current application and its planned first-release architecture.

The assessment is intended to guide security requirements and independently implementable engineering work.

It is not a penetration-test report, security certification or assertion that the application is secure.

## 2. Assessment Scope

The assessment covers:

- Vue 3 frontend.
- Vue Router navigation.
- Express 5 backend.
- PostgreSQL 18 database.
- Database migrations and application credentials.
- Legacy JSON Server development infrastructure.
- User registration and authentication architecture.
- Restaurant and membership architecture.
- Environment configuration and secret management.
- GitHub Actions and dependency management.

The assessment considers both implemented functionality and planned features defined in the project architecture and backlog.

## 3. Application Architecture

Resto Pro uses a monorepo containing a Vue frontend and an independently managed Express backend.

The backend follows a modular monolithic architecture.

### 3.1 Existing request and data flows

```mermaid
flowchart TD
    U[User / Browser]
    V[Vue 3 Frontend]
    J[Legacy JSON Server]
    E[Express Backend]
    D[(PostgreSQL)]
    M[Migration CLI]
    CI[GitHub Actions]

    U --> V
    V -->|Registration, login, session and own profile| E
    %% JSON Server remains isolated legacy development infrastructure.
    V -->|Health requests| E
    E -->|Application database role| D
    M -->|Migration database role| D
    CI -->|Checkout, dependencies and build| V
```

The legacy JSON Server and the Express backend are separate services.

The current Vue frontend uses the Express API for registration, login,
session restoration, logout and the authenticated current-user profile.
The profile endpoint returns only the profile belonging to the
authenticated session.

The frontend no longer sends registration or user-profile requests to
JSON Server. JSON Server remains installed as legacy development
infrastructure, but it is not part of the active frontend request flow.

### 3.2 Planned architecture

The intended production architecture is:

```mermaid
flowchart TD
    B[Browser]
    F[Vue Frontend]
    API[Versioned REST API]
    V[Request Validation]
    A[Authentication and Authorization]
    S[Business Services]
    R[Repositories]
    DB[(PostgreSQL)]
    SES[(Server-side Sessions)]

    B --> F
    F --> API
    API --> V
    V --> A
    A --> S
    A --> SES
    S --> R
    R --> DB
```

The planned architecture must enforce security controls at the backend.

Frontend route guards and browser-side validation are supporting usability controls, not substitutes for server-side authentication, authorization or validation.

## 4. Assets Requiring Protection

| Asset | Information | Security objective |
|---|---|---|
| User credentials | Passwords and password hashes | Confidentiality and integrity |
| User identity | Names and email addresses | Confidentiality and integrity |
| Restaurant data | Business information and operational records | Confidentiality, integrity and availability |
| Membership records | Restaurant ownership, roles and relationships | Integrity and confidentiality |
| Session identifiers | Future authenticated session credentials | Confidentiality and integrity |
| Database credentials | Application and migration passwords | Confidentiality |
| Database schema | Tables, constraints, migrations and relationships | Integrity and availability |
| Source code | Frontend and backend implementation | Integrity |
| Dependency supply chain | Packages, lockfiles and CI dependencies | Integrity |
| Environment configuration | Secrets and deployment configuration | Confidentiality and integrity |
| Backups | Persistent application and user data | Confidentiality, integrity and availability |
| Audit information | Security-relevant application events | Integrity and accountability |

## 5. Data Classification

### 5.1 Public information

Information intentionally exposed to unauthenticated users.

Examples:

- Public product information.
- Public restaurant information, where explicitly intended.

### 5.2 Internal information

Information intended for application operations and development.

Examples:

- Non-secret environment templates.
- Internal architecture documentation.
- Application implementation details.

### 5.3 Confidential information

Information requiring access restrictions.

Examples:

- User email addresses.
- Personal user information.
- Restaurant business data.
- Membership and ownership records.

### 5.4 Secret information

Information that must never be exposed through ordinary application responses or logs.

Examples:

- Plaintext passwords during credential processing.
- Password hashes.
- Database passwords.
- Session identifiers.
- Secret keys and future authentication tokens.

## 6. Trust Boundaries

### TB-01: Browser and Frontend

The browser is an untrusted execution environment.

Users can modify requests, bypass frontend validation, inspect browser storage and manipulate client-side state.

Security implications:

- Frontend validation must never be trusted as the only validation mechanism.
- Sensitive authorization decisions must not be implemented exclusively in Vue.
- Client-provided user identifiers and restaurant identifiers must not be trusted without backend verification.
- Passwords and credentials must not be exposed through browser console logging.

### TB-02: Frontend and HTTP API

Requests entering the backend are untrusted.

An attacker may submit:

- Missing fields.
- Unexpected fields.
- Invalid email addresses.
- Malformed JSON.
- Oversized requests.
- SQL injection payloads.
- Requests intended to bypass frontend validation.

Required protections:

- Server-side schema validation.
- Request-size limits.
- Strict content-type handling.
- Parameterized database queries.
- Safe error handling.
- Appropriate abuse protection.

### TB-03: Backend and Database

The Express backend communicates with PostgreSQL using a dedicated restricted application role.

Verified controls:

- The application role can read, insert, update and delete application user records.
- It cannot create tables in the public schema.
- It cannot truncate the users table.
- It cannot access the migrations schema.
- Development and test databases have separate data and migration histories.

The migration process uses a separate credential configuration.

The migration CLI successfully connects using the configured migration environment.

Direct interactive authentication with the manually supplied migration password was unsuccessful during this assessment, so that particular credential verification remains inconclusive.

### TB-04: Migration Control Boundary

Database schema changes are performed through the dedicated migration process.

The application process must not receive migration credentials.

The application role must not have schema-management permissions.

Migration changes must be version-controlled and reversible where supported.

### TB-05: Development Infrastructure

The frontend development server, JSON Server and backend run as separate processes.

Observed defaults:

- Vite uses localhost by default.
- JSON Server reports localhost as its default host.
- The Express server does not specify a host when listening.

The Express listener therefore uses Node.js's unspecified address by default, which may accept connections through additional network interfaces depending on the operating system and network configuration.

Development servers must not be treated as production-secure services.

### TB-06: Repository and CI/CD

GitHub Actions, the package registry, lockfiles and source-control history form part of the software supply chain.

Compromised dependencies, leaked secrets or unreviewed workflow changes could affect the application.

Controls must include:

- Restricted workflow permissions.
- Dependency auditing.
- Backend and frontend automated tests.
- Review of dependency and workflow changes.
- Secret exclusion from source control.

## 7. Threat Actors and Capabilities

| Threat actor | Potential capabilities |
|---|---|
| Unauthenticated internet user | Submit arbitrary API requests and attempt account abuse |
| Malicious registered user | Attempt unauthorized access to other users' or restaurants' information |
| Malicious website | Attempt CSRF or exploit overly permissive cross-origin behaviour |
| Credential attacker | Conduct password guessing or credential stuffing |
| Local development user or process | Access locally exposed development services and files according to operating-system permissions |
| Compromised dependency | Execute malicious code during installation, development or runtime |
| Compromised developer account | Modify source code, workflows or dependencies |
| Insider with excessive privileges | Access or modify database records outside assigned responsibilities |

The existence of an attacker capability does not establish that an attack has occurred.

## 8. Threat Scenarios

The following scenarios use STRIDE-inspired categories to organize the threats.

| ID | Threat | Category | Potential impact |
|---|---|---|---|
| T-01 | Unauthorized access to user records through the legacy JSON API | Information disclosure | Exposure of personal information and credential fields |
| T-02 | Password exposure through frontend API requests and console output | Information disclosure | Credential compromise |
| T-03 | Password guessing and automated account abuse | Denial of service / Spoofing | Account compromise and resource exhaustion |
| T-04 | Session theft or session fixation | Spoofing | Unauthorized account access |
| T-05 | Cross-site request forgery against cookie-authenticated operations | Tampering | Unauthorized state changes |
| T-06 | SQL injection through unvalidated request input | Tampering / Elevation of privilege | Unauthorized database operations |
| T-07 | Broken object-level authorization | Elevation of privilege | Access to another user's or restaurant's records |
| T-08 | Cross-restaurant data access | Information disclosure / Elevation of privilege | Tenant data exposure |
| T-09 | Exposure of application or migration credentials | Information disclosure | Database compromise |
| T-10 | Sensitive information exposed in logs or error responses | Information disclosure | Credential or personal data exposure |
| T-11 | Abuse of registration or login endpoints | Denial of service | Excessive resource consumption |
| T-12 | Dependency or CI supply-chain compromise | Tampering / Elevation of privilege | Malicious code entering the application |
| T-13 | Inappropriate network exposure of development or backend services | Information disclosure / Tampering | Unauthorized service access |
| T-14 | Database schema or migration compromise | Tampering | Data corruption or loss |
| T-15 | Inadequate backup protection | Information disclosure / Availability | Data exposure or inability to recover |
| T-16 | Inconsistent email normalization between application and database | Tampering / Integrity | Inconsistent identity data |

## 9. Current Verified Security Controls

The following controls were observed and tested.

### 9.1 Database access control

The application database role:

- Can perform SELECT, INSERT, UPDATE and DELETE on the users table.
- Cannot CREATE tables in the public schema.
- Cannot TRUNCATE the users table.
- Cannot access the migrations schema.

The migration dry-run succeeded using its separate credential configuration.

### 9.2 Database integrity

The users table enforces:

- UUID primary key generation.
- Nonempty names.
- Normalized email storage.
- Unique email addresses.
- An Argon2id encoded-hash prefix requirement.
- Timestamp columns.
- Automatic updated_at maintenance.

The password-hash check verifies the expected encoding prefix only. It does not establish cryptographic validity.

### 9.3 Data access

The user repository:

- Uses parameterized SQL.
- Normalizes user names and email addresses.
- Rejects plaintext password properties.
- Excludes password_hash from ordinary user records.

### 9.4 Secret management

Verified:

- Local `.env` files are ignored by Git.
- Database migration credentials are stored separately from application credentials.
- Test credentials are separately configured.
- `db.json` is ignored by Git.
- No commits of the inspected private environment files were found in the available Git history.

### 9.5 Dependency assessment

At assessment time:

- Frontend npm audit reported zero vulnerabilities.
- Backend npm audit reported zero vulnerabilities.

These are dependency-advisory snapshots, not proof that all software is secure.

## 10. Legacy JSON Server Threats

JSON Server remains legacy development infrastructure. It is not part
of the active Vue registration, authentication or profile request flow.

The repository still:

- Retains the `json-server` dependency.
- Exposes a development command through `npm run api`.
- Contains a tracked `db.example.json` template.
- Ignores the local `db.json` through Git configuration.
- Has legacy user-record data whose password values and encoding have
  not been inspected.

The JSON Server `/users` collection does not provide the application's
session-based authentication or authorization controls if the service
is started. Its default localhost binding does not establish public or
LAN exposure; actual reachability depends on the runtime environment.

### 10.1 Historical registration flow

The Issue #27 assessment documented a registration implementation
that sent name, email and password directly to the JSON Server `/users`
collection and logged the returned user object.

That is historical evidence, not the current registration flow.

The current registration component calls the shared API client and
submits to `POST /api/v1/auth/register`. The Express backend validates
the request and stores an Argon2id password hash.

### 10.2 Historical user listing

The Issue #27 assessment also documented a `UsersList.vue` component
that retrieved the global JSON Server user collection and logged the
returned records.

Issue #15 removed that component. The old `/users` frontend route now
redirects to the protected `/profile` route. The active profile page
calls `GET /api/v1/users/me`, which requires an authenticated session
and returns the current user's own profile.

The authenticated profile implementation does not provide a global
user directory.

### 10.3 Current frontend integration

The current frontend uses the Express backend for account registration
and authenticated profile retrieval. The shared API client handles
HTTP communication, credentials and safe API errors.

The profile page explicitly allowlists `id`, `name`, `email`,
`created_at` and `updated_at` before rendering. An expired session
invalidates local authentication state and redirects to login.

No active frontend source references the JSON Server localhost URL,
and source inspection after Issue #15 found no frontend console
logging calls.

### 10.4 Decommissioning strategy

JSON Server must remain clearly classified as legacy development
infrastructure until its retirement is completed.

It should be removed only after:

1. Registration and profile functionality use the approved Express API.
2. All other active application dependencies on JSON Server have been
   checked.
3. Existing legacy data has been assessed and handled safely.
4. The tracked `db.example.json` template has been evaluated separately
   from ignored local `db.json` files.
5. The `npm run api` command and `json-server` dependency can be removed
   without disrupting another required workflow.
6. Documentation and tests no longer depend on the legacy service.

The frontend migration for registration and the personal profile is
complete. Legacy data assessment and JSON Server retirement remain
separate work.
## 11. Authentication and Session Threats

ADR-0001 selects server-side PostgreSQL-backed sessions using secure browser cookies.

The following controls are required before authenticated functionality is released:

- Cryptographically unpredictable session identifiers.
- HttpOnly session cookies.
- Secure cookies under HTTPS.
- Explicit SameSite configuration.
- Server-side expiration.
- Session ID regeneration after authentication.
- Session invalidation on logout.
- Protection against session fixation.
- CSRF protection for state-changing requests.
- No session IDs in URLs or logs.

The current backend implements PostgreSQL-backed server-side sessions. Session identifiers are regenerated during authentication, sessions are invalidated on logout, and idle and absolute expiration limits are enforced. The cookie is HttpOnly, SameSite=Lax and Path=/. Secure is enabled in production, where the cookie name is __Host-resto.sid and no Domain attribute is set. Authenticated state-changing endpoints require synchronizer CSRF tokens. Unsafe API requests also undergo strict Origin or Referer source validation.

These controls are implemented in the backend authentication routes and session middleware. Their behaviour is covered by the backend authentication and session lifecycle tests.

## 12. Authorization and Restaurant Isolation Threats

Resto Pro must support users belonging to multiple restaurants. A user may hold different roles in different restaurants, and each restaurant is an independent authorization boundary.

The restaurant membership and ownership architecture is defined in [ADR-0002: Restaurant and Membership Domain Model](../architecture/0002-restaurant-membership-domain.md). Its proposed entities, constraints, ownership invariants, lifecycle states, and tenant-isolation model are described in [the restaurant and membership database specification](../database/restaurants-and-memberships.md).

**Implementation status:** The safeguards in this section describe required architecture and future implementation controls. They do not assert that restaurant membership APIs, ownership workflows, or tenant-level authorization have already been implemented or verified.

### 12.1 Domain-specific threat scenarios

The following threats must be addressed before restaurant functionality is released:

- **Broken object-level authorization:** A user changes a restaurant or resource identifier to access another tenant's records.
- **Cross-restaurant data access:** A user with an active membership in one restaurant accesses data belonging to another restaurant.
- **Role escalation:** Staff or an Administrator modifies a membership, assigns a higher role, or invokes an Owner-only operation.
- **Administrator privilege abuse:** An Administrator attempts to manage another Administrator, change ownership, or disable the Owner.
- **Membership lifecycle bypass:** A pending, suspended, or revoked member continues to access restaurant resources.
- **Ownership loss:** An Owner leaves, is suspended, is revoked, or is demoted while no replacement Owner exists.
- **Concurrent ownership transfer:** Competing transfer requests create conflicting ownership state or leave a restaurant without an active Owner.
- **Invitation abuse:** An invitation is accepted by an account whose email does not match the invited address, or a token is reused or accepted after expiry.
- **Cross-tenant relationship corruption:** A restaurant-owned record references a parent record belonging to a different restaurant.

These threats include the existing risks of broken object-level authorization and cross-restaurant access. They also cover the additional privilege and ownership risks introduced by the membership domain.

### 12.2 Required architecture safeguards

The following controls are required by the domain design:

1. The authenticated user ID must come from the trusted server-side session, not a client-supplied user ID, role, or membership status.
2. Every protected restaurant operation must verify the requested restaurant, its operational status, the caller's active membership, and the role or permission required for the action.
3. Restaurant-scoped database queries must constrain data access to the requested restaurant and must not rely on frontend filtering.
4. A user may have one current membership per restaurant. The database must enforce uniqueness on the restaurant/user pair.
5. An Owner membership must be active. A partial unique index must prevent more than one active Owner per restaurant.
6. Restaurant creation and creation of the initial Owner membership must occur in one database transaction.
7. Ownership transfer must be authorized by the current Owner, accepted explicitly by an eligible recipient, and performed atomically. The transaction must lock the restaurant row and preserve exactly one active Owner.
8. Administrators must not assign Owner or Administrator roles, manage Administrator memberships, or transfer ownership.
9. Pending, suspended, and revoked memberships must not grant normal restaurant access.
10. Future invitations must be separate from memberships, scoped to a restaurant and normalized email, and use expiring one-time tokens stored as hashes.
11. Restaurant-owned records must preserve tenant relationships. Composite foreign keys should be used where necessary to prevent cross-restaurant references.
12. Membership and restaurant removal must use explicit lifecycle states rather than ordinary hard deletion that could erase ownership or relationship history.

Database constraints protect integrity but do not authenticate the caller or independently provide tenant-level authorization. The current application database role is not tenant-aware.

PostgreSQL Row-Level Security is not part of the initial architecture decision. Explicit backend authorization and restaurant-scoped data access remain required. Any future RLS design must account for transaction-local tenant context and pooled-connection isolation.

### 12.3 Verification required before release

Implementation and security testing must verify at least the following:

- A user cannot read or modify records in a restaurant where they have no active membership.
- Changing an object or restaurant identifier cannot bypass authorization.
- A user's roles in one restaurant do not grant equivalent authority in another.
- Pending, suspended, and revoked memberships cannot access protected restaurant resources.
- Staff cannot perform Administrator- or Owner-only actions.
- Administrators cannot promote themselves or other members to Administrator or Owner.
- An Owner cannot be removed or demoted while remaining the sole Owner.
- Restaurant creation cannot commit without its initial Owner membership.
- Concurrent ownership transfers cannot produce conflicting or ownerless state.
- Cross-restaurant references are rejected where database relationships require tenant consistency.
- Invitation acceptance verifies the invited email, token validity, and expiry when invitation workflows are implemented.

Security tests must exercise backend and database behavior directly. Frontend route guards and hidden interface controls are not evidence that these authorization requirements are satisfied.

## 13. CSRF Assessment

The current application implements CSRF protection for its cookie-authenticated API.

The origin middleware protects every unsafe method (POST, PUT, PATCH and DELETE) beneath /api/v1. It accepts only exact configured origins and falls back to Referer only when Origin is absent. Invalid explicit Origin values, opaque null origins, malformed values, untrusted sources and missing source headers are rejected.

Authenticated state-changing operations additionally use a synchronizer token associated with the server-side session. The frontend sends the token through the X-CSRF-Token header. Logout and restaurant creation, update and archival routes require the token.

Registration and login are not authenticated-session mutations, but they remain subject to source-origin validation.

GET, HEAD and OPTIONS are treated as safe methods. No state-changing GET operation should be introduced.

SameSite=Lax provides additional browser cookie protection but is not a replacement for the server-side checks. CORS is not used as the CSRF defence.

Automated backend and Playwright tests cover the current policy. New unsafe API routes must preserve these protections.

## 14. CORS and HTTP Security Headers

The current application deliberately uses a same-origin browser API architecture. Browser API requests use relative /api/v1 paths, with Vite proxying them in development.

No CORS middleware is enabled and the API does not intentionally emit Access-Control-Allow-Origin headers. The server-side APP_ALLOWED_ORIGINS list validates unsafe request sources; it does not enable cross-origin browser access.

The Express API applies Helmet globally, disables X-Powered-By, and returns:

- X-Content-Type-Options: nosniff.
- X-Frame-Options: DENY.
- Referrer-Policy: no-referrer.
- A restrictive API Content Security Policy.
- HSTS with max-age=31536000 only for secure production requests.

The Vite development server applies a separate frontend CSP. It allows local HMR WebSocket connections and injected style elements needed by development tooling while blocking inline style attributes. Vite preview uses a stricter policy without development HMR allowances.

The production frontend host is not configured in this repository. It must independently emit the browser-facing CSP and security headers; API response headers do not protect HTML served by a separate host.

Production HSTS and Secure cookies depend on verified HTTPS. Where TLS terminates at a reverse proxy, the backend must trust only the exact proxy networks, and the proxy must correctly sanitize forwarded protocol headers.

The current change does not verify a deployed production host, TLS certificate, external HSTS behaviour, production cookie response, or production reverse-proxy configuration.

A future deployment using separate public frontend and API origins requires an explicit CORS design. Adding an API origin to APP_ALLOWED_ORIGINS is not sufficient to enable CORS.

CORS must never be treated as a replacement for authentication, authorization or CSRF protection.

## 15. Logging and Error Handling Threats

Sensitive information must not appear in:

- Password request bodies.
- Password hashes.
- Session identifiers.
- Database connection strings.
- Application secrets.
- Authentication tokens.

The current legacy frontend logs user records and registration responses.

The backend health endpoint returns a generic database failure response and logs an error code rather than exposing database credentials.

The first-release backend must introduce structured, redacted security logging and consistent error responses.

## 16. Supply-Chain and CI/CD Threats

The current GitHub Actions workflow:

- Installs root dependencies.
- Runs frontend ESLint.
- Builds the Vue application.
- Uses read-only repository contents permissions.

It does not currently execute backend tests or install backend dependencies independently.

Both frontend and backend dependency audits reported zero vulnerabilities locally at assessment time.

The CI pipeline should eventually include:

- Backend clean installation.
- Backend automated tests.
- Database-backed integration tests.
- Dependency vulnerability checks.
- Review of third-party workflow actions.
- Appropriate workflow permissions.

## 17. Risk Assessment Limitations

This assessment is based on:

- Repository source inspection.
- Local PostgreSQL privilege queries.
- Migration CLI verification.
- Local npm dependency audits.
- Existing architecture documentation.
- Existing Git history and ignore-rule checks.

The assessment did not include:

- External penetration testing.
- Production network scanning.
- Production deployment inspection.
- Formal cryptographic implementation testing.
- Independent code security auditing.
- Security certification.

Findings must not be presented as externally verified vulnerabilities unless further evidence establishes that status.

## 18. Related Engineering Work

| Security area | Related engineering work |
|---|---|
| Secure user registration | Issue #9 |
| Login and session lifecycle | Issue #10 |
| Frontend authentication state and route protection | Issue #13 |
| Restaurant data and membership architecture | Issue #16 |
| Membership-based restaurant API | Issue #18 |
| Authentication end-to-end tests | Issue #25 |
| Security baseline and threat model | Issue #27 |
| Authentication rate limiting and abuse protection | Issue #28 |

Additional database normalization, backend CI and legacy JSON Server decommissioning tasks should be tracked independently.

## 19. References

- [ADR-0001 — Backend Architecture](../architecture/0001-backend-architecture.md)
- [User Database Model](../database/users.md)
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)
- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [OWASP CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)
- [OWASP CORS Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/CORS_Security_Cheat_Sheet.html)
- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- [Node.js Network API](https://nodejs.org/api/net.html)
- [Vite Server Options](https://vite.dev/config/server-options)

---

## Assessment Status

- [x] Application assets identified.
- [x] Existing trust boundaries documented.
- [x] Frontend and backend architecture inspected.
- [x] Database privileges examined.
- [x] Legacy JSON Server risks identified.
- [x] Authentication and session threats documented.
- [x] Authorization and restaurant-isolation threats documented.
- [x] CSRF requirements assessed.
- [x] CORS and HTTP header requirements identified.
- [x] Application HTTP security headers and unsafe-request origin controls implemented and tested.
- [x] Same-origin API architecture and absence of permissive CORS documented.
- [ ] Production frontend-host headers, TLS, HSTS and reverse-proxy behaviour verified.
- [x] Dependency and CI coverage reviewed.
- [x] Assessment limitations documented.
- [ ] Security baseline approved.
- [ ] Prioritized findings register completed.
- [ ] Engineering mitigations mapped and tracked.
