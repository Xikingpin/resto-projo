# Current User Profile API

## Overview

Retrieves the public profile of the currently authenticated Resto Pro user.

The endpoint identifies the user through the authenticated server-side session. It does not accept a user ID from the client to select a profile.

The authentication middleware validates the session and retrieves the corresponding user record from PostgreSQL before the route executes.

## Endpoint

| Property | Value |
|---|---|
| Method | GET |
| Path | /api/v1/users/me |
| Authentication | Required |
| Success status | 200 OK |

## Request

No request body is required.

The request must include the valid session cookie established by the login endpoint.

Example:

    GET /api/v1/users/me HTTP/1.1
    Host: localhost:5000
    Cookie: resto.sid=<session-cookie>

The session cookie name depends on the application environment.

The endpoint does not use a client-supplied user ID, whether in the request body, query string, or URL path. The authenticated session is the sole source of user identity.

## Successful response

HTTP 200 OK:

    {
      "data": {
        "user": {
          "id": "generated-user-uuid",
          "name": "Henry Saya",
          "email": "henry@example.com",
          "created_at": "2026-12-22T12:00:00.000Z",
          "updated_at": "2026-12-22T12:00:00.000Z"
        }
      }
    }

The profile contains only these public fields:

| Field | Type | Description |
|---|---|---|
| id | String (UUID) | User's unique identifier |
| name | String | User's display name |
| email | String | Normalized email address |
| created_at | Timestamp | Account creation timestamp |
| updated_at | Timestamp | Last account update timestamp |

The response never includes:

- Plaintext passwords.
- Password hashes.
- Session identifiers or session data.
- Internal authentication or database information.

The response uses an explicit field allowlist rather than serializing the complete authenticated user object.

## Authentication behavior

A valid authenticated session is required.

The server obtains the user ID from the session, then retrieves the corresponding user record from the database.

If the session is missing, invalid, expired, or refers to a user record that no longer exists, the request is rejected. A stale session referring to a missing user is destroyed.

## Error responses

All errors use this structure:

    {
      "error": {
        "code": "ERROR_CODE",
        "message": "Human-readable description."
      }
    }

### Supported errors

| HTTP status | Error code | Meaning |
|---:|---|---|
| 401 | UNAUTHENTICATED | A valid authenticated session is required |
| 500 | INTERNAL_SERVER_ERROR | Unexpected server or database failure |

### Unauthenticated request

HTTP 401:

    {
      "error": {
        "code": "UNAUTHENTICATED",
        "message": "Authentication is required."
      }
    }

The same response is used when the session refers to a user record that no longer exists.

### Unexpected server failure

HTTP 500:

    {
      "error": {
        "code": "INTERNAL_SERVER_ERROR",
        "message": "An unexpected server error occurred."
      }
    }

Database exception details, credentials and stack traces are not returned to API clients.

## Security considerations

- User identity is derived exclusively from the authenticated server-side session.
- Clients cannot use this endpoint to retrieve another user's profile.
- The session middleware validates the session and loads the associated user record.
- Only explicitly approved public profile fields are serialized.
- Password hashes and other internal authentication data are excluded.
- Unexpected database failures are handled through the centralized error handler.

This endpoint is a read-only GET operation and does not require a CSRF token.

## Scope

This endpoint implements retrieval of the currently authenticated user's profile only.

The following features are separate and are not implemented by this endpoint:

- Public user directory.
- Administrative user management.
- User profile editing.
- Password changes or resets.
- Role and permission management.
- Restaurant membership management.

See [User Registration API](./auth-registration.md) for account creation.

See [Backend Architecture](../architecture/0001-backend-architecture.md) for the broader API and authentication architecture.