# End-to-End Browser Testing

Resto Pro uses Playwright to exercise the application through a real browser. Browser tests run separately from Vitest frontend tests and Node.js backend tests.

This guide covers local browser testing with Playwright-managed Chromium.

## Prerequisites

- Node.js version pinned in `.node-version` (currently `26.15.1`).
- npm.
- PostgreSQL 18 running locally.
- Access to a PostgreSQL administrator role for initial database setup.
- PostgreSQL client tools (`psql`).
- Root and backend dependencies installed.

The E2E environment uses a dedicated PostgreSQL database and credentials. Never configure it to use a development, backend integration, or production database.

## Architecture and isolation

Playwright starts both application processes automatically:

| Component | Local address | Purpose |
|---|---|---|
| Vue + Vite | `http://127.0.0.1:5174` | Browser application |
| Express | `http://127.0.0.1:5001` | Backend API |
| PostgreSQL | `127.0.0.1:5433` by default | E2E database |

Vite proxies `/api` requests to the E2E Express server.

The dedicated database is `resto_projo_e2e`. It uses separate roles:

- `resto_projo_e2e_migrator` owns the database and applies migrations.
- `resto_projo_e2e_app` is the restricted application role.

The application role can use the public schema and perform required table and sequence operations. It cannot create databases, roles, or schema objects.

The supplied examples and the guarded E2E startup, database helper, and migration configuration pin PostgreSQL to `127.0.0.1:5433`. This is an intentional local safety boundary. Changing the environment files alone is insufficient to use another address or port. Any such change must also update and revalidate all three configuration guards and the provisioning command.

## First-time setup

### 1. Install dependencies

From the repository root:

```bash
npm ci
```

Install backend dependencies:

```bash
cd backend
npm ci
cd ..
```

Install Playwright-managed Chromium:

```bash
npx playwright install chromium
```

Playwright downloads its own compatible browser build. A separate Google Chrome installation is not required.

### 2. Generate E2E credentials

Generate two independent 32-byte passwords and a 64-byte session secret:

```bash
node -e 'const { randomBytes } = require("node:crypto"); console.log("E2E_MIGRATOR_PASSWORD=" + randomBytes(32).toString("hex")); console.log("E2E_APP_PASSWORD=" + randomBytes(32).toString("hex")); console.log("E2E_SESSION_SECRET=" + randomBytes(64).toString("hex"));'
```

Keep these values private. Do not commit them or paste them into issues or pull requests.

### 3. Provision the database and roles

Run the provisioning script once from the repository root:

```bash
psql -X -W -h 127.0.0.1 -p 5433 -U postgres -d postgres -v ON_ERROR_STOP=1 -f backend/scripts/provision-e2e-database.sql
```

The script prompts for the migrator and application passwords without displaying them. Enter the corresponding generated values.

The script refuses to proceed if the E2E database or either E2E role already exists. It does not recreate or overwrite existing resources.

The PostgreSQL administrator password is also entered through the hidden `psql` prompt.

### 4. Create local environment files

Copy the tracked templates:

```bash
cp backend/.env.e2e.example backend/.env.e2e
cp backend/.env.e2e.migrate.example backend/.env.e2e.migrate
```

On Windows PowerShell:

```powershell
Copy-Item backend/.env.e2e.example backend/.env.e2e
Copy-Item backend/.env.e2e.migrate.example backend/.env.e2e.migrate
```

Edit the local files and replace the placeholders.

In `backend/.env.e2e`:

- Set `DB_APP_PASSWORD` to the generated E2E application password.
- Set `SESSION_SECRET` to the generated 128-character hexadecimal session secret.
- Verify `DB_HOST`, `DB_PORT`, `DB_NAME`, and `DB_APP_USER`.

In `backend/.env.e2e.migrate`:

- Set `DB_MIGRATOR_PASSWORD` to the generated E2E migrator password.
- Verify `DB_HOST`, `DB_PORT`, `DB_NAME`, and `DB_MIGRATOR_USER`.

Both files must refer to the same E2E database and PostgreSQL server.

These local files are Git-ignored. Only the `.example` templates are committed.

### 5. Apply database migrations

From the backend directory:

```bash
cd backend
npm run migrate:e2e:up
```

The E2E-specific migration configuration reads and validates `.env.e2e.migrate` directly. It does not use the development `.env.migrate` or backend integration `.env.test` files.

The migrations create the users, sessions, restaurants, and restaurant membership tables.

## Running browser tests

Run the complete browser test suite from the repository root:

```bash
npm run test:e2e
```

Playwright starts Express and Vite, waits for their configured readiness URLs, runs Chromium tests, and shuts down the application processes.

The configured ports are `5001` for Express and `5174` for Vite. Keep these ports available before starting a test run.

Run one file:

```bash
npm run test:e2e -- e2e/application-smoke.e2e.js
```

Run the disposable-user lifecycle test:

```bash
npm run test:e2e -- e2e/test-data.e2e.js
```

Run tests matching a title:

```bash
npm run test:e2e -- --grep "sign-in"
```

List discovered tests without executing them:

```bash
npm run test:e2e -- --list
```

## Test organization and conventions

Browser tests live in the root `e2e/` directory.

- Use the `.e2e.js` suffix for discoverable test files.
- Put reusable fixtures under `e2e/fixtures/`.
- Keep Playwright tests separate from frontend Vitest and backend `node:test` suites.
- Use accessible roles, labels, and names for browser locators.
- Prefer Playwright's automatic waiting and assertions over arbitrary sleeps.
- Keep tests independent and use unique test data.
- Do not depend on production services, production credentials, or real customer records.

`e2e/package.json` establishes a local ES module scope without changing the root frontend module system.

The current disposable-user fixture:

1. Registers a unique user through the real API.
2. Verifies the user was persisted.
3. Logs in and verifies the authenticated session.
4. Confirms the session exists in PostgreSQL.
5. Deletes only records associated with the user created by the fixture.
6. Verifies the user and associated sessions have been removed.

The database helper verifies the database name, application role, PostgreSQL port, and restricted role privileges before cleanup. Do not replace targeted cleanup with an unqualified deletion of application records.

Restaurant tests use `e2e/fixtures/restaurant-fixtures.js`, which extends the authenticated-user fixtures. It creates and signs in a restaurant Owner and provides read-only PostgreSQL helpers for inspecting restaurant and membership records. The inherited account fixture handles cleanup of records associated with its test accounts.

### Authentication journey coverage

Authentication browser tests use `e2e/fixtures/auth-fixtures.js` and its `testAccounts` fixture. The fixture creates accounts through the real registration API and also tracks accounts registered through the browser.

Test accounts use unique addresses in the `e2e-auth-<UUID>@example.test` namespace. The fixture records each address before submitting the registration request. During teardown, it verifies the E2E database identity, resolves user IDs for tracked addresses, and combines them with explicitly tracked IDs.

Cleanup delegates to the guarded E2E database helper. It removes only records associated with those test user IDs, including their sessions and related restaurant records, then verifies that the tracked users and sessions are gone. This recovery also handles a test that fails after registration succeeds but before the response body or user ID is read.

The authentication journeys cover:

| Test file | Coverage |
|---|---|
| `authentication.e2e.js` | Browser registration, persisted profile data, and registration without automatic login |
| `registration-validation.e2e.js` | Invalid browser form data and independent backend validation |
| `duplicate-registration.e2e.js` | Duplicate email rejection and preservation of the original account |
| `login-journey.e2e.js` | Successful login, authenticated dashboard, and server-side session creation |
| `invalid-login.e2e.js` | Incorrect passwords and unknown emails produce the same authentication error |
| `session-restoration.e2e.js` | Authentication and CSRF state are restored after a full browser reload |
| `protected-profile.e2e.js` | Unauthenticated redirects, profile API denial, requested-route return, and own-profile display |
| `logout-journey.e2e.js` | Server-side session destruction, cookie clearing, stale-cookie rejection, and protected-route denial after logout |

### Restaurant management journey coverage

Restaurant browser tests use `e2e/fixtures/restaurant-fixtures.js` and exercise restaurant management through the real frontend and backend.

| Test file | Coverage |
|---|---|
| `restaurant-creation.e2e.js` | Creates a restaurant, verifies its active Owner membership and database persistence, lists it, and opens its details. |
| `restaurant-editing.e2e.js` | Updates a restaurant name, verifies whitespace normalization and persistence, and checks the updated value after a browser reload. |
| `restaurant-archive.e2e.js` | Verifies archive confirmation and cancellation, then confirms archival while retaining restaurant and membership history. |
| `restaurant-authorization.e2e.js` | Checks unauthenticated access and prevents unrelated authenticated users from listing, viewing, editing, or archiving another Owner's restaurant. |
| `restaurant-validation.e2e.js` | Rejects blank restaurant names in browser creation and editing forms and through the backend API. |
| `restaurant-states.e2e.js` | Exercises listing and details loading states, safe error messages, retry behavior, empty results, and successful recovery. |

The restaurant journeys verify both browser-visible behavior and persisted database state. They also check that inaccessible restaurants use consistent not-found responses and that archival retains historical membership records.

Run all restaurant journeys from the repository root:

    npm run test:e2e -- --grep "Restaurant"

Run an individual restaurant journey:

    npm run test:e2e -- e2e/restaurant-creation.e2e.js


The complete suite also retains the application smoke tests and disposable-user lifecycle test. The full suite currently discovers 22 tests across 16 files, as verified by the Issue #26 regression run.

Run an individual authentication journey from the repository root:

```bash
npm run test:e2e -- e2e/logout-journey.e2e.js
```

Run all browser tests together:

```bash
npm run test:e2e
```

## Failure diagnostics and debugging

The Playwright configuration retains useful failure evidence:

| Diagnostic | Location |
|---|---|
| Screenshots | `test-results/` |
| Traces | `test-results/` |
| Error context | `test-results/` |
| HTML report | `playwright-report/` |

Open the HTML report:

```bash
npx playwright show-report
```

Open a specific trace:

```bash
npx playwright show-trace test-results/<test-folder>/trace.zip
```

Replace `<test-folder>` with the actual directory generated for the failed test.

The HTML report provides the test result and attachments. The trace allows inspection of browser actions, navigation, requests, and page state around a failure.

A failed browser assertion causes `npm run test:e2e` to exit with a non-zero status. Do not treat a partially passing suite as successful.

Generated reports and test artifacts are Git-ignored. Keep them locally when investigating a failure; do not commit them unless a separate task explicitly requires an artifact.

## Troubleshooting

**PostgreSQL connection failures**

Check that PostgreSQL is running and listening on the pinned address and port, `127.0.0.1:5433`, and that the E2E database and roles exist. Changing the port requires updating and revalidating all configuration guards and the provisioning command.

**Migration failures**

Confirm that `backend/.env.e2e.migrate` refers only to `resto_projo_e2e` and uses `resto_projo_e2e_migrator`. Inspect migration history before retrying a failed migration.

**Backend startup failures**

Check the E2E environment file, the `resto_projo_e2e_app` credentials, and availability of port `5001`. The guarded startup script rejects an unexpected database or conflicting inherited environment configuration.

**Frontend startup or API failures**

Check that port `5174` is free and that Vite receives the E2E API proxy target `http://127.0.0.1:5001`.

**Browser installation failures**

Run:

```bash
npx playwright install chromium
```

**Test failures**

Inspect the screenshot, error context, HTML report, and trace before changing the application or test. Prefer correcting the actual cause rather than adding arbitrary waits.

## Existing test and CI commands

Browser tests supplement, rather than replace, existing test suites.

From the repository root:

```bash
npm test
npm run lint
npm run build
npm run test:e2e
```

Backend integration tests remain separate and use their own configured test database:

```bash
cd backend
npm test
```

The GitHub Actions workflow currently runs frontend and backend checks. This E2E infrastructure is prepared for a later CI integration; the browser suite is not yet part of that workflow.

Never run E2E migrations or cleanup against development, backend integration, or production databases.
