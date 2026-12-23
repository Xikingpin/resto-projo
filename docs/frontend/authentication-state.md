# Frontend Authentication State

## Purpose

The frontend uses a shared authentication store to coordinate login,
session restoration, protected navigation, and logout.

The implementation is centralized across:

- `src/stores/auth.js`: application-wide authentication state and lifecycle.
- `src/services/api.js`: HTTP communication with the authentication API.
- `src/router/index.js`: protected-route and guest-route navigation guards.
- `src/components/Login.vue`: login form, session verification feedback,
  and safe post-login redirection.
- `src/layouts/AppLayout.vue`: authenticated application header and logout.

## Authentication state

The authentication store is a module-level singleton built with Vue's
`reactive()` API.

Its state contains:

| Property | Purpose |
|---|---|
| `status` | Current authentication lifecycle status. |
| `user` | Safe authenticated user information, or `null`. |
| `csrfToken` | CSRF token held in application memory, or `null`. |
| `error` | Safe authentication or session error message. |
| `isLoggingOut` | Indicates that a logout request is in progress. |

The authentication status has five possible values:

| Status | Meaning |
|---|---|
| `unknown` | The application has not verified the current session. |
| `loading` | Session restoration is in progress. |
| `authenticated` | A valid session and user have been established. |
| `unauthenticated` | The backend has confirmed that no valid session exists. |
| `error` | The session could not be verified because of a network, server, or response error. |

An `error` status is distinct from `unauthenticated`. A temporary network
failure is not proof that the server-side session has expired.

The store exposes `isAuthenticated` as a derived value. It is true only
when the status is `authenticated` and a user is available.

## Session restoration

On initial navigation, the router checks the authentication state.

When the state is `unknown` or `loading`, the router waits for
`authStore.initialize()` before completing navigation.

Session restoration calls:

`GET /api/v1/auth/session`

A successful response contains:

- `data.user`: safe user information.
- `data.csrf_token`: the CSRF token for authenticated state-changing requests.

The store validates the response and keeps the safe user and CSRF token
in memory.

Concurrent initialization calls share one in-flight request, avoiding
unnecessary duplicate session checks.

Response handling:

- A successful response establishes the authenticated state.
- HTTP 401 or `UNAUTHENTICATED` clears local authentication state.
- Network, server, and other verification failures set the state to `error`.
- A failed verification can be retried through the login page.

## Protected routes

The application layout route (`/`) has the `requiresAuth` metadata.
Its child routes, including dashboard and profile, inherit this protection.

The following routes are marked `guestOnly`:

- `/login`
- `/signup`

Navigation behaviour:

1. An unauthenticated user attempting to open a protected route is
   redirected to login.
2. The requested destination is preserved in the `redirect` query parameter.
3. If session verification fails, the router also supplies
   `sessionError=1`.
4. An authenticated user attempting to open a guest-only route is
   redirected to the dashboard.
5. Guest pages remain accessible when session verification is unavailable.

6. The legacy `/users` path redirects to `/profile` and preserves query
   parameters and the URL hash. The destination remains protected by
   the authenticated application layout.

The route guard waits for initial session verification before allowing
a protected route to load.

### Redirect validation

After successful login, the login page resolves the requested redirect
using Vue Router.

The redirect is rejected when it:

- Is missing or is not a string.
- Does not begin with `/`.
- Begins with `//`.
- Contains a backslash.
- Does not resolve to a known route.
- Resolves to a guest-only route.

Invalid destinations fall back to `/dashboard`.

This prevents external, malformed, and inappropriate guest-page redirects.

## Login lifecycle

Login uses:

`POST /api/v1/auth/login`

The login page submits the email and password through the shared API
client.

The authentication store validates the returned user and CSRF token.
It then updates the shared authentication state.

After successful authentication:

- The password is cleared from the component.
- The safe user is available to the application layout.
- The CSRF token remains in memory.
- The browser manages the HttpOnly session cookie.
- The application navigates to the validated redirect destination,
  falling back to the dashboard.

Login failures are presented using safe user-facing error messages.

The login page also displays session verification errors and allows
the user to retry session initialization.

## Logout lifecycle

Logout is initiated from the authenticated application header.

The application calls:

`POST /api/v1/auth/logout`

The API request sends the in-memory CSRF token using:

`X-CSRF-Token`

The authentication store clears local state after the backend confirms
logout.

An HTTP 401 or `UNAUTHENTICATED` response also clears local state because
the server has already rejected the session.

If logout fails because of a network, server, or CSRF error:

- The existing authentication state is retained.
- The current page is not redirected.
- A safe error message is displayed.
- The logout button becomes available again after the request finishes.

After successful logout, the application navigates to:

`/login?loggedOut=1`

The login page displays a sign-out confirmation.

## Session and browser security

The backend owns authentication and session validity.

Sessions are stored server-side in PostgreSQL. The browser receives an
HttpOnly session cookie and sends it with API requests.

Cookie configuration includes:

- HttpOnly.
- SameSite=Lax.
- Secure in production.
- Server-side idle and absolute expiration.
- Session ID regeneration during authentication.
- Session invalidation during logout.

The shared API client uses:

`credentials: 'include'`

The frontend does not persist passwords, session identifiers, or CSRF
tokens in `localStorage` or `sessionStorage`.

The profile page uses the authenticated current-user endpoint. If that
endpoint returns HTTP 401 or `UNAUTHENTICATED`, the authentication store
clears the local user and CSRF state without sending a separate logout
request.

The CSRF token is held in application memory and supplied in the
required request header for authenticated state-changing operations.

When the backend expires or invalidates a session, session restoration
returns an unauthenticated response and the frontend clears its
authenticated state.

## Authorization boundary

Frontend route guards provide navigation control and user experience.
They are not an authorization security boundary.

The Express backend remains responsible for:

- Verifying authenticated sessions.
- Enforcing authorization on protected endpoints.
- Validating request data.
- Enforcing CSRF protection.
- Enforcing restaurant ownership and membership permissions.

Hiding a page or blocking a frontend route must never be treated as
proof that an API operation is authorized.

## Validation

The authentication implementation is covered by frontend tests for:

- Authentication state and session restoration.
- Concurrent initialization and retry behaviour.
- Login and logout state transitions.
- Protected and guest-only routes.
- Redirect preservation and fail-closed navigation.
- Application header and logout interaction.

The backend authentication tests cover registration, login, persistent
sessions, session expiration, and logout invalidation.

Browser verification should additionally cover registration, login,
refresh-based session restoration, logout, and direct navigation to
protected routes after logout.