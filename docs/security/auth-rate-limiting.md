# Authentication Rate Limiting and Abuse Protection

## 1. Purpose

Resto Pro applies request rate limits and bounded password-hashing capacity to the public authentication endpoints:

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`

The implementation is intended to reduce automated registration, password guessing, credential stuffing, excessive authentication requests and resource exhaustion.

It does not provide a general-purpose API gateway, WAF, CAPTCHA, MFA or account-recovery system.

## 2. Default policies

The initial application defaults are:

| Policy | Scope | Points | Duration |
|---|---|---:|---:|
| Login request limit | Client IP | 60 | 900 seconds |
| Registration request limit | Client IP | 10 | 3,600 seconds |
| Failed login limit | Client IP and normalized email pair | 5 | 900 seconds |

All requests reaching the registration or login route consume the relevant IP-based points, including requests that subsequently fail schema validation.

The failed-login limiter atomically reserves a point for each IP/normalized-email pair before password verification. Invalid credentials retain the point; successful authentication clears the pair counter. This prevents concurrent requests from all passing a read-before-write threshold check. Argon2 capacity or infrastructure failures refund only the unverified reservation, preserving earlier failed-password points. Successful authentication deletes the pair counter.

The failed-login limit is scoped to an IP and email pair. It is not a global account lockout. A failed-login counter is cleared after successful password verification.

The defaults are starting values, not a substitute for deployment-specific traffic analysis. Legitimate users behind shared networks may share an IP-based allowance.

## 3. Rate-limit storage

Rate-limit state is stored in PostgreSQL in:

`public.auth_rate_limits`

The backend uses `rate-limiter-flexible` and its PostgreSQL adapter. The table is created by the database migration, not by application startup.

All application instances connected to the same database use shared counter state. An in-memory-only limiter is not used.

The backend application role requires:

- SELECT
- INSERT
- UPDATE
- DELETE

on `public.auth_rate_limits`.

The application role does not need CREATE permission on the `public` schema or access to the protected migration-history schema. Database migrations run under the designated migration role.

Expired counters are eligible for cleanup by the limiter's configured cleanup mechanism. Retention and storage growth should be monitored as part of deployment operations.

## 4. Identifier protection

The limiter does not store raw client IP addresses or email addresses as counter keys.

It derives a dedicated HMAC key from `SESSION_SECRET`, with purpose separation, and uses HMAC-SHA-256 to create opaque counter identifiers.

The failed-login identifier combines the client IP and normalized email before deriving its digest.

The stored key contains a policy prefix and hexadecimal digest. It does not contain the underlying IP address or email address.

All instances sharing rate-limit state must use the same session secret. Secret rotation changes the derived HMAC key and therefore creates a new counter namespace. Old counter records expire through the normal expiry and cleanup process.

Do not log raw credentials, password hashes, session secrets, client IPs or email addresses as part of rate-limit processing.

## 5. Client IP and trusted proxies

The application uses Express `req.ip` as its client address source.

`TRUSTED_PROXY_CIDRS` is empty by default. With that default, Express proxy trust is disabled and client-supplied `X-Forwarded-For` values are not treated as authoritative.

When operating behind a reverse proxy:

1. Identify the actual proxy addresses or network ranges.
2. Configure only those ranges in `TRUSTED_PROXY_CIDRS`.
3. Ensure the proxy overwrites or sanitizes forwarded client-address headers.
4. Verify the resulting client IP through the deployed network path.

Do not configure blanket proxy trust or an arbitrary hop count. A proxy configuration that trusts attacker-controlled forwarding headers can allow rate-limit bypass.

The test suite verifies disabled proxy trust and explicitly configured CIDR behavior. It does not replace verification of the actual production network topology.

## 6. HTTP response behavior

### Rate limit exceeded

HTTP status: `429 Too Many Requests`

Response header:

- `Retry-After`: positive integer number of seconds before retry.
- `Cache-Control: no-store`.

Response body:

    {
      "error": {
        "code": "RATE_LIMIT_EXCEEDED",
        "message": "Too many requests. Please try again later."
      }
    }

The response is generic and does not reveal which limiter or identifier caused the rejection.

### Authentication temporarily unavailable

HTTP status: `503 Service Unavailable`

This response is used when required rate-limit storage is unavailable or the bounded Argon2 queue is full.

Response header:

- `Cache-Control: no-store`.

Response body:

    {
      "error": {
        "code": "AUTHENTICATION_TEMPORARILY_UNAVAILABLE",
        "message": "Authentication is temporarily unavailable. Please try again later."
      }
    }

The application fails closed when rate-limit storage cannot be used. Internal database errors and queue details are not returned to clients.

A `Retry-After` header is not currently included for this generic 503 response.

## 7. Bounded Argon2 operations

Registration hashing, known-account password verification, unknown-account dummy verification and the one-time dummy hash initialization use the same bounded FIFO work queue.

Initial defaults are:

| Setting | Default |
|---|---:|
| `ARGON2_MAX_CONCURRENT_OPERATIONS` | 2 |
| `ARGON2_MAX_QUEUED_OPERATIONS` | 8 |

The limits apply per backend process, not globally across the deployment.

When all active slots and waiting positions are occupied, excess work is rejected and the authentication route returns the generic 503 response.

Capacity must be benchmarked against the actual host memory, CPU and expected request volume. Increasing the number of application instances increases the deployment's aggregate possible Argon2 concurrency.

## 8. Environment variables

| Variable | Default | Purpose |
|---|---:|---|
| `AUTH_LOGIN_IP_POINTS` | 60 | Login requests per IP window |
| `AUTH_LOGIN_IP_DURATION_SECONDS` | 900 | Login IP window |
| `AUTH_REGISTER_IP_POINTS` | 10 | Registration requests per IP window |
| `AUTH_REGISTER_IP_DURATION_SECONDS` | 3600 | Registration IP window |
| `AUTH_LOGIN_FAILURE_POINTS` | 5 | Failed credentials per IP/email pair |
| `AUTH_LOGIN_FAILURE_DURATION_SECONDS` | 900 | Failed-login window |
| `ARGON2_MAX_CONCURRENT_OPERATIONS` | 2 | Active hashing operations per process |
| `ARGON2_MAX_QUEUED_OPERATIONS` | 8 | Waiting hashing operations per process |
| `TRUSTED_PROXY_CIDRS` | Empty | Explicit trusted proxy CIDRs |

The values are validated during environment configuration loading.

Use the tracked `.env.example`, `.env.test.example` and `.env.e2e.example` files as templates. Actual environment files and secrets must remain untracked.

## 9. Testing

### End-to-end test environment

The dedicated Playwright E2E environment uses an explicit registration
allowance of 100 requests per client IP per hour. This accommodates the
suite's disposable account fixtures without weakening production defaults.

Before the E2E backend starts, its startup script verifies the configured
E2E database identity and least-privilege application role, then transactionally
clears only public.auth_rate_limits in that dedicated E2E database.
If identity verification or the reset fails, the E2E backend does not start.

The production registration default remains 10 requests per client IP per hour.

The backend tests verify:

- Requests below configured thresholds.
- HTTP 429 responses and `Retry-After`.
- Registration and login IP policies.
- Failed-login thresholds and expiry recovery.
- Clearing failed-login counters after successful authentication.
- IP/email pair scoping instead of global account lockout.
- Untrusted forwarded-header rejection.
- Explicit trusted proxy CIDR behavior.
- Shared PostgreSQL state across independent limiter instances.
- Opaque HMAC storage keys.
- Fail-closed behavior when PostgreSQL rate-limit storage is unavailable.
- Safe logging during rate-limit storage failures.
- Argon2 queue concurrency, FIFO order, overflow and recovery.
- HTTP 503 when the Argon2 queue is full.

The automated backend suite uses deterministic low thresholds loaded by a test-only preloader. Those values do not change the normal environment defaults.

## 10. Production readiness checklist

Before production exposure:

- [ ] Apply the rate-limit storage migration to the intended production database using the migration role.
- [ ] Verify application-role CRUD permissions without granting schema-creation permissions.
- [ ] Configure and verify the actual reverse-proxy CIDRs.
- [ ] Confirm every application instance uses the same database and session secret.
- [ ] Benchmark Argon2 memory and CPU consumption under realistic concurrent load.
- [ ] Confirm per-process Argon2 limits are appropriate for the instance count and host capacity.
- [ ] Establish operational monitoring and alerting for rate-limit storage failures, 429 responses and repeated 503 responses.
- [ ] Verify rate-limit behavior across separate deployed application processes.
- [ ] Review legitimate shared-network traffic and adjust the initial policy values if evidence supports doing so.
- [ ] Retain the SEC-RATE-01 release gate until the deployment checks are complete.

Passing local automated tests establishes implementation evidence. It does not, by itself, establish production readiness.