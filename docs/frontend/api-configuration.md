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

## Restaurant listing and creation

The authenticated application provides a restaurant workspace at:

`/restaurants`

The page is registered beneath the authenticated application layout. The
global router guard restores the server-side session before allowing access.
Unauthenticated users are redirected to login, with the requested destination
preserved.

The primary navigation includes a Restaurants link.

### Shared API client

Restaurant HTTP requests use the shared API client in:

`src/services/api.js`

The page uses these methods:

- `getRestaurants()` sends `GET /api/v1/restaurants`.
- `createRestaurant({ name, csrfToken })` sends `POST /api/v1/restaurants`.

Requests use the browser Fetch API and include browser credentials so the
server-side session cookie is sent. Restaurant requests do not use JSON Server.

### Listing accessible restaurants

The list endpoint returns only restaurants accessible to the authenticated
user through an active membership in an active restaurant.

The frontend expects the response array at:

`data.restaurants`

Before rendering, each record is normalized using an explicit field allowlist:

- `id`
- `name`
- `status`
- `membership_role`

The page displays the restaurant name, lifecycle status, and the current
user's membership role. Other API response fields and unexpected internal
properties are not rendered.

An authenticated user with no accessible restaurants receives an empty array.
The page displays an empty state with guidance to create a restaurant.

### Creating a restaurant

The creation form accepts one field:

`name`

The frontend trims the entered value and rejects an empty name before
submitting. The backend remains authoritative for request validation.

The request body contains exactly:

    {
      "name": "Acacia Restaurant"
    }

The client must not supply restaurant IDs, creator or owner user IDs,
membership roles, restaurant status, or membership status. The authenticated
session determines the creator and initial Owner membership.

Restaurant creation is a state-changing operation and requires a CSRF token.
The page obtains the current token from:

`authStore.state.csrfToken`

The shared API client validates the token and sends it in the
`X-CSRF-Token` request header. The token remains in the in-memory
authentication state rather than browser storage.

After a successful creation response, the page displays a success message
and refreshes the accessible restaurant list. The newly created restaurant
is retained in the visible list if the follow-up refresh fails, and the
user receives a separate refresh warning.

Repeated submissions are prevented while a creation request is in progress.

### Loading, error, and session states

The page provides distinct feedback for:

- Initial restaurant-list loading.
- An empty accessible restaurant list.
- Restaurant-list request failures and retry.
- Invalid or empty restaurant names.
- Successful restaurant creation.
- Restaurant-creation validation or server failures.
- Network connection failures.
- A failed list refresh after successful creation.

Backend or internal exception details are not displayed to users. Network
failures receive a connection-specific message; other failures use safe,
general feedback.

An `UNAUTHENTICATED` response or HTTP 401 invalidates the local authentication
state and redirects the user to login with `/restaurants` as the destination.

### Frontend implementation and tests

The page is implemented in:

`src/views/RestaurantsView.vue`

The page and API behavior are covered by:

- `tests/RestaurantsView.test.js`
- `tests/api.test.js`
- `tests/router.test.js`
- `tests/AppLayout.test.js`

The restaurant interface covers listing and creation only. Restaurant detail,
editing, archival, staff management, inventory, menus, and orders are outside
this interface's scope.

See [Restaurant Management API](../api/restaurants.md) for the backend
request, response, authorization, and error contracts.
