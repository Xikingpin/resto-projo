# Resto Pro — Security Findings Register

- **Project:** Resto Pro
- **Related issue:** #27 — Application Security Baseline and Threat Model
- **Architecture reference:** ADR-0001
- **Assessment date:** 22 December 2026
- **Assessment status:** Initial repository security assessment
- **Assessment method:** Static source review, database privilege verification, dependency audit and architecture review.

---

## 1. Purpose

This register records the security findings identified during the Issue #27 assessment.

Each finding includes:

- A unique identifier.
- Severity.
- Evidence and affected components.
- Assessment classification.
- Potential impact.
- Recommended mitigation.
- Related or proposed engineering work.
- Verification requirements.

The register distinguishes verified weaknesses from implementation gaps and future architectural risks.

No penetration testing or external security certification was performed.

## 2. Severity Classification

Severity is qualitative and considers potential impact, likelihood, exposure and the current application context.

| Severity | Meaning |
|---|---|
| Critical | A readily exploitable weakness could cause widespread compromise or loss of critical assets. |
| High | A significant confidentiality, integrity or availability failure, or a mandatory first-release security blocker. |
| Medium | A meaningful weakness or implementation gap requiring remediation before the affected functionality is exposed. |
| Low | A hardening, monitoring, process or defense-in-depth improvement. |
| Informational | An observation that does not currently establish a security weakness. |

Severity does not imply a CVSS score.

A finding's severity may change as deployment exposure and application functionality change.

## 3. Finding Status Definitions

| Status | Meaning |
|---|---|
| Verified weakness | Direct evidence exists in the inspected implementation. |
| Implementation gap | An expected security control is not implemented in the inspected scope. |
| Future risk | The threat becomes applicable when planned functionality is introduced. |
| Environmental condition | Configuration is known, but actual environmental exposure has not been established. |
| Unverified | Additional evidence is required before a conclusion can be made. |
| Remediated | A corrective change has been implemented and verified. |

## 4. Prioritized Findings Summary

| ID | Finding | Severity | Classification |
|---|---|---|---|
| F-01 | Legacy registration sends passwords directly to JSON Server | Medium | Verified weakness |
| F-02 | Legacy user directory exposes the complete user collection without authentication | Medium | Verified weakness |
| F-03 | Legacy frontend logs returned user records | Medium | Verified weakness |
| F-04 | Express backend listens on an unspecified network address | Medium | Environmental condition |
| F-05 | Backend authentication and session management are not implemented | High | First-release implementation gap |
| F-06 | Restaurant-level authorization is not implemented | High | Future implementation gap |
| F-07 | HTTP security headers and cross-origin policy are not explicitly configured | Medium | Application controls implemented; production-host verification remains |
| F-08 | Backend automated testing is absent from GitHub Actions | Medium | Verified CI gap |
| F-09 | Automated dependency auditing is absent from GitHub Actions | Low | Verified CI gap |
| F-10 | Application and PostgreSQL email normalization are not fully equivalent | Medium | Verified integrity weakness |
| F-11 | CSRF protection is not implemented for future cookie-authenticated operations | High | Remediated in the current application; production deployment verification remains separate |
| F-12 | Registration and authentication abuse protection | Medium | Partially remediated; production verification remains |
| F-13 | Legacy and future logging require stronger sensitive-data controls | Medium | Backend remediation implemented; frontend and production verification remain |
| F-14 | Backup protection and restoration procedures have not been assessed | Unverified | Unverified operational control |
| F-15 | Explicit backend security middleware and endpoint validation are incomplete | Medium | Implementation gap |
| F-16 | Backend request and concurrency limits | Medium | Partially remediated; broader resource controls remain |

Critical findings identified: None established by this assessment.

## 5. Detailed Findings

### F-01 — Legacy Registration Sends Passwords Directly to JSON Server

**Severity:** Medium
**Classification:** Verified weakness
**Status:** Remediated in active frontend; legacy data and service retirement remain outstanding

**Historical evidence (Issue #27 assessment)**

File:

`src/components/SignUp.vue`

The registration component submits:

```javascript
body: JSON.stringify({
    name: this.name,
    email: this.email,
    password: this.password
})
```

The component sends this request directly to:

`http://localhost:3000/users`

No password-hashing operation exists in this registration flow.

The local `db.json` contains two user records with a `password` property. The actual values and their encoding were not inspected.

**Current state (verified after Issues #9 and #11)**

The current registration component calls `registerUser()` through the
shared frontend API client. Registration is submitted to
`POST /api/v1/auth/register`, not to JSON Server.

The Express backend hashes passwords using Argon2id before database
persistence. The active frontend no longer sends registration passwords
to the legacy JSON Server.

This remediates the active frontend registration path. It does not
resolve the separate legacy-data and JSON Server retirement work:
the local `db.json` remains ignored local development data, its
historical password values and encoding have not been inspected, and
the JSON Server dependency and `npm run api` command remain present.

**Historical impact**

At the time of the Issue #27 assessment, the legacy registration flow sent the supplied password to a development JSON Server and stored a password property in its local data model.

If this service or its data is exposed beyond the intended development environment, credentials could be disclosed.

Password reuse could increase the impact of such exposure.

**Recommended mitigation**

- Replace the JSON Server registration flow with the approved Express registration endpoint.
- Hash passwords with Argon2id before database persistence.
- Never send plaintext passwords to JSON Server.
- Assess existing legacy records and determine whether any credentials require invalidation.
- Retire JSON Server after frontend migration.

**Related work**

- Issue #9 — Secure User Registration API.
- Issue #11 — Connect Registration Form to User Registration API.
- Proposed follow-up — Retire Legacy JSON Server Infrastructure.

**Verification**

- Confirm registration no longer sends passwords to JSON Server.
- Confirm stored user credentials are Argon2id hashes.
- Confirm legacy data is handled safely.
- Confirm JSON Server is no longer needed by application functionality.

### F-02 — Unauthenticated Legacy User Directory

**Severity:** Medium
**Classification:** Verified weakness
**Status:** Partially remediated; legacy JSON Server endpoint remains

**Historical evidence (Issue #27 assessment)**

Files:

- `src/components/UsersList.vue`
- `src/router/index.js`

The UsersList component performs:

```javascript
fetch('http://localhost:3000/users')
```

The current Vue route does not enforce authentication or authorization.

The entire returned user collection is assigned to the component.

The local JSON Server API has no application authentication layer.

**Current state (verified in Issue #15)**

The global `UsersList.vue` component has been deleted. The frontend
navigation now links to the protected `/profile` page. The legacy
`/users` route redirects to `/profile`; it no longer renders a global
user directory.

The profile page calls `GET /api/v1/users/me` through the shared API
client. The backend requires an authenticated session and returns the
current user's own profile rather than a collection of users.

This removes the unauthenticated directory from the active frontend.
It does not retire JSON Server. Its `/users` collection remains a
separate legacy development endpoint without the application's
authentication and authorization controls if that service is started.
The local default host is localhost; public or LAN exposure has not
been established by this change.

**Historical impact**

A local user or process able to access the development service can retrieve the user collection without application-level authentication.

The current route does not demonstrate that access is restricted to authorized users.

The JSON Server default host is localhost, so public or LAN exposure has not been established.

**Recommended mitigation**

- Remove direct JSON Server access.
- Replace the user listing functionality with appropriate backend endpoints.
- Enforce authorization on the backend.
- Restrict user information to the minimum data required by each operation.
- Do not expose a public global user directory.

**Related work**

- Issue #13 — Global Authentication State and Protected Routes.
- Issue #18 — Membership-Based Restaurant Management API.
- Issue #15 — Authenticated current-user profile integration.
- Proposed follow-up — Legacy JSON Server Retirement.

**Verification**

Unauthenticated requests must not retrieve protected user records.

### F-03 — Sensitive User Records Logged by the Frontend

**Severity:** Medium
**Classification:** Verified weakness
**Status:** Remediated in active frontend (Issue #15)

**Historical evidence (Issue #27 assessment)**

`src/components/SignUp.vue`:

```javascript
console.log('Registered user: ', newUser)
```

`src/components/UsersList.vue`:

```javascript
console.log(this.users)
```

The legacy response and collection may contain the `password` property present in the JSON Server data model.

The browser console logging therefore creates a path for sensitive credential-field exposure.

The actual stored credential values were not inspected.

**Current state (verified in Issue #15)**

The registration component no longer contains console logging calls.
The obsolete `UsersList.vue` component, which logged the complete
legacy user collection, has been removed.

A source inspection after the removal found no `console.log`,
`console.debug`, `console.info`, `console.warn` or `console.error`
calls anywhere in the active `src/` frontend tree.

The profile component also maps the API response into an explicit
allowlist before rendering profile data.

The original evidence below describes the implementation at the time
of the Issue #27 assessment. The active frontend logging path has
since been remediated. The separate legacy database and JSON Server
risks remain tracked under F-01 and F-02.

**Historical impact**

The historical frontend logging path could expose sensitive account information through browser developer tools, debugging sessions, screenshots or collected diagnostic output.

**Recommended mitigation**

- Remove full user-object logging.
- Never log passwords or password hashes.
- Use structured logging with explicit redaction.
- Avoid logging full HTTP request and response bodies.
- Review production frontend logging.

**Related work**

- Issue #9 — Secure User Registration API.
- Issue #11 — Registration Frontend Integration.
- Issue #15 — Authenticated profile page and legacy user-list removal.
- Issue #15 — Removal of legacy frontend user-record logging (completed).

**Verification**

Automated tests or source inspection must establish that sensitive values are excluded from browser and application logs.

### F-04 — Express Server Uses an Unspecified Network Binding

**Severity:** Medium
**Classification:** Environmental condition
**Status:** Open

**Evidence**

File:

`backend/src/server.js`

Current implementation:

```javascript
const server = app.listen(env.port, () => {
  console.log(`Resto Pro backend listening on port ${env.port}`);
});
```

No hostname or explicit network interface is supplied.

Node.js 26 documentation states that omitting the host causes the server to listen on the unspecified IPv6 address (`::`) or unspecified IPv4 address (`0.0.0.0`) depending on platform configuration.

**Impact**

The backend may accept connections through network interfaces beyond localhost.

Actual reachability depends on the operating system, firewall and network environment.

External network exposure was not tested during this assessment.

**Recommended mitigation**

- Introduce an explicit host configuration.
- Bind development instances to loopback by default.
- Document the intended production bind address.
- Restrict network ingress through the deployment environment.
- Do not assume an application listener is private merely because it runs locally during development.

**Related work**

Proposed follow-up — Configure Explicit Backend Network Binding.

**Verification**

Inspect the actual listener address and verify the expected binding in development and production configurations.

### F-05 — Authentication and Session Management Are Not Yet Implemented

**Severity:** High before first production release
**Classification:** Implementation gap
**Status:** Open

**Evidence**

The inspected backend contains:

- Application startup.
- Database connection pooling.
- User repository.
- Operational health endpoints.

No login endpoint, session middleware, session store, session validation or logout implementation was present in the inspected source.

**Impact**

The application cannot yet establish or validate authenticated user identities through the intended backend session architecture.

Authenticated features cannot safely be released until this foundation exists.

**Recommended mitigation**

Follow ADR-0001:

- Implement password verification using Argon2id.
- Use server-side sessions.
- Use PostgreSQL-backed session persistence.
- Configure secure browser cookies.
- Regenerate sessions after authentication.
- Enforce idle and absolute expiration.
- Invalidate sessions on logout and appropriate account changes.

**Related work**

- Issue #10 — Login and Authenticated Session Lifecycle.
- Issue #13 — Global Authentication State and Protected Routes.
- Issue #25 — End-to-End Authentication Tests.

**Verification**

Test the complete login, session restoration, expiration, rotation and logout lifecycle.

### F-06 — Restaurant-Level Authorization Is Not Implemented

**Severity:** High before restaurant APIs are released
**Classification:** Future implementation gap
**Status:** Open

**Evidence**

ADR-0001 specifies multiple restaurants per user and multiple users per restaurant.

The initial backend currently has no restaurant or membership modules.

No restaurant-level authorization mechanism was found in the inspected backend.

**Impact**

Without explicit authorization, future restaurant endpoints could permit:

- Unauthorized restaurant access.
- Cross-restaurant data exposure.
- Unauthorized changes to membership roles.
- Owner-only operations by staff.
- Insecure direct object reference attacks.

No such exploitable restaurant API was present in the inspected implementation.

**Recommended mitigation**

- Establish restaurant membership relationships.
- Define the role-to-permission matrix.
- Enforce membership checks on the backend.
- Apply deny-by-default authorization.
- Verify ownership and access for every requested resource.
- Test cross-restaurant access.

**Related work**

- Issue #16 — Restaurant, Membership and Role Architecture.
- Issue #18 — Membership-Based Restaurant Management API.
- Issue #25 — End-to-End Authentication Journey Tests.

**Verification**

Integration tests must attempt cross-user and cross-restaurant access and confirm unauthorized operations are denied.

### F-07 — HTTP Security Headers and Cross-Origin Policy Are Not Explicitly Configured

**Severity:** Medium

**Classification:** Application controls implemented; production-host verification remains

**Status:** Partially remediated. The current application-level controls are implemented and tested. Production frontend hosting, TLS and deployment verification remain open.

**Historical assessment evidence**

The original assessment observed that backend/src/app.js had no explicit security-header middleware, exposed X-Powered-By: Express, and had no documented cross-origin policy. That evidence describes the earlier implementation and is retained for audit history. It does not describe the current source.

**Current implementation evidence**

The current Express application:

- Disables X-Powered-By.
- Applies Helmet globally.
- Sets X-Content-Type-Options to nosniff.
- Sets X-Frame-Options to DENY.
- Sets Referrer-Policy to no-referrer.
- Applies a restrictive API Content Security Policy.
- Emits HSTS only for secure production requests.

The frontend Vite development server and preview server configure their own response headers. The development CSP permits the required local HMR WebSocket origins and injected style elements. The preview CSP removes those development allowances.

The application uses a same-origin frontend/API architecture. CORS middleware and permissive Access-Control-Allow-Origin headers are intentionally absent. The APP_ALLOWED_ORIGINS setting validates unsafe request sources; it is not a CORS grant.

**Residual deployment limitation**

The production frontend is served separately from Express, and no production hosting configuration was present in the repository. The production frontend host must emit the required CSP and browser-facing headers. Production HTTPS, TLS termination, proxy trust, HSTS persistence and deployed response headers have not been verified.

**Impact**

The current implementation has application-level header and origin controls. The remaining risk is that a future production host could omit the required frontend headers or expose traffic without verified HTTPS and reverse-proxy configuration.

**Remaining mitigation**

- Configure the production frontend host with the reviewed CSP and browser security headers.
- Configure production HTTPS and exact trusted proxy networks.
- Verify actual production API and frontend response headers after deployment.
- Keep cross-origin browser access disabled unless a separately reviewed CORS design is introduced.

**Related work**

- Issue #29 — HTTP security headers, cookie protections and CSRF controls.

**Verification**

- Backend security and application integration tests.
- Frontend security-header Playwright tests.
- Full backend regression suite: 154 tests passed.
- Full frontend unit suite: 192 tests passed.
- Full Playwright suite: 24 tests passed.
- Production frontend build and repository-wide ESLint passed.

Production-host and TLS deployment verification remain outstanding.

### F-08 — Backend Automated Testing Is Missing from GitHub Actions

**Severity:** Medium
**Classification:** Verified CI gap
**Status:** Open

**Evidence**

File:

`.github/workflows/ci.yml`

The current workflow:

- Checks out the repository.
- Installs root dependencies.
- Runs root ESLint.
- Builds the Vue frontend.

It does not:

- Install backend dependencies independently.
- Execute backend automated tests.
- Start an isolated PostgreSQL test service.
- Run backend database integration tests.

**Impact**

Backend regressions may be merged without CI executing the backend test suite.

Local success does not establish that backend checks run on pull requests.

**Recommended mitigation**

Extend GitHub Actions to:

1. Install root dependencies.
2. Install backend dependencies using `backend/package-lock.json`.
3. Provision an isolated PostgreSQL test service.
4. Apply database migrations.
5. Execute backend integration tests.
6. Run frontend linting and build checks.

**Related work**

Proposed follow-up — Add Backend PostgreSQL Integration Tests to CI.

**Verification**

A pull request must demonstrate successful backend installation, migration and test execution.

### F-09 — Automated Dependency Auditing Is Not Configured in CI

**Severity:** Low
**Classification:** Verified CI gap
**Status:** Open

**Evidence**

The current GitHub Actions workflow does not run `npm audit` or another dependency security scanning step.

Local checks on 22 December 2026 reported:

- Frontend: zero known vulnerabilities.
- Backend: zero known vulnerabilities.

**Impact**

New dependency advisories may not be identified automatically during future dependency changes.

**Recommended mitigation**

- Introduce automated dependency vulnerability checks.
- Review audit results in pull requests.
- Define a process for handling severe advisories.
- Avoid blindly applying forced dependency upgrades.
- Review GitHub dependency alerts and lockfile changes.

**Related work**

Proposed follow-up — Add Automated Dependency Security Checks to CI.

**Verification**

Confirm automated scanning runs against both frontend and backend dependency lockfiles.

### F-10 — Application and Database Email Normalization Differ

**Severity:** Medium
**Classification:** Verified integrity weakness
**Status:** Open

**Evidence**

Application repository:

`backend/src/modules/users/users.repository.js`

```javascript
email.trim().toLowerCase()
```

Database migration:

`backend/migrations/1797933640387_create-users.js`

```sql
CHECK (email = LOWER(BTRIM(email)))
```

JavaScript `trim()` removes whitespace defined by ECMAScript, including whitespace and line terminators.

PostgreSQL's default `BTRIM()` uses ordinary spaces as its default trimming character.

The two operations are therefore not fully equivalent.

**Impact**

The repository and database do not implement exactly the same normalization contract.

Direct SQL inserts or future database integrations may accept values that the repository would normalize differently.

This weakens the guarantee that every database write uses one canonical representation.

**Recommended mitigation**

- Define an explicit normalization contract.
- Align PostgreSQL validation with the agreed contract.
- Add regression tests for tabs, line breaks and relevant Unicode whitespace.
- Introduce a new reversible migration.
- Do not rewrite the already-merged Issue #8 migration.

**Related work**

Proposed follow-up — Align User Name and Email Normalization Across Application and Database.

**Verification**

Direct PostgreSQL insertion tests and repository tests must establish equivalent behaviour.

### F-11 — CSRF Protection Is Not Implemented for Future Cookie-Authenticated Operations

**Severity:** High before authenticated state-changing functionality is released

**Classification:** Application implementation gap remediated

**Status:** Remediated in the current application. Production deployment and HTTPS verification remain separate release requirements.

**Historical assessment evidence**

The earlier assessment recorded that authenticated sessions and CSRF middleware had not yet been implemented. That was accurate for the earlier application state but is no longer current.

**Current implementation evidence**

The application uses PostgreSQL-backed server-side sessions with a synchronizer-token strategy.

- A cryptographically random CSRF token is associated with the authenticated session.
- Login and session responses provide the token to the frontend.
- Authenticated state-changing requests send the token in the X-CSRF-Token header.
- Logout requires an authenticated session and a valid token.
- Restaurant creation, update and archival require authentication and a valid token.
- Missing, malformed and incorrect tokens are rejected.
- Token comparison uses a timing-safe comparison.

The application also applies strict request-source validation to every unsafe /api/v1 request, including registration and login.

- An exact configured Origin is accepted.
- Referer is used only when Origin is absent.
- Invalid explicit Origin values are not rescued by Referer.
- Missing, opaque, malformed and untrusted sources are rejected.
- GET, HEAD and OPTIONS bypass the unsafe-request source check.

The session cookie uses HttpOnly, SameSite=Lax and Path=/. Secure is enabled in production. The production cookie name is __Host-resto.sid and the application does not set a Domain attribute.

**Impact**

The original authenticated-session CSRF implementation gap is remediated for the current API routes. New state-changing routes must continue to apply authentication, source-origin validation and the synchronizer-token requirement where they use an authenticated session.

**Related work**

- Issue #10 — Login and Session Lifecycle.
- Issue #13 — Global Authentication State.
- Issue #29 — HTTP security headers, cookie protections and CSRF controls.

**Verification**

- Tests cover exact trusted origins, missing and malformed origins, opaque null origins, untrusted sources and Referer fallback behaviour.
- Authentication and restaurant integration tests verify missing and invalid CSRF token rejection.
- Full backend regression suite: 154 tests passed.
- Full frontend unit suite: 192 tests passed.
- Full Playwright suite: 24 tests passed.

Production HTTPS and deployed cookie behaviour remain release checks, not a reason to describe the implemented application CSRF controls as absent.

### F-12 — Registration and Authentication Abuse Protection

**Severity:** Medium before public exposure
**Classification:** Implementation gap with deployment verification remaining
**Status:** Partially remediated; production verification remains open.

**Historical assessment note**

The following original evidence records the state observed during the earlier security assessment. It is retained for audit history and does not describe the current authentication implementation.

**Original evidence**

The inspected backend did not expose registration or login API endpoints at the time of the assessment.

No application-level rate-limiting middleware was present.

Issue #28 was opened to implement authentication rate limiting and abuse protection.

**Original impact**

The future public authentication endpoints could be abused through:

- Automated registration.
- Password guessing.
- Credential stuffing.
- Excessive requests.
- Resource exhaustion through expensive password-hashing operations.

**Current implementation evidence — Issue #28**

- Login and registration now have separate configurable IP-based request limits.
- Failed login attempts have an additional counter scoped to the client IP and normalized email pair. There is no global account lockout.
- Rate-limit state is stored in `public.auth_rate_limits` using the PostgreSQL adapter and is shared by application instances connected to the same database.
- HMAC-SHA-256 counter identifiers are derived from `SESSION_SECRET`. Raw IP addresses and email addresses are not persisted in counter keys.
- Exceeded limits return a generic HTTP 429 response with `Retry-After` and `Cache-Control: no-store`.
- Rate-limit storage failures fail closed with a generic HTTP 503 response.
- Express proxy trust is disabled by default. Explicit CIDR ranges can be configured for trusted proxies.
- Argon2 operations use a bounded per-process FIFO queue, initially allowing two active operations and eight waiting operations.
- Integration tests cover thresholds, expiry, recovery, pair scoping, shared PostgreSQL state, trusted proxies, overload handling and safe logging.

**Remaining verification**

- Verify the production database migration and application-role permissions in the intended deployment environment.
- Verify actual reverse-proxy CIDRs and forwarded-header sanitization before enabling proxy trust.
- Benchmark Argon2 memory and CPU use against production capacity.
- Verify behavior across deployed application processes.
- Establish operational monitoring and alerting for abuse and storage failures.

**Related work**

- Issue #9 — Registration API.
- Issue #10 — Login and Session Lifecycle.
- Issue #28 — Authentication Rate Limiting and Abuse Protection.

**Verification**

Local automated evidence is provided by `backend/tests/auth-rate-limiter.test.js` and `backend/tests/argon2-work-queue.test.js`. Production deployment verification remains outstanding.

### F-13 — Logging Requires Stronger Sensitive-Data Controls

**Severity:** Medium

**Classification:** Historical verified weakness; backend remediation implemented with residual frontend and deployment work

**Status:** Partially remediated

**Evidence**

The original assessment identified legacy frontend components that logged returned user records. That frontend concern is separately tracked by F-03 and is not closed by the backend changes described here.

Issue #30 introduces centralized Pino structured logging, validated environment-specific log levels and configured sensitive-field redaction in the backend.

The central error middleware emits safe metadata for 5xx failures and excludes expected 4xx errors from its server-error logger. Request IDs are generated by the server and included in central HTTP failure records when available.

The PostgreSQL pool, authentication rate limiter and server lifecycle use stable structured event names. The backend source no longer contains direct `console` logging calls.

**Impact**

The backend logging and error-response exposure described in this finding has been reduced through the implemented application controls.

The separate legacy frontend logging concern remains associated with F-03. Production log collection, retention, access restrictions, monitoring and alerting have not been established by local application tests.

**Implemented mitigation**

- Introduced a shared Pino logger with validated `LOG_LEVEL` values.
- Configured redaction for passwords, password hashes, authentication tokens, cookies, session identifiers, CSRF values and database connection credentials.
- Centralized API error handling and generic unexpected-error responses.
- Added server-generated request correlation IDs.
- Added safe structured error and operational events.
- Added regression tests for sensitive-data exclusion and public error contracts.

**Remaining work**

- Review and remediate the separate legacy frontend logging finding F-03.
- Verify production log collection, retention, access controls and alerting.
- Verify log configuration and request correlation in the intended deployment environment.
- Assess whether dedicated authentication, authorization and administrative audit events are required for the production security-monitoring policy.

**Related work**

- Issue #9 - Registration API.
- Issue #10 - Authentication and Session Lifecycle.
- Issue #28 - Authentication Rate Limiting and Abuse Protection.
- Issue #30 - Secure Error Handling, Structured Logging and Sensitive-Data Redaction.
- Issue #11 - Legacy Registration Frontend Integration.

**Verification**

Backend implementation evidence is provided by:

- `backend/tests/logger.test.js`
- `backend/tests/logging.config.test.js`
- `backend/tests/error.middleware.test.js`
- `backend/tests/app-security.test.js`
- `backend/tests/auth-rate-limiter.test.js`

These tests cover structured output, redaction, configuration, API error contracts, safe 5xx logging, expected 4xx log suppression, request IDs and readiness failures.

Production deployment and operational verification remain outstanding.

### F-14 — Backup and Restoration Security Controls Remain Unverified

**Severity:** Unverified
**Classification:** Unverified operational control
**Status:** Requires further assessment

**Evidence**

This assessment examined database roles, migration configuration and local test isolation.

It did not inspect production backup jobs, backup storage, encryption or restoration procedures.

**Impact**

If backups are exposed or unavailable, confidentiality and availability of user and restaurant data may be affected.

The existence or absence of suitable production backup controls has not been established.

**Recommended mitigation**

- Document backup ownership.
- Define backup retention.
- Encrypt backups at rest and in transit.
- Restrict backup access.
- Test restoration.
- Define recovery objectives.

**Related work**

Proposed follow-up — Define Production Backup and Recovery Controls.

**Verification**

Review backup configuration and perform an authorized restoration test.

### F-15 — Backend Security Middleware and Endpoint Validation Are Incomplete

**Severity:** Medium before business API exposure
**Classification:** Implementation gap
**Status:** Open

**Evidence**

The current backend has:

- Express JSON parsing.
- Operational health endpoints.
- Database readiness checking.

No dedicated request-validation middleware or business API error-handling middleware was identified in the inspected source.

Zod 4 is selected in ADR-0001 but is not yet installed in the backend dependency manifest.

**Impact**

Future API endpoints could be implemented without a consistent validation and error-handling boundary.

Relying exclusively on frontend validation would allow arbitrary direct requests to bypass expected input rules.

The current API has no production business registration endpoint.

**Recommended mitigation**

- Add Zod 4.
- Introduce a reusable request-validation middleware.
- Define schemas at module boundaries.
- Establish a centralized API error handler.
- Return consistent error envelopes.
- Reject unexpected request fields where appropriate.
- Ensure internal errors do not leak implementation details.

**Related work**

- Issue #9 — Secure Registration API.
- Proposed follow-up — Establish Backend Validation and Error-Handling Middleware.

**Verification**

Test missing fields, invalid types, unexpected fields, malformed JSON and internal error responses.

### F-16 — Explicit Request and Resource Limits

**Severity:** Medium
**Classification:** Partially remediated implementation gap
**Status:** Partially remediated; broader resource controls remain open.

**Historical assessment note**

The following evidence records the earlier assessment state. The original parser excerpt is retained to explain why the finding was opened.

**Original evidence**

File:

`backend/src/app.js`

The earlier assessment observed:

    app.use(express.json());

At that time, no explicit JSON body-size limit or application-level resource-concurrency policy was configured in the inspected code.

**Current implementation evidence — Issue #28**

- Express JSON parsing has an explicit 16 KiB request-body limit.
- Oversized JSON requests receive HTTP 413 with a generic error response.
- Login and registration use configurable IP-based request limits.
- Failed login attempts have an additional IP/email-pair limit.
- Argon2 hashing and verification use a bounded per-process FIFO queue.
- Queue exhaustion returns a generic HTTP 503 response instead of admitting unbounded password-hashing work.
- Integration tests cover request thresholds, queue concurrency, overload handling and recovery.

**Remaining verification and scope**

- Broader request and concurrency policies for non-authentication operations remain outside Issue #28.
- Content-type behavior and resource limits for future expensive endpoints require their own endpoint-level review.
- Argon2 limits must be benchmarked and adjusted for the deployed host and application-instance count.

**Related work**

- Issue #9 — Registration API.
- Issue #28 — Rate Limiting and Abuse Protection.
- Proposed follow-up — Define API Request and Resource Limits.

**Verification**

Backend tests cover oversized registration requests, authentication rate limits and bounded concurrent Argon2 operations. Broader API resource-limit verification remains separate work.

## 6. Positive Security Controls Verified

Not every assessment observation is a weakness.

The following controls have supporting evidence.

| Control | Evidence | Status |
|---|---|---|
| Application and migration credential separation | Separate `.env` and `.env.migrate` configuration | Verified |
| Private environment file exclusion | Git ignore inspection | Verified |
| JSON local database exclusion | `db.json` ignored by Git | Verified |
| No inspected private environment files in available Git history | `git ls-files` and `git log --all` | Verified within inspected repository history |
| PostgreSQL application role restrictions | Database privilege queries | Verified |
| Application role cannot create public tables | `has_schema_privilege` result | Verified |
| Application role cannot truncate users | `has_table_privilege` result | Verified |
| Application role cannot access migration schema | Privilege query | Verified |
| Parameterized repository SQL | Source inspection | Verified |
| Password hash excluded from ordinary user records | Repository and integration tests | Verified |
| User email uniqueness | PostgreSQL constraint and integration tests | Verified |
| Test database isolation | Environment and connection identity assertions | Verified |
| Test data cleanup | PostgreSQL user count after testing | Verified |
| Dependency advisory snapshot | Frontend and backend `npm audit` | Zero known vulnerabilities |
| Migration lifecycle | Actual UP, DOWN and reapplication | Verified |
| Express API security headers | Helmet integration and application response tests | Verified in automated tests |
| Unsafe API request-source validation | Exact Origin, Referer fallback and rejection tests | Verified in automated tests |
| Session CSRF enforcement | Authentication and restaurant mutation integration tests | Verified in automated tests |
| Frontend development security headers and CSP | Playwright response-header test | Verified in E2E environment |
| Production cookie configuration | Isolated production environment configuration tests | Configuration verified; live HTTPS response remains unverified |
| Vue production build | Vite production build | Passed |
| Root linting | ESLint | Passed |

## 7. Important Assessment Qualifications

### 7.1 Legacy Password Values

The local `db.json` record structure includes a `password` property.

The actual password values were deliberately not inspected or reproduced.

The frontend submits registration passwords without an Argon2id hashing operation in the observed legacy flow.

The assessment therefore identifies a verified unsafe credential-handling path without asserting the encoding of the two existing credential values.

### 7.2 Network Exposure

Vite and JSON Server report localhost as their default host.

The Express backend does not explicitly supply a host to `server.listen()`.

This confirms a configuration condition, not successful external access.

Actual network reachability requires environmental verification.

### 7.3 Migration Account Password Verification

Migration operations successfully authenticated through the configured `.env.migrate` file.

A separate manually entered password attempt failed authentication.

The discrepancy remains an operational verification item, not an established security vulnerability.

### 7.4 Dependency Auditing

Both npm dependency audits reported zero vulnerabilities on 22 December 2026.

This does not establish the absence of unknown vulnerabilities, malicious packages or unsafe application behaviour.

### 7.5 Penetration Testing

No formal penetration testing, external vulnerability assessment or security certification was performed.

## 8. Recommended Engineering Work

The following mapping converts findings into implementable backlog work.

| Recommended work | Related issue | Priority |
|---|---|---|
| Secure registration and password hashing | #9 | High |
| Login and session management | #10 | High |
| Connect frontend registration | #11 | High |
| Global authentication state and protected routes | #13 | High |
| Restaurant membership and role architecture | #16 | High |
| Membership-based restaurant API | #18 | High |
| Authentication end-to-end testing | #25 | High |
| Authentication rate limiting and abuse protection | #28 | High |
| Production frontend headers, HTTPS, HSTS and trusted-proxy verification | #29 residual deployment work | High before release |
| Backend integration testing in GitHub Actions | Proposed new issue | High |
| Legacy JSON Server retirement | Proposed new issue | Medium |
| Cross-layer whitespace normalization migration | Proposed new issue | Medium |
| Explicit Express host binding | Proposed new issue | Medium |
| Production log retention, access controls and alerting | Proposed new issue | Medium |
| API body-size and resource limits | Proposed new issue | Medium |
| Automated dependency auditing in CI | Proposed new issue | Low |
| Production backup and recovery procedures | Proposed new issue | High before production data |
| Migrator credential operational verification | Existing database operations | Low |

The word "proposed" means these issues have not yet been created.

## 9. Finding Closure Criteria

A finding may only be marked remediated when:

1. The corrective change has been implemented.
2. The change has been reviewed.
3. Relevant automated tests pass.
4. Required security behaviour has been verified.
5. The implementation has been merged.
6. Relevant documentation has been updated.

A documentation-only change does not constitute remediation of an application vulnerability.

Findings must be reassessed when architecture, deployment exposure or application functionality changes.

## 10. References

Internal:

- `docs/architecture/0001-backend-architecture.md`
- `docs/database/users.md`
- `docs/security/threat-model.md`
- `docs/security/security-baseline.md`

External:

- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- OWASP Authentication Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- OWASP Session Management Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- OWASP Authorization Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- OWASP REST Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html
- OWASP CSRF Prevention Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- OWASP Logging Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
- Node.js Network API: https://nodejs.org/api/net.html
- Vite Server Options: https://vite.dev/config/server-options

---

## Assessment Completion

- [x] Security findings identified.
- [x] Severity definitions documented.
- [x] Verified weaknesses distinguished from future implementation gaps.
- [x] Evidence paths and affected components recorded.
- [x] Potential impacts assessed.
- [x] Recommended mitigations documented.
- [x] Existing engineering work mapped.
- [x] Additional work identified without falsely claiming issues were created.
- [x] Positive security controls documented.
- [x] Assessment limitations disclosed.
- [ ] Maintainer review completed.
- [ ] Recommended remediation issues created or linked.
- [ ] Security baseline approved.
