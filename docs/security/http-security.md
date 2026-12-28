# Resto Pro — HTTP Security, Cookies and CSRF

## 1. Purpose and scope

This guide records the current HTTP security implementation for Issue #29 and the checks required before production deployment.

It covers:

- Express API security headers.
- Frontend Content Security Policy.
- Session cookie protections.
- Unsafe-request Origin and Referer validation.
- Synchronizer-token CSRF protection.
- The current same-origin and no-CORS decision.
- Production HTTPS, HSTS and reverse-proxy requirements.

This document does not claim that a production host has been deployed, that external TLS has been verified, or that a penetration test has been performed.

## 2. Architecture and trust boundaries

The current browser application uses relative API paths under /api/v1. Vite proxies these requests to Express during local development and E2E testing.

The Express API and frontend have different response responsibilities:

- Express controls API response headers and validates unsafe API request sources.
- The frontend-serving web server controls headers on the HTML document and static frontend assets.
- A production frontend host must therefore configure its own CSP and browser-facing security headers.

The current architecture does not require cross-origin browser API access.

## 3. Backend security headers

Helmet 9 is used by the Express application.

The application disables X-Powered-By and applies the security-header middleware globally.

The API policy includes:

| Header | API policy |
|---|---|
| Content-Security-Policy | default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none' |
| X-Content-Type-Options | nosniff |
| X-Frame-Options | DENY |
| Referrer-Policy | no-referrer |
| X-Powered-By | Disabled |
| Strict-Transport-Security | Conditional; production and secure request only |

The API CSP is deliberately restrictive because the API serves JSON rather than the frontend document.

## 4. Frontend security headers and CSP

The Vite configuration defines separate development and preview policies.

### 4.1 Development

The development CSP permits:

- Same-origin scripts.
- Local Vite HMR WebSocket connections for the configured development and E2E ports.
- Inline style elements injected by the Vue/Vite development tooling.
- Same-origin assets, data images and blob images.

Inline scripts and inline style attributes remain blocked.

The development CSP is not intended to be copied unchanged to production.

### 4.2 Production build preview

Vite preview uses a stricter policy:

~~~text
default-src 'self';
base-uri 'self';
object-src 'none';
frame-ancestors 'none';
form-action 'self';
script-src 'self';
script-src-attr 'none';
style-src 'self';
style-src-elem 'self';
style-src-attr 'none';
img-src 'self' data: blob:;
font-src 'self' data:;
connect-src 'self'
~~~

The preview server also sets:

- X-Content-Type-Options: nosniff.
- X-Frame-Options: DENY.
- Referrer-Policy: strict-origin-when-cross-origin.

The preview configuration allows the built application to be checked locally. It is not a production hosting configuration.

### 4.3 Production frontend host

The production frontend host MUST emit a CSP compatible with the built application, together with:

- X-Content-Type-Options: nosniff.
- X-Frame-Options: DENY.
- Referrer-Policy: strict-origin-when-cross-origin.
- Strict-Transport-Security only after HTTPS is verified.

The production CSP must be reviewed when external scripts, fonts, images, APIs, frames, analytics or other origins are introduced.

Do not assume that Express API headers protect a separately hosted frontend document.

## 5. Session cookie protections

The existing session middleware configures:

| Attribute | Configuration |
|---|---|
| HttpOnly | Always enabled |
| Secure | Enabled in production |
| SameSite | Lax |
| Path | / |
| Domain | Not set |
| Development/test cookie name | resto.sid |
| Production cookie name | __Host-resto.sid |

The production __Host- prefix requires a Secure cookie, Path=/, and no Domain attribute.

Session cookies are issued by the server-side PostgreSQL session architecture. Idle and absolute expiration are enforced by the application.

The configuration tests verify the production cookie name and Secure setting. The current HTTP integration tests verify HttpOnly, SameSite and Path attributes in the non-production test environment.

The actual production Set-Cookie response must be checked after HTTPS deployment. A configuration test is not a substitute for verifying the deployed response and browser behaviour.

## 6. Trusted request-source validation

The API reads the allowed source origins from APP_ALLOWED_ORIGINS.

Every unsafe method under /api/v1 is subject to request-source validation:

- POST
- PUT
- PATCH
- DELETE

The source policy:

1. Uses Origin when it is present.
2. Uses Referer only if Origin is absent.
3. Requires an exact configured origin.
4. Rejects opaque null origins.
5. Rejects malformed, non-canonical or untrusted values.
6. Does not allow Referer to override an invalid explicit Origin.
7. Rejects an unsafe request when neither accepted source header is present.

A rejected request receives HTTP 403 with error code REQUEST_ORIGIN_INVALID.

GET, HEAD and OPTIONS are treated as safe methods by this middleware. Application code must not introduce state changes through safe methods.

## 7. Synchronizer-token CSRF protection

The application also uses a session-bound synchronizer token for authenticated state changes.

The token is generated for the authenticated session and returned by the login and session endpoints.

The frontend includes the token in the X-CSRF-Token request header for authenticated mutations.

Current protected authenticated mutations include:

- POST /api/v1/auth/logout
- POST /api/v1/restaurants
- PATCH /api/v1/restaurants/:id
- DELETE /api/v1/restaurants/:id

Missing, malformed or incorrect tokens are rejected. Token comparison uses a timing-safe comparison.

Registration and login do not require a synchronizer token because they do not operate on an existing authenticated session. They are still covered by unsafe-request source validation.

New state-changing routes must use the source-origin middleware and, when authenticated by the session cookie, require the synchronizer token.

SameSite=Lax and origin checks are complementary controls. Neither should be treated as a substitute for the synchronizer token on authenticated state-changing operations.

## 8. Same-origin policy and CORS decision

The current frontend calls the API through relative /api/v1 paths. Vite proxies the API during development.

No CORS middleware is enabled. The API does not intentionally send Access-Control-Allow-Origin headers.

This is a deliberate same-origin decision, not an omitted wildcard CORS configuration.

APP_ALLOWED_ORIGINS is used by the server-side request-source validation middleware. It does not itself enable cross-origin requests or browser access to cross-origin responses.

If the frontend and API are later deployed on different public origins, implementation of CORS must be separately reviewed. That work must specify exact allowed origins, credentials, methods, request headers, preflight behaviour and cache variation. The CSRF controls must remain active.

Do not add wildcard credentialed CORS or reflect arbitrary Origin values.

## 9. Environment configuration

APP_ALLOWED_ORIGINS is configured separately for each environment.

| Environment | Example |
|---|---|
| Development | http://localhost:5173,http://127.0.0.1:5173 |
| Backend tests | http://127.0.0.1:5173 |
| Playwright E2E | http://127.0.0.1:5174 |
| Production | https://app.example.com |

The production value is a placeholder. Replace it with the actual canonical public frontend origin before deployment.

Production requires an explicit allowlist. Production entries must:

- Use HTTPS.
- Contain only an origin, not a URL path.
- Contain no username or password.
- Contain no trailing slash.
- Contain no empty entries or duplicates.

Development and test environments may use HTTP localhost origins.

The allowed origin list is not a CORS allowlist.

## 10. HTTPS, HSTS and reverse proxies

The backend emits HSTS only when both conditions are true:

- NODE_ENV is production.
- Express considers the request secure.

The current HSTS value is:

~~~text
max-age=31536000
~~~

includeSubDomains and preload are omitted because all subdomains and preload eligibility have not been verified.

When TLS terminates at a reverse proxy:

1. Configure TRUSTED_PROXY_CIDRS with only the exact proxy IPs or networks.
2. Ensure the proxy overwrites or sanitizes forwarded protocol headers.
3. Do not trust arbitrary client-supplied X-Forwarded-Proto values.
4. Verify that Express recognises the request as secure.
5. Verify actual HSTS and Secure cookie headers over HTTPS.

Production frontend hosting must also provide HTTPS and HSTS after the domain and certificate configuration have been verified.

No production TLS termination, certificate, proxy network or external HSTS persistence has been verified by Issue #29.

## 11. Testing and verification

The implemented controls have been exercised by:

- Backend security middleware and application response tests.
- Environment configuration tests for production and test modes.
- Existing session and CSRF integration tests.
- Frontend Playwright security-header test.
- Direct Playwright API request-origin test.
- Full backend test suite: 154 passed.
- Full frontend unit suite: 192 passed.
- Full browser E2E suite: 24 passed.
- Repository-wide ESLint.
- Vite production build.

Useful commands from the repository root:

~~~powershell
npm --prefix backend test
npm run lint
npm test
npm run build
npm run test:e2e
~~~

Automated local test success does not establish production-host correctness.

## 12. Production release checklist

Before public release:

- [ ] Configure HTTPS for the frontend and API.
- [ ] Configure the production frontend host with the approved CSP and browser security headers.
- [ ] Set production APP_ALLOWED_ORIGINS to the exact HTTPS frontend origin or origins.
- [ ] Verify the actual production Set-Cookie response has Secure, HttpOnly, SameSite=Lax, Path=/ and no Domain attribute.
- [ ] Verify the production cookie name is __Host-resto.sid.
- [ ] Configure exact TRUSTED_PROXY_CIDRS if TLS terminates upstream.
- [ ] Verify forwarded protocol handling and HSTS over the deployed HTTPS connection.
- [ ] Confirm HSTS scope is appropriate for the production domain.
- [ ] Confirm the frontend and API use the intended same-origin architecture.
- [ ] Perform an external security review and penetration test appropriate to the release.

## 13. Related implementation

- Issue #29 — HTTP security headers, cookie protections and CSRF controls.
- docs/security/security-baseline.md
- docs/security/security-findings.md
- docs/security/threat-model.md
