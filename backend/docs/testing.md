# Backend Testing Guide

This guide explains how to configure and run the automated backend tests.

The backend error-handling and structured-logging contract, event catalogue and redaction boundaries are documented in the [Backend Error Handling and Structured Logging Guide](./error-handling-and-logging.md).

## Prerequisites

- Node.js `26.15.1` (the backend package requires Node.js `>=26.15.1 <27`).
- npm.
- PostgreSQL.
- The isolated `resto_projo_test` database, with the current application schema applied.
- A PostgreSQL application role named `resto_projo_app` with the permissions required by the backend and test fixtures.

The backend tests use the real PostgreSQL database for repository, service, and HTTP integration tests. They do not use the development database.

## Test environment configuration

From the repository root, create the backend test environment file:

```powershell
Copy-Item backend/.env.test.example backend/.env.test
```

Edit `backend/.env.test` and configure:

- `NODE_ENV=test`
- `DB_HOST` and `DB_PORT` for the local PostgreSQL test instance.
- `DB_NAME=resto_projo_test`
- `DB_APP_USER=resto_projo_app`
- `DB_APP_PASSWORD` with the password for that PostgreSQL role.
- `SESSION_SECRET` with a generated 128-character hexadecimal secret.

The example file uses `127.0.0.1:5433`. Adjust the connection values only when your local PostgreSQL setup uses a different endpoint.

Keep `.env.test` local. Do not commit passwords, session secrets, or other credentials.

## Test database isolation and safety

The test database must be created and prepared separately from the development database. It must contain the schema required by the current backend migrations:

- `users`
- `user_sessions`
- `restaurants`
- `restaurant_memberships`
- `auth_rate_limits`


Provision the test database separately from development and production. The database owner and migration role is `resto_projo_migrator`; the test application role is `resto_projo_app`. The application role must not receive migration or schema-creation privileges.

For the local PostgreSQL instance configured at `127.0.0.1:5433`, apply migrations to the isolated test database from the backend directory with:

    npm run migrate:test:up

This command uses `migrations.test.config.mjs`, which hard-codes `resto_projo_test` as its target and validates the local host, port and migration role. It reads migration credentials from `.env.migrate`; it does not use the `DB_NAME` value in that file as the test target.

The guarded command is specific to the local test instance at port 5433. The CI workflow provisions its own isolated database and migration environment. Do not change the development migration target or assume that `migrate:up` prepares the local test database.

**Important:** The ordinary `migrations.config.mjs` loads `.env.migrate` and uses its configured `DB_NAME`. Inspect that target before running the ordinary `migrate:up` command.

Database-backed test suites register shared lifecycle hooks from `tests/helpers/database.js`. Before destructive cleanup, the helper verifies:

- `NODE_ENV` is `test`.
- The configured database name is `resto_projo_test`.
- The actual PostgreSQL connection is using `resto_projo_test`.
- The connected database role is `resto_projo_app`.

It also verifies that the required tables exist before the suite runs.

Fixtures are cleared before each database-backed test and again during suite cleanup. Deletion follows foreign-key dependency order. The database pool is closed after the suite.

These tests share one database, so test concurrency is deliberately limited with `--test-concurrency=1`. Do not increase this setting unless the test database and fixture lifecycle are redesigned to isolate parallel test execution.

Never configure the test environment to use a development or production database. Test cleanup deletes database records.

## Running backend tests

Run commands from the `backend` directory:

```bash
npm test
```

The test command uses Node.js's built-in test runner, loads `.env.test`, and then imports `tests/helpers/rate-limit-test-env.js` before test modules are loaded. That test-only preloader applies deterministic low rate-limit thresholds and Argon2 queue settings for the integration suite. It refuses to load unless `NODE_ENV=test`. Normal environment defaults are not changed.

The test files cover:

| Test file | Main responsibility |
| --- | --- |
| `auth.schemas.test.js` | Authentication request validation |
| `argon2-work-queue.test.js` | Bounded Argon2 queue behavior, FIFO ordering and overload |
| `auth-rate-limiter.test.js` | HTTP rate limits, PostgreSQL shared state, proxy trust, expiry, recovery and safe failure behavior |
| `app-security.test.js` | HTTP security headers, request IDs, readiness failures and application-level error responses |
| `request-id.middleware.test.js` | Server-generated request IDs, caller-header rejection, unique IDs and trusted-origin rejection correlation |
| `error.middleware.test.js` | Central error mapping, safe 5xx logging and expected 4xx log suppression |
| `logger.test.js` | Structured JSON output, severity filtering and sensitive-field redaction |
| `logging.config.test.js` | Environment-specific log-level defaults and validation |
| `restaurant-memberships.schema.test.js` | Membership database constraints and relationships |
| `restaurants.repository.test.js` | Restaurant and membership persistence |
| `restaurants.routes.test.js` | HTTP restaurant API integration |
| `restaurants.schemas.test.js` | Restaurant request validation |
| `restaurants.service.test.js` | Restaurant business rules |
| `users.repository.test.js` | User persistence, registration, authentication, sessions, and profile behavior |

Schema validation tests do not require database fixtures. Repository, service, and route tests use the isolated PostgreSQL test database.

The error-handling and logging tests also verify that raw internal exception messages, database diagnostics and sensitive request values are not exposed through the public API or the tested logging paths.

## Coverage

Run the backend coverage command from the `backend` directory:

```bash
npm run test:coverage
```

Coverage uses Node.js's built-in test coverage instrumentation and LCOV reporter. It runs the same test suite against `.env.test`.

The generated report is:

```text
backend/coverage/lcov.info
```

The `backend/coverage/` directory is ignored by Git. Coverage output is local test output and should not be committed.

The report includes backend source files under `src/`. No arbitrary coverage threshold is enforced by this task; coverage is used to identify untested code and guide future test improvements.

## Testing conventions

- Use Node.js's built-in `node:test` runner and `node:assert/strict`.
- Keep tests independent and focused on observable behavior.
- Use the real isolated PostgreSQL test database for database integration tests.
- Use native HTTP requests against ephemeral test servers for route integration tests.
- Keep fake dependencies limited to tests that specifically need to simulate a failure or boundary condition.
- Never expose passwords, session secrets, password hashes, or internal error details in test output.
- Preserve the database identity checks before any destructive fixture cleanup.
- Run focused tests while developing, then run `npm test` before submitting backend changes.
