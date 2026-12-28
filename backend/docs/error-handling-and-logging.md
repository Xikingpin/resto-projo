# Backend Error Handling and Structured Logging

This document describes the backend API error contract, request correlation, structured logging, redaction safeguards and current operational boundaries.

## 1. Scope

The backend uses centralized error-handling middleware and a shared Pino logger.

The implementation is intended to:

- Return consistent, non-sensitive API error responses.
- Preserve appropriate HTTP status codes.
- Produce structured operational logs.
- Associate server-side HTTP failures with server-generated request IDs.
- Avoid exposing credentials, database diagnostics and internal implementation details.
- Keep logging configuration explicit across development, test and production environments.

This document describes application-level controls. It does not establish that production log collection, retention, access control, alerting or external monitoring has been deployed.

## 2. Logging configuration

The application uses Pino through the shared logger exported by `src/logging/logger.js`.

The logger writes structured JSON records to standard output by default. Records include service metadata identifying `resto-projo` and Pino's timestamp.

`LOG_LEVEL` controls the minimum emitted severity. Accepted values are:

- `fatal`
- `error`
- `warn`
- `info`
- `debug`
- `trace`
- `silent`

Defaults are environment-dependent:

| Environment | Default |
|---|---|
| Development | `debug` |
| Test | `silent` |
| Production | `info` |

An explicitly supplied `LOG_LEVEL` must use an accepted value. Invalid values cause environment configuration to fail rather than silently selecting an arbitrary level.

Use the shared logger rather than creating unrelated application logger instances.

## 3. Request correlation

The request-ID middleware runs early in the Express application pipeline.

For each request, the backend:

1. Generates a server-controlled UUID.
2. Stores it on `req.id`.
3. Returns it in the `X-Request-Id` response header.

An incoming caller-supplied `X-Request-Id` is not trusted as the server's request identifier.

The central HTTP error logger includes the request ID when available. This makes a server-side failure easier to correlate with the response received by the client.

Request IDs are identifiers, not authentication credentials. They must not be used as authorization evidence.

## 4. API error contract

API errors use this JSON envelope:

The `error` object contains a `code` and a public `message`. For example:

    {
      "error": {
        "code": "VALIDATION_ERROR",
        "message": "The submitted information is invalid."
      }
    }

The HTTP response status communicates the outcome. The response body does not contain stack traces, SQL statements, database credentials, connection strings or raw internal exception messages.

### 4.1 Typed application errors

`ApiError` represents an intentional HTTP error. It validates the status, public error code and public message.

The central error middleware uses those public fields to construct the response. An optional internal `cause` may be retained for server-side classification, but it is not copied into the client response.

### 4.2 Other error mappings

The centralized middleware also handles:

| Condition | HTTP status | Error code |
|---|---:|---|
| Unmatched route | 404 | `NOT_FOUND` |
| Invalid JSON request body | 400 | `VALIDATION_ERROR` |
| Request body exceeds the configured limit | 413 | `PAYLOAD_TOO_LARGE` |
| Unexpected unclassified server failure | 500 | `INTERNAL_SERVER_ERROR` |

Typed authentication, registration and restaurant errors retain their existing public status codes and messages.

Unexpected errors receive a generic 500 response. Internal diagnostic messages, database details and stack traces are not returned to the client.

If response headers have already been sent, the error middleware delegates the error to Express rather than trying to send a second response.

### 4.3 Health endpoints

`GET /health/live` indicates that the HTTP application is running. It does not establish database availability.

`GET /health` performs a database readiness check.

A successful readiness check returns HTTP 200. A database failure is forwarded as a typed `DATABASE_UNAVAILABLE` error and returns HTTP 503 with a generic public message.

The underlying database exception is retained only as an internal cause. The central error logger may record a five-character validated error code when one is available; it does not record the raw database exception.

## 5. Structured event catalogue

Application components emit structured events with stable event names.

| Event | Component | Purpose |
|---|---|---|
| `http.request.failed` | Central error middleware | Records HTTP server failures with safe request metadata. |
| `auth.rate_limit.storage_failed` | Authentication rate limiter | Records a rate-limit storage failure without database or request details. |
| `auth.rate_limit.request_failed` | Authentication rate limiter | Records an unexpected rate-limit middleware failure and its internal limiter purpose. |
| `database.pool.idle_client_error` | PostgreSQL pool | Records an idle pooled-client error without serializing the error object. |
| `http.server.listening` | Server | Records successful HTTP server startup and the listening port. |
| `server.shutdown.started` | Server | Records the shutdown signal. |
| `http.server.shutdown_failed` | Server | Records an HTTP server shutdown failure. |
| `database.pool.closed` | Server | Records successful database pool closure. |
| `database.pool.shutdown_failed` | Server | Records a database pool shutdown failure. |

The central HTTP error middleware logs 5xx failures. Expected 4xx errors are not emitted as central server-error log records.

The HTTP failure record uses bounded metadata such as:

- Request ID, when available.
- HTTP method.
- Express route template, rather than the full request URL.
- HTTP status.
- Public API error code.
- A five-character uppercase alphanumeric database error code when available.

It deliberately excludes raw exception objects, exception messages, stacks, request bodies, headers, cookies, session objects, query strings and full request URLs.

The current event catalogue is not a complete security audit trail. Authentication successes and failures, every authorization denial and every administrative operation are not all emitted as dedicated audit events by this logging implementation.

## 6. Sensitive-data redaction

Pino redaction is a secondary safeguard. It is not permission to pass sensitive objects to the logger.

Configured redaction paths cover:

- Passwords and password hashes.
- Authentication headers and cookies.
- Session identifiers and session cookies.
- CSRF credentials.
- Access tokens, refresh tokens, API keys and secret values.
- Database passwords, connection strings and database URLs.
- Explicit `error.message` and `err.message` fields.

Password redaction includes root-level fields and configured nested paths.

Application code must still avoid logging raw request or response objects, session data, credentials, database configuration, raw exceptions and arbitrary user-provided metadata.

Configured header, cookie and session paths also cover common one-level `req` and `request` wrappers. Deeper or custom object shapes are not inferred automatically.
The redaction configuration is path-based. It is not a general-purpose detector for every possible personal-data value or arbitrary sensitive string.

## 7. Testing and verification

The logging and error-handling behavior is covered by focused backend tests:

| Test file | Coverage |
|---|---|
| `tests/logger.test.js` | Structured JSON, service metadata, severity filtering, sensitive-field redaction and non-mutation of original metadata. |
| `tests/logging.config.test.js` | Accepted log levels, invalid configuration and environment defaults. |
| `tests/error.middleware.test.js` | API error mapping, generic internal failures, safe 5xx logging and suppression of expected 4xx logs. |
| `tests/app-security.test.js` | Request IDs, application-level error responses and database readiness failure behavior. |
| `tests/request-id.middleware.test.js` | UUIDv4 assignment, caller-header rejection, distinct IDs and request-ID presence on trusted-origin rejection. |
| `tests/auth-rate-limiter.test.js` | Rate-limit failure behavior and verification that request identifiers, email addresses and exception messages are not written to logs. |

Run the complete backend test suite from the `backend` directory with `npm test`.

Tests use the isolated test environment. Do not run destructive database-backed tests against development or production databases.

## 8. Operational boundaries

The application-level implementation does not by itself establish production observability or production readiness.

The following require separate deployment or operational verification:

- Collection and persistence of standard-output logs.
- Retention and deletion policies.
- Access controls for log records.
- Log transport, rotation and storage capacity.
- Monitoring, alerting and incident response procedures.
- Production log-level selection and verification.
- Deployment-level verification of request correlation across reverse proxies and multiple application instances.
- Review and remediation of the separate legacy frontend logging finding.

No paid log-ingestion service or external monitoring subscription is required by this implementation.

Related security requirements and residual findings are maintained in the repository's security baseline and security findings documents.
