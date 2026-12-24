# Frontend Testing

## Purpose

Resto Pro uses Vitest, Vue Test Utils, and happy-dom to test frontend application behaviour independently of the development server and backend services.

The test suite supports:

- Vue component tests.
- Isolated application logic and state tests.
- Frontend API client tests.
- Router and navigation tests.
- Code coverage reporting.

Frontend tests are not end-to-end browser tests. They do not require a running Vite server, backend server, database, production credentials, or external services.

## Testing tools

| Tool | Purpose |
|---|---|
| Vitest | Test runner, assertions, mocks, and coverage integration. |
| Vue Test Utils | Mounting and interacting with Vue components. |
| happy-dom | Browser-like DOM environment for component tests. |
| @vitest/coverage-v8 | V8-based code coverage collection and reporting. |

The test configuration is maintained in `vitest.config.mjs`. It merges the shared Vite configuration so the Vue plugin and relevant Vite settings remain available without placing test-only configuration in `vite.config.mjs`.

## Commands

Run these commands from the repository root. The complete frontend development and validation workflow is grouped into one command block.

```bash
# Install the exact dependencies recorded in package-lock.json
npm ci

# Run the complete frontend test suite
npm test

# Run one test file when debugging
# npm test -- tests/auth.test.js

# Run Vitest in watch mode during development
# npm exec -- vitest

# Generate frontend coverage reports
npm run test:coverage

# Run static analysis
npm run lint

# Verify the production build
npm run build
```

The test commands work independently of the development server.

Vitest returns a non-zero process exit code when tests fail, allowing failures to be detected by scripts and continuous integration workflows.

## Test discovery and naming conventions

Frontend tests are stored in the repository-root `tests/` directory.

Use `.test.js` for frontend test files.

```text
tests/
  api.test.js
  auth.test.js
  router.test.js
  AppLayout.test.js
  Login.test.js
  SignUp.test.js
  RestaurantsView.test.js
  RestaurantDetailsView.test.js
  UserProfile.test.js
```

Test discovery is explicitly restricted to:

`tests/**/*.test.js`

Backend tests live separately under `backend/tests/` and are not included in the root frontend test command.

## Component testing conventions

Use Vue Test Utils `mount()` to mount components and test observable behaviour.

Prefer testing:

- Content visible to the user.
- User interactions and resulting UI updates.
- Loading, success, empty, and error states.
- Navigation and emitted behaviour.
- Permission-dependent rendering and interactions.

Use component stubs when a child component or router integration is not the subject of the test.

Use `flushPromises()` when pending promises need to settle before assertions. Use Vue's `nextTick()` when assertions depend on the next DOM update.

Unmount mounted wrappers during cleanup, particularly when components register listeners, timers, or lifecycle-dependent resources.

## Isolated logic and state testing

Test application logic independently from component rendering whenever possible.

The authentication store demonstrates dependency injection: API operations are supplied as functions, allowing tests to replace network-related dependencies with deterministic mocks.

Example pattern:

```javascript
import { describe, expect, it, vi } from 'vitest';
import { createAuthStore } from '../src/stores/auth.js';

describe('authentication store', () => {
  it('restores an authenticated session', async () => {
    const getCurrentSession = vi.fn().mockResolvedValue({
      data: {
        user: {
          id: 'user-123',
          name: 'Test User',
          email: 'test@example.com',
        },
        csrf_token: 'a'.repeat(64),
      },
    });

    const store = createAuthStore({
      getCurrentSession,
      loginUser: vi.fn(),
      logoutUser: vi.fn(),
    });

    const status = await store.initialize();

    expect(status).toBe('authenticated');
    expect(getCurrentSession).toHaveBeenCalledOnce();
    expect(store.isAuthenticated).toBe(true);
  });
});
```

Prefer testing pure functions, composables, stores, and other application logic directly instead of mounting a component when rendering is unnecessary.

## Mocking API interactions

Tests must not depend on a running backend or external API.

For API client tests, inject a mocked `fetchImpl` into `createApiClient()`. This verifies actual request-building and response-handling logic without sending network requests.

For component tests, mock relevant API or store modules using `vi.mock()`.

Use `vi.fn()` to control return values, record calls, and simulate rejected promises.

When a mock factory needs variables defined outside it, follow Vitest's hoisting rules and use `vi.hoisted()` where appropriate.

Use realistic successful responses and representative failure responses. Avoid live services, production credentials, and developer-specific environment configuration.

## Test isolation and cleanup

Keep tests deterministic and independent.

Recommended practices:

- Give each test its own relevant state and mock setup.
- Use `beforeEach()` and `afterEach()` when shared setup or cleanup is needed.
- Reset or clear mocks when their state could affect another test.
- Unmount Vue Test Utils wrappers after use.
- Await asynchronous operations before assertions.
- Avoid execution-order dependencies and shared mutable state.
- Never use real backend requests to test frontend behaviour.

Prefer small test helpers for repeated setup and realistic response fixtures. Keep helpers close to the tests that use them unless genuinely shared.

## Test design guidance

Each test should describe one meaningful behaviour.

Use clear `describe()` groups and `it()` descriptions explaining the expected outcome.

Test observable behaviour rather than private implementation details.

For API interactions, verify request method, URL, headers, body, and representative response handling where relevant.

For components, verify rendered output, accessibility-relevant attributes, interaction behaviour, and resulting state.

Do not add tests merely to increase the test count or coverage percentage.

## Coverage reporting

Coverage is collected using the V8 provider.

The configured source inclusion is:

`src/**/*.{js,vue}`

This ensures application files appear in the report even when existing tests do not import them.

Generated reports:

| Report | Location | Purpose |
|---|---|---|
| Terminal | Console output | Immediate coverage summary. |
| HTML | `coverage/index.html` | Interactive file-by-file coverage report. |
| LCOV | `coverage/lcov.info` | Machine-readable coverage for tooling and CI. |
| JSON summary | `coverage/coverage-summary.json` | Aggregate and per-file metrics. |

Generated coverage output is stored in `coverage/` and excluded from Git.

No coverage thresholds are currently enforced. Coverage provides a baseline for future improvement rather than an arbitrary pass/fail requirement.

## Initial coverage baseline

The initial measurement covered all 13 frontend source files present when Issue #21 was implemented.

| Metric | Initial coverage |
|---|---:|
| Statements | 87.67% |
| Branches | 86.17% |
| Functions | 84.72% |
| Lines | 89.00% |

These figures are historical baseline measurements, not enforced minimums. They will change as application source and tests evolve.

## Scope boundaries

The root frontend test suite:

- Tests frontend source and behaviour.
- Uses mocked API interactions.
- Does not require backend services or databases.
- Does not execute backend tests.
- Does not replace browser-based end-to-end testing.

Backend tests remain independently managed under `backend/tests/`.