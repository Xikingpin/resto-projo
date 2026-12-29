# Resto Pro — Application Security Baseline

- **Project:** Resto Pro
- **Related issue:** #27 — Application Security Baseline and Threat Model
- **Architecture reference:** ADR-0001
- **Assessment date:** 22 December 2026
- **Status:** Proposed first-release security baseline

---

## 1. Purpose

This document defines the minimum security requirements for the first production release of Resto Pro.

It translates the threat model into practical, testable engineering requirements.

It applies to:

- The Vue frontend.
- The Express backend.
- PostgreSQL.
- User authentication.
- Session management.
- Restaurant membership and authorization.
- API communication.
- Application configuration.
- CI/CD and dependencies.
- Logging and operational data protection.

A requirement marked as mandatory must be implemented and verified before the corresponding functionality is considered production-ready.

This baseline does not claim that the current application satisfies every requirement.

## 2. Security Principles

Resto Pro must follow these principles:

1. Treat all browser-originated data as untrusted.
2. Validate data on the backend.
3. Apply least privilege to users, applications and database roles.
4. Deny access by default.
5. Enforce authorization on the backend.
6. Never store plaintext passwords.
7. Minimize exposure of personal and sensitive information.
8. Protect credentials and session identifiers.
9. Use established cryptographic libraries.
10. Make security controls testable.
11. Keep secrets outside source control.
12. Record security-relevant events without recording sensitive values.
13. Prefer explicit configuration over framework defaults.
14. Treat development infrastructure separately from production infrastructure.

## 3. Password and Credential Security

### 3.1 Password Hashing

**Requirement: SEC-PWD-01**

Passwords MUST be hashed using Argon2id before persistence.

Requirements:

- Use a maintained password-hashing library.
- Do not implement custom password-hashing algorithms.
- Use a unique cryptographically secure salt per password.
- Store only the encoded password hash.
- Never return password hashes through normal user API responses.
- Never log plaintext passwords or password hashes.
- Benchmark the selected parameters on the intended deployment environment.

The initial Argon2id configuration MUST meet at least the OWASP Password Storage Cheat Sheet baseline:

| Parameter | Minimum |
|---|---:|
| Memory | 19 MiB |
| Iterations | 2 |
| Parallelism | 1 |

Higher parameters may be selected after benchmarking.

The encoded hash MUST retain its algorithm and parameter information so that verification can use the parameters associated with that hash.

### 3.2 Password Policy

**Requirement: SEC-PWD-02**

Until MFA is available, new passwords MUST:

- Contain at least 15 Unicode code points.
- Support passphrases.
- Allow spaces and Unicode characters.
- Allow a maximum length of at least 64 characters; the initial application policy should allow up to 128 Unicode code points.
- Not be silently truncated.
- Not be subject to arbitrary uppercase, lowercase, digit or symbol composition rules.
- Be processed consistently during registration and future login.

An application-level input byte limit must also be documented to prevent excessively large password inputs from creating resource-consumption problems.

The application SHOULD reject commonly used or known-compromised passwords using an appropriate maintained local blocklist.

Passwords MUST NOT be submitted to an unrelated third-party password-checking service.

### 3.3 Credential Handling

**Requirement: SEC-PWD-03**

Plaintext passwords MUST exist only for the duration required to process an authentication request.

They MUST NOT appear in:

- Application logs.
- Error responses.
- Database records.
- Browser console messages.
- Analytics events.
- URLs.
- Application monitoring payloads.

Password confirmation is a frontend validation value and MUST NOT be persisted.

## 4. Authentication Security

### 4.1 Authentication Model

**Requirement: SEC-AUTH-01**

Resto Pro MUST use the server-side session architecture approved in ADR-0001.

The browser receives an opaque session identifier, while session data remains server-side.

A production in-memory session store is prohibited.

### 4.2 Session Identifier

**Requirement: SEC-AUTH-02**

Session identifiers MUST:

- Be generated using a cryptographically secure random source.
- Be sufficiently unpredictable.
- Be regenerated after successful authentication.
- Be invalidated on logout.
- Be invalidated when appropriate security-sensitive account changes occur.
- Never be placed in URLs.
- Never appear in application logs.

### 4.3 Session Cookie

**Requirement: SEC-AUTH-03**

Production session cookies MUST use:

- HttpOnly.
- Secure.
- An explicit SameSite policy.
- An appropriately restricted cookie path.
- No unnecessary Domain attribute.

The current application configures its session cookie as follows:

- HttpOnly is always enabled.
- Secure is enabled in production.
- SameSite is Lax.
- Path is restricted to /.
- No Domain attribute is set.
- The production cookie name is __Host-resto.sid; other environments use resto.sid.

The production __Host- cookie configuration requires Secure, Path=/ and no Domain attribute. The configuration is verified through isolated production environment tests. The existing HTTP integration test also verifies HttpOnly, SameSite=Lax and Path=/ in the test environment.

A production HTTPS response and deployed cookie behaviour must still be verified after the production host and TLS termination are configured.

### 4.4 Session Expiration

**Requirement: SEC-AUTH-04**

The server MUST enforce:

- An idle session timeout.
- An absolute session lifetime.
- Server-side expiration.
- Session invalidation on logout.
- Session invalidation when the account is disabled or otherwise requires revocation.

Clearing the browser cookie alone does not count as complete logout.

The exact idle and absolute timeout values must be approved before the first authenticated production release.

## 5. Authorization and Access Control

The restaurant-specific domain model and initial role boundaries are defined in [ADR-0002: Restaurant and Membership Domain Model](../architecture/0002-restaurant-membership-domain.md) and [the restaurant and membership database specification](../database/restaurants-and-memberships.md).

These documents describe the intended architecture, not verified implementation status. The membership-management permission matrix is approved in [ADR-0003: Restaurant Membership Management Authorization Matrix](../architecture/0003-membership-management-authorization.md). Permissions for other restaurant operations remain subject to separate documentation and approval. Membership-based authorization, restaurant-scoped queries, ownership transactions, and cross-tenant security tests must be implemented and verified before the corresponding functionality is released.

### 5.1 Default Deny

**Requirement: SEC-AUTHZ-01**

Protected backend resources MUST deny access unless authorization has been explicitly established.

Frontend route guards are not authorization controls.

### 5.2 User Isolation

**Requirement: SEC-AUTHZ-02**

Users MUST NOT gain access to another user's private information merely by changing an identifier in a request.

User-specific operations must establish ownership or another explicit authorization rule.

### 5.3 Restaurant Isolation

**Requirement: SEC-AUTHZ-03**

Every protected restaurant operation MUST verify:

1. The authenticated user.
2. The requested restaurant.
3. The user's membership in that restaurant.
4. The user's relevant membership role.
5. The requested action's permission requirements.

Restaurant IDs supplied by clients MUST NOT be treated as proof of membership.

### 5.4 Membership Roles

**Requirement: SEC-AUTHZ-04**

The initial roles remain:

- Owner.
- Administrator.
- Staff.

Roles belong to restaurant memberships, not global user accounts.

Membership-management permissions are documented and approved in [ADR-0003: Restaurant Membership Management Authorization Matrix](../architecture/0003-membership-management-authorization.md). Permissions for other restaurant operations remain subject to separate documentation and approval.

### 5.5 Public User Directory

**Requirement: SEC-AUTHZ-05**

Unauthenticated public access to the global user directory is prohibited.

User responses MUST expose only the information required by the requesting operation.

## 6. Request Validation and API Security

### 6.1 Server-Side Validation

**Requirement: SEC-API-01**

Zod 4 MUST validate untrusted business API request data.

Validation schemas must define:

- Required fields.
- Field types.
- Maximum and minimum lengths.
- Accepted formats.
- Expected object structure.
- Appropriate normalization rules.

Frontend validation is supplementary.

Unexpected fields should be rejected rather than silently treated as trusted input.

### 6.2 Request Size

**Requirement: SEC-API-02**

The backend MUST enforce a request-body size limit appropriate to the endpoint.

Oversized requests MUST be rejected with HTTP 413.

Initial JSON business API requests SHOULD use a conservative limit, such as 16 KiB, unless an endpoint has an approved larger requirement.

### 6.3 Content Types

**Requirement: SEC-API-03**

Endpoints accepting JSON bodies MUST require the documented JSON content type.

Unsupported media types MUST return HTTP 415.

Responses must specify their correct content type.

### 6.4 Database Queries

**Requirement: SEC-API-04**

Dynamic database values MUST be supplied through parameterized SQL queries.

User input MUST NOT be concatenated into executable SQL.

Database identifiers that cannot be parameterized must use explicit allowlists when dynamically selected.

### 6.5 Request Methods

**Requirement: SEC-API-05**

State-changing operations MUST use appropriate HTTP methods.

GET requests MUST NOT perform state-changing operations.

### 6.6 Response Security

**Requirement: SEC-API-06**

API responses MUST:

- Follow the agreed success/error envelope.
- Exclude password hashes and other secret values.
- Avoid internal stack traces.
- Avoid database connection information.
- Avoid unnecessary user data.
- Use appropriate HTTP status codes.
- Set appropriate cache directives for sensitive responses.

Sensitive authenticated responses SHOULD use:

`Cache-Control: no-store`

### 6.7 HTTP Status Codes

The API should use status codes consistently.

| Status | Intended use |
|---|---|
| 200 | Successful request |
| 201 | Resource created |
| 400 | Invalid request |
| 401 | Authentication required or invalid authentication |
| 403 | Authenticated but not authorized |
| 404 | Requested resource unavailable |
| 409 | Resource conflict |
| 413 | Request body too large |
| 415 | Unsupported media type |
| 422 | Semantic validation failure, where adopted by the API contract |
| 429 | Rate limit exceeded |
| 500 | Unexpected internal failure |
| 503 | Required service unavailable |

The exact contract for each endpoint must be documented and tested.

## 7. CSRF Protection

**Requirement: SEC-CSRF-01**

Resto Pro uses browser cookies for server-side session authentication. CSRF protections are implemented for the current same-origin application.

The API applies two complementary controls to unsafe methods (POST, PUT, PATCH and DELETE):

1. A trusted request-source check is applied to every unsafe request under /api/v1, including unauthenticated registration and login requests.
2. Authenticated state-changing endpoints additionally require the session synchronizer token in the X-CSRF-Token request header.

The request-source policy:

- Accepts an exact configured Origin.
- Uses Referer only when Origin is absent.
- Rejects an invalid, opaque null, malformed or untrusted Origin.
- Does not allow a valid Referer to override an invalid explicit Origin.
- Rejects unsafe requests when neither acceptable source header is present.
- Uses the exact APP_ALLOWED_ORIGINS configuration.

The synchronizer token is generated for the authenticated server-side session and returned by the login and session endpoints. Authenticated logout and restaurant creation, update and archival operations require the token.

Registration and login are not authenticated-session mutations and do not require a session-bound synchronizer token. They are still protected by the unsafe-request source-origin policy.

GET, HEAD and OPTIONS are treated as safe methods by the origin middleware. Application routes must not use safe methods to mutate state.

SameSite cookies and CORS are defense-in-depth or browser cross-origin controls; neither replaces the server-side CSRF checks.

The current implementation and regression tests are documented in http-security.md.

## 8. CORS and Cross-Origin Access

**Requirement: SEC-CORS-01**

The current application uses a same-origin browser architecture. Frontend API calls use the relative /api/v1 path. Vite proxies those requests to the backend in development.

No CORS middleware is enabled, and the API does not intentionally emit Access-Control-Allow-Origin headers. This is deliberate: the current application does not require cross-origin browser access to its API.

APP_ALLOWED_ORIGINS is the server-side allowlist used to validate the source of unsafe requests. It is not a CORS configuration and does not grant browser permission to read cross-origin responses.

Requirements for the current architecture:

- Keep the frontend and API on the same public browser origin.
- Do not introduce permissive CORS headers.
- Continue validating unsafe request origins on the server.
- Do not treat browser CORS enforcement as authorization or CSRF protection.

If a future deployment places the frontend and API on different origins, it MUST introduce a separately reviewed CORS design. That design must specify exact allowed origins, credential behaviour, methods, request headers, preflight handling and cache variation. CSRF protection must remain in place. An origin added to APP_ALLOWED_ORIGINS alone does not enable cross-origin browser access.

## 9. HTTP Security Headers and Transport Security

**Requirement: SEC-HEAD-01**

The Express API disables the X-Powered-By framework-identification header and applies Helmet security headers globally.

The API response policy includes:

| Header/control | Current API policy |
|---|---|
| X-Content-Type-Options | nosniff |
| X-Frame-Options | DENY |
| Referrer-Policy | no-referrer |
| Content-Security-Policy | default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none' |
| X-Powered-By | Disabled |
| Strict-Transport-Security | max-age=31536000 only for secure production requests |

The frontend is served separately from the Express API in the current development architecture. Vite configures development headers and a development CSP that permits the required local HMR WebSocket connections and injected style elements while blocking inline style attributes.

Vite preview uses a stricter production-build CSP without development HMR or inline style allowances. The preview configuration is a local verification aid, not the production hosting configuration.

The production frontend-serving host MUST emit the appropriate browser-facing security headers and CSP. Express API headers do not protect HTML and JavaScript served by a separate frontend host.

A production frontend host should enforce a policy compatible with the built application:

- default-src 'self'
- base-uri 'self'
- object-src 'none'
- frame-ancestors 'none'
- form-action 'self'
- script-src 'self'
- script-src-attr 'none'
- style-src 'self'
- style-src-elem 'self'
- style-src-attr 'none'
- img-src 'self' data: blob:
- font-src 'self' data:
- connect-src 'self'

The production policy must be reviewed again if external assets, APIs, fonts, frames or other origins are introduced.

### 9.1 Transport Security

**Requirement: SEC-HEAD-02**

All production application and API traffic carrying credentials or sensitive information MUST use HTTPS.

The backend emits HSTS only when NODE_ENV is production and Express considers the request secure. The current value is max-age=31536000. includeSubDomains and preload are deliberately omitted because subdomain and preload readiness have not been established.

When TLS terminates at a reverse proxy, TRUSTED_PROXY_CIDRS must contain only the exact trusted proxy networks. The proxy must sanitize and set forwarded protocol information correctly. Do not trust arbitrary client-supplied forwarded headers.

The production frontend host must also emit HSTS after HTTPS has been verified for the relevant domain.

No production deployment, certificate, TLS termination, browser HSTS persistence or external host configuration has been verified as part of this application change. Those remain release checks.

## 10. Logging and Monitoring

### 10.1 Sensitive Data Redaction

**Requirement: SEC-LOG-01**

The application MUST NOT log:

- Passwords.
- Password hashes.
- Session identifiers.
- Database passwords.
- Authentication tokens.
- Secret keys.
- Unnecessary sensitive personal information.

Request bodies containing credentials must be excluded from routine request logging.

### 10.2 Security Events

**Requirement: SEC-LOG-02**

Security-relevant events SHOULD be recorded, including:

- Authentication successes and failures.
- Session invalidation.
- Authorization failures.
- Rate-limit events.
- Suspicious request patterns.
- Database availability errors.
- Important administrative operations.

Logs should identify relevant timestamps and request correlation identifiers without exposing credentials.

### 10.3 Error Responses

**Requirement: SEC-LOG-03**

Internal errors MUST be recorded safely.

Production API error responses MUST NOT expose stack traces, SQL statements, database credentials or filesystem details.

Client-facing error messages must follow the API error contract.

### 10.4 Implemented backend controls and remaining operational work

The backend implementation now provides:

- A shared Pino structured JSON logger with validated `LOG_LEVEL` configuration.
- Server-generated request IDs returned through `X-Request-Id`.
- Centralized API error handling with generic responses for unexpected failures.
- Safe metadata logging for central 5xx failures, while expected 4xx failures are excluded from that error logger.
- Structured operational events for authentication rate-limit storage failures, PostgreSQL idle-client failures and server lifecycle events.
- Configured redaction for credential, token, session, CSRF and database connection fields.

The application does not log raw request bodies or serialize raw exceptions through these logging paths. Redaction is a secondary safeguard and does not replace the requirement to avoid logging sensitive objects.

The current implementation is not a complete authentication or authorization audit trail. Dedicated events for every authentication success or failure, authorization denial and administrative action remain outside this change.

Application-level tests provide evidence for logger configuration, redaction, centralized error handling, request correlation and readiness failures. See the [Backend Error Handling and Structured Logging Guide](../../backend/docs/error-handling-and-logging.md).

Production log collection, retention, access controls, alerting, external monitoring and deployment-level correlation remain operational verification items. Their completion must not be inferred from local automated tests.

## 11. Secret and Environment Management

**Requirement: SEC-SECRET-01**

Real environment files MUST remain excluded from Git.

Example environment templates may be committed only when they contain placeholders and no real secrets.

**Requirement: SEC-SECRET-02**

The application and migration processes MUST use separate database credentials.

**Requirement: SEC-SECRET-03**

Production credentials must be provided through an approved secret-management mechanism.

**Requirement: SEC-SECRET-04**

Secrets must have documented ownership, access restrictions and rotation procedures.

**Requirement: SEC-SECRET-05**

Credentials that are suspected or confirmed to be exposed must be revocable and replaceable.

**Requirement: SEC-SECRET-06**

Test environments must not require production credentials or production user information.

The current local implementation already separates application, migration and test environment files.

Production secret provisioning and automated rotation remain deployment work.

## 12. Database Security

### 12.1 Least Privilege

**Requirement: SEC-DB-01**

The application database role MUST NOT have schema-management or database-administration privileges.

The migration process must use a separate role.

### 12.2 Parameterized Operations

**Requirement: SEC-DB-02**

All dynamic database values must use parameterized queries.

### 12.3 Data Integrity

**Requirement: SEC-DB-03**

Critical business invariants should be enforced through database constraints where appropriate.

Application validation must not replace unique constraints or foreign keys.

### 12.4 Isolation

**Requirement: SEC-DB-04**

Automated integration tests must use isolated test databases.

Tests must verify the intended database identity before destructive setup or cleanup.

### 12.5 Backups

**Requirement: SEC-DB-05**

Production backups must:

- Be access-controlled.
- Be protected against unauthorized modification.
- Be encrypted at rest and in transit.
- Have documented retention.
- Be tested through restoration procedures.

## 13. Abuse Protection and Rate Limiting

**Requirement: SEC-RATE-01**

Public registration, login and other abuse-sensitive endpoints must have appropriate rate limiting before first release.

Requirements:

- Protect against brute-force attempts.
- Limit registration abuse.
- Return HTTP 429 when appropriate.
- Avoid leaking account credentials or authentication details.
- Avoid relying solely on user-supplied identifiers.
- Avoid account-lockout strategies that create easy denial-of-service opportunities.

Limits must account for legitimate shared networks and business environments.

A multi-instance deployment must use rate-limit state that is shared or coordinated across instances.

Issue #28 has implemented initial registration and login abuse-protection controls.

The current defaults are 60 login requests per IP per 900 seconds, 10 registration requests per IP per 3,600 seconds, and five failed login attempts per IP/normalized-email pair per 900 seconds.

Shared counter state is stored in PostgreSQL. Counter identifiers use HMAC-derived digests, and failed-login throttling does not create a global account lockout.

Argon2 operations are bounded per process, with two active operations and eight waiting operations by default. A full queue or unavailable rate-limit store fails closed with a generic HTTP 503 response.

Production proxy configuration, Argon2 capacity benchmarking, deployment-level multi-instance verification and operational monitoring remain release-readiness checks. SEC-RATE-01 remains mandatory until these controls have been verified in the intended deployment environment.

## 14. Dependency and Supply-Chain Security

**Requirement: SEC-SUPPLY-01**

The frontend and backend must have independently maintained lockfiles.

**Requirement: SEC-SUPPLY-02**

CI must perform clean dependency installations using the committed lockfiles.

**Requirement: SEC-SUPPLY-03**

Dependency vulnerability checks must run as part of the repository's automated quality process.

**Requirement: SEC-SUPPLY-04**

Dependency upgrades must be reviewed for security, compatibility and behavioural changes.

**Requirement: SEC-SUPPLY-05**

GitHub Actions must use appropriately restricted permissions.

Third-party workflow actions must be reviewed and maintained.

The current workflow has read-only contents permission, but does not yet install or test the backend package independently.

## 15. Frontend Security

**Requirement: SEC-FE-01**

The frontend must never hold database credentials or backend-only secrets.

**Requirement: SEC-FE-02**

Sensitive credentials and session identifiers must not be placed in application-managed browser storage unless an explicitly approved architectural requirement justifies it.

The current assessment did not identify `localStorage`, `sessionStorage` or JavaScript-readable session-cookie usage in the inspected frontend source.

**Requirement: SEC-FE-03**

Untrusted HTML must not be rendered through unsafe HTML injection mechanisms.

**Requirement: SEC-FE-04**

Frontend route guards must reflect authenticated application state but cannot replace backend authorization.

**Requirement: SEC-FE-05**

Sensitive data must not be logged to browser consoles in production.

## 16. Development Infrastructure

**Requirement: SEC-DEV-01**

Development services must use explicit and documented network binding.

**Requirement: SEC-DEV-02**

JSON Server is legacy development infrastructure and must not be exposed as a production API.

**Requirement: SEC-DEV-03**

Local development data must remain outside version control.

**Requirement: SEC-DEV-04**

JSON Server must be retired after frontend migration and legacy data handling are completed.

**Requirement: SEC-DEV-05**

Development infrastructure must not use production database credentials or production user data.

The current repository contains a tracked `db.example.json` template and an ignored local `db.json`.

The actual legacy password values have not been inspected as part of this assessment.

**Frontend migration status (Issue #15):** The active Vue registration
and personal-profile flows now use the Express API. The legacy
`UsersList.vue` component has been removed, and `/users` redirects to
the protected `/profile` route. JSON Server has not been retired:
the dependency, development command and legacy data remain subject to
the decommissioning requirement above.

## 17. Error Handling and Availability

**Requirement: SEC-ERR-01**

The backend must provide a centralized error-handling mechanism for business APIs.

**Requirement: SEC-ERR-02**

Unexpected failures must not terminate the application with unhandled promise rejections.

**Requirement: SEC-ERR-03**

Resource-consuming operations, including password hashing, must have reasonable input and concurrency limits.

**Requirement: SEC-ERR-04**

Operational health endpoints must not disclose internal infrastructure secrets.

**Requirement: SEC-ERR-05**

The application must handle database unavailability safely and return appropriate service errors.

## 18. First-Release Security Acceptance Criteria

The following controls are mandatory before the first production release.

| ID | Requirement | Verification evidence |
|---|---|---|
| SEC-PWD-01 | Argon2id password hashing | Hash and verification tests |
| SEC-PWD-02 | Approved password policy | Unit and API validation tests |
| SEC-PWD-03 | Sensitive credential redaction | Logging and response tests |
| SEC-AUTH-01 | PostgreSQL-backed server sessions | Session integration tests |
| SEC-AUTH-02 | Secure session identifier handling | Session lifecycle tests |
| SEC-AUTH-03 | Secure cookie configuration | HTTP header assertions |
| SEC-AUTH-04 | Session expiration and invalidation | Expiry and logout tests |
| SEC-AUTHZ-01 | Default-deny authorization | Unauthorized access tests |
| SEC-AUTHZ-02 | User data isolation | Cross-user access tests |
| SEC-AUTHZ-03 | Restaurant isolation | Cross-restaurant integration tests |
| SEC-API-01 | Zod server-side validation | Invalid request tests |
| SEC-API-02 | Request-size enforcement | Oversized body tests |
| SEC-API-03 | Content-type enforcement | HTTP 415 tests |
| SEC-API-04 | Parameterized SQL | Repository tests and review |
| SEC-API-05 | Safe HTTP method semantics | API tests verify GET requests do not mutate state |
| SEC-API-06 | Safe API responses | Response serialization tests |
| SEC-CSRF-01 | CSRF protection | Invalid and valid token tests |
| SEC-CORS-01 | Same-origin API access and explicit cross-origin decision | Same-origin design review, rejected-origin tests and no permissive CORS headers; add CORS tests if cross-origin access is introduced |
| SEC-HEAD-01 | HTTP security headers and CSP | Backend header tests, frontend Playwright header test and production-host configuration review |
| SEC-HEAD-02 | HTTPS production traffic and HSTS | Production TLS, trusted-proxy and external response verification; deployment verification remains open |
| SEC-LOG-01 | Sensitive data redaction | Logging assertions |
| SEC-SECRET-01–06 | Secret management | Repository and deployment review |
| SEC-DB-01–05 | Database security and backups | Privilege and restore tests |
| SEC-RATE-01 | Abuse protection | Rate-limit integration tests |
| SEC-SUPPLY-01–05 | Dependency and CI security | Automated workflow results |
| SEC-FE-01–05 | Frontend security | Source review and browser tests |
| SEC-DEV-01–05 | Development environment isolation | Configuration inspection |
| SEC-ERR-01–05 | Safe error and availability handling | API integration tests |

A requirement must not be marked satisfied merely because it has been documented.

## 19. Deferred Implementation Work

The security baseline describes requirements and evidence; it does not itself implement controls.

Related completed engineering work includes:

| Area | Related issue |
|---|---|
| User registration and password hashing | #9 |
| Login and server-side sessions | #10 |
| Frontend authentication state | #13 |
| Restaurant ownership and membership model | #16 |
| Membership-based restaurant API | #18 |
| Authentication end-to-end tests | #25 |
| Rate limiting and abuse protection | #28 |
| HTTP security headers, origin validation and CSRF controls | #29 |

Remaining work includes:

- Production frontend-host security headers and CSP deployment.
- Production HTTPS, TLS termination and trusted-proxy verification.
- Production session-cookie response verification.
- Production environment and origin allowlist configuration.
- Production backup and secret-management procedures.
- Security monitoring and incident response.
- External security assessment or penetration testing.

The absence of a CORS middleware is intentional for the current same-origin application. A future cross-origin architecture requires a separate CORS design and review.

## 20. References

The following sources inform the security baseline:

- ADR-0001 — Backend Architecture and Technology Selection.
- OWASP Password Storage Cheat Sheet.
- OWASP Authentication Cheat Sheet.
- OWASP Session Management Cheat Sheet.
- OWASP CSRF Prevention Cheat Sheet.
- OWASP REST Security Cheat Sheet.
- OWASP Authorization Cheat Sheet.
- OWASP Logging Cheat Sheet.
- OWASP Secrets Management Cheat Sheet.
- OWASP HTTP Headers Cheat Sheet.
- Express Production Best Practices: Security.

Reference links:

- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html
- https://expressjs.com/en/advanced/best-practice-security.html

---

## Baseline Approval

This document defines the proposed minimum security standard for Resto Pro's first production release.

- [x] Security principles documented.
- [x] Password storage requirements defined.
- [x] Session security requirements documented.
- [x] Authorization and isolation requirements documented.
- [x] API validation and security requirements defined.
- [x] CSRF and CORS requirements documented.
- [x] Secret-management requirements documented.
- [x] Database security requirements documented.
- [x] Dependency and CI requirements documented.
- [x] First-release acceptance criteria defined.
- [ ] Maintainer review and approval.
- [ ] Required implementation work completed and verified.
