# Frontend API Configuration

## API communication

All frontend HTTP communication is centralized in:

`src/services/api.js`

The API client uses the browser's native Fetch API.
No additional HTTP client dependency is required.

## Registration endpoint

Registration uses:

`POST /api/v1/auth/register`

The API client sends exactly three fields:

- name
- email
- password

Password confirmation is frontend-only and is never submitted.

## Environment configuration

Copy the root `.env.example` file to `.env`.

`VITE_API_BASE_URL` controls the API base URL.

Default: `/api/v1`

Production deployments must configure the deployed backend API URL.

## Development proxy

Vite proxies requests beginning with `/api` to Express.

`API_PROXY_TARGET` controls the development proxy destination.

Default: `http://127.0.0.1:5000`

The proxy destination is used by Vite and is not included in the
frontend application bundle.

## Running the application

Start the backend from the backend directory using `npm run dev`.

Start the frontend from the repository root using `npm run dev`.

## Current-user profile endpoint

The authenticated profile page retrieves the signed-in user's own
profile through:

`GET /api/v1/users/me`

This endpoint requires an authenticated server-side session. It does
not accept a user ID from the frontend to select another account.

The response exposes the approved profile fields:

- `id`
- `name`
- `email`
- `created_at`
- `updated_at`

The frontend calls `getCurrentUserProfile()` from the shared API client.
It does not call JSON Server or construct a user-directory request.

The profile component explicitly allowlists these fields before
rendering them. Passwords, password hashes, session identifiers and
other internal fields must never be rendered.

An unauthenticated response invalidates the local authentication state
and redirects the user to login. Network and server failures remain
distinct from an expired session and can be retried.

See [Current-user Profile API](../api/auth-profile.md) for the backend
endpoint contract.
## Error handling

The API client exposes `ApiError` with:

- status: HTTP response status, when available.
- code: backend error code or client network error code.
- message: safe message suitable for displaying to the user.

## Security

- Passwords must never be logged.
- Passwords must not be stored in browser storage.
- Password confirmation must never be submitted.
- Backend validation remains authoritative.
- No separate duplicate-email lookup is performed.
- Internal server exceptions must not be exposed.

## Login endpoint

Login uses:

`POST /api/v1/auth/login`

The API client sends exactly two fields:

- email
- password

The backend verifies credentials and creates a server-side session.

A successful response contains:

- `data.user`: safe user information.
- `data.csrf_token`: a CSRF token for subsequent protected state-changing requests.

The browser receives the signed session cookie. The API client uses
`credentials: 'include'` so the browser handles the cookie.

The frontend login page validates the returned response but does not
store the session identifier, password, or CSRF token in browser storage.

Login accepts existing passwords shorter than the registration
minimum. Passwords are not trimmed or normalized before submission.

## Authentication scope

Global authentication state, automatic session restoration, protected
routes, login redirection, and logout are implemented.

See [Frontend Authentication State](authentication-state.md) for the
authentication lifecycle, route protection, session handling, and
browser security behaviour.