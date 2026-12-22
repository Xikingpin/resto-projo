# Authentication Sessions

## Endpoints

All endpoints use the `/api/v1/auth` prefix.

### POST /login

Authenticates an existing account.

Request:

```json
{
  "email": "user@example.com",
  "password": "the-account-password"
}
```

### GET /session

Returns the currently authenticated user and the session's CSRF token.

Requires a valid session cookie.

An absent, invalid, deleted or expired session returns `401 UNAUTHENTICATED`.

### POST /logout

Destroys the server-side session and expires the browser cookie.

Requires:
- A valid session cookie.
- An `x-csrf-token` header containing the token returned by login or session retrieval.

A missing or invalid CSRF token returns `403 CSRF_TOKEN_INVALID`.

Success: `200 OK`

```json
{
  "data": {
    "status": "logged_out"
  }
}
```

## Session security

- Session records are stored in PostgreSQL, not process memory.
- Session identifiers are regenerated after successful authentication.
- The browser cookie is HttpOnly and SameSite=Lax.
- Production uses Secure cookies and the `__Host-resto.sid` cookie name.
- Idle expiration is 30 minutes.
- Absolute expiration is 8 hours from authentication.
- Rolling idle expiration is capped at the absolute expiration.
- Logout destroys the server-side session.
- CSRF protection uses a random synchronizer token held in the server-side session.
- Password hashes and session identifiers are never included in API JSON responses.

## Environment configuration

`SESSION_SECRET` must contain 64 random bytes represented as 128 hexadecimal
characters. Development and test environments use independent secrets.

- `SESSION_IDLE_TIMEOUT_MS`: default 1800000 (30 minutes).
- `SESSION_ABSOLUTE_TIMEOUT_MS`: default 28800000 (8 hours).

The actual `.env` files must not be committed to version control.
