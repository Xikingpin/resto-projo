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

The current backend implements server-side PostgreSQL-backed sessions. Session identifiers are regenerated during authentication, sessions are invalidated on logout, and idle and absolute expiration limits are enforced. The session cookie is HttpOnly and SameSite=Lax, with Secure enabled in production. State-changing requests are protected with synchronizer CSRF tokens.

These controls are implemented in the backend authentication routes and session middleware. Their behaviour is covered by the backend authentication and session lifecycle tests.

## 12. Authorization and Restaurant Isolation Threats

Resto Pro must support users belonging to multiple restaurants.

A user may have different roles in different restaurants.

The following future threats must be addressed:

- Users accessing restaurants they do not belong to.
- Staff modifying owner-only resources.
- Administrators accessing another restaurant's records.
- Users modifying membership records or role assignments.
- Guessable or modified resource identifiers being used to access unauthorized objects.

Every protected restaurant operation must validate the authenticated user against the relevant restaurant membership.

Frontend route guards are not sufficient authorization controls.

## 13. CSRF Assessment

The currently implemented backend does not establish authenticated browser sessions, so authenticated-session CSRF exposure is not yet an implemented vulnerability.

However, the selected cookie-based session architecture introduces CSRF considerations.

When sessions are implemented:

- Use a suitable CSRF token strategy for state-changing operations.
- Configure SameSite cookies as defense in depth.
- Validate Origin and Fetch Metadata headers where appropriate.
- Keep GET requests free of state-changing behaviour.
- Do not assume CORS alone protects against CSRF.

For server-side stateful sessions, OWASP identifies the synchronizer-token pattern as a recommended mitigation.

## 14. CORS and HTTP Security Headers

The Express application currently has no explicit CORS policy or dedicated security-header middleware.

The operational API has exposed the default `X-Powered-By: Express` response header during local testing.

Security requirements:

- Disable unnecessary framework-identification headers.
- Configure appropriate browser security headers.
- Apply an appropriate Content Security Policy at the frontend-serving layer.
- Use HTTPS in production.
- Set Cache-Control directives for sensitive responses.
- Do not introduce permissive CORS rules.
- Use explicit trusted origins when cross-origin access is required.

CORS must never be treated as a replacement for authentication or authorization.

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
- [x] Dependency and CI coverage reviewed.
- [x] Assessment limitations documented.
- [ ] Security baseline approved.
- [ ] Prioritized findings register completed.
- [ ] Engineering mitigations mapped and tracked.
