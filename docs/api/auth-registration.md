# User Registration API

## Overview

Creates a new Resto Pro user account.

Registration creates a user record only. It does not authenticate the user, create a session, or issue an access token.

## Endpoint

| Property | Value |
|---|---|
| Method | POST |
| Path | /api/v1/auth/register |
| Content-Type | application/json |
| Success status | 201 Created |

## Request

Example:

```json
{
  "name": "Henry Saya",
  "email": "henry@example.com",
  "password": "a-long-passphrase-with-enough-length"
}
```

### Fields

| Field | Type | Required | Rules |
|---|---|---|---|
| name | String | Yes | Trimmed; 1–120 characters |
| email | String | Yes | Valid email address |
| password | String | Yes | 15–128 Unicode code points; maximum 512 UTF-8 bytes |

Additional rules:

- Email addresses are normalized to lowercase.
- Leading and trailing ASCII spaces are removed from email addresses.
- Passwords are not trimmed or otherwise normalized.
- Passwords may contain spaces and Unicode characters.
- Unknown fields are rejected.
- The request body must not exceed 16 KiB.

The frontend may collect password confirmation, but must not send it to this endpoint.

## Successful response

HTTP 201 Created:

```json
{
  "data": {
    "id": "generated-user-uuid",
    "name": "Henry Saya",
    "email": "henry@example.com",
    "created_at": "2026-12-22T12:00:00.000Z"
  }
}
```

The response contains the generated user ID, name, normalized email and creation timestamp.

It never includes the submitted password or stored password hash.

No session cookie or authentication token is issued.

## Error responses

All errors use this structure:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable description."
  }
}
```

### Supported errors

| HTTP status | Error code | Meaning |
|---:|---|---|
| 400 | VALIDATION_ERROR | Invalid fields or malformed JSON |
| 409 | EMAIL_ALREADY_EXISTS | An account already exists with this email |
| 429 | RATE_LIMIT_EXCEEDED | Registration requests from the client IP exceeded the configured limit |
| 503 | AUTHENTICATION_TEMPORARILY_UNAVAILABLE | Rate-limit storage or password-hashing capacity is unavailable |
| 413 | PAYLOAD_TOO_LARGE | Request exceeds the 16 KiB limit |
| 500 | INTERNAL_SERVER_ERROR | Unexpected server failure |

### Validation error

HTTP 400:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The registration details are invalid."
  }
}
```

### Duplicate email

HTTP 409:

```json
{
  "error": {
    "code": "EMAIL_ALREADY_EXISTS",
    "message": "An account with this email address already exists."
  }
}
```

### Oversized request

HTTP 413:

```json
{
  "error": {
    "code": "PAYLOAD_TOO_LARGE",
    "message": "The request body exceeds the allowed size."
  }
}
```

### Unexpected server failure

HTTP 500:

```json
{
  "error": {
    "code": "INTERNAL_SERVER_ERROR",
    "message": "An unexpected server error occurred."
  }
}
```

Internal exception details, database credentials and stack traces are not returned to API clients.

## Rate limiting and temporary unavailability

Registration requests are limited by client IP. The initial default permits 10 requests per IP in a 3,600-second window.

When the limit is exceeded, the API returns HTTP 429 with `Retry-After` expressed in seconds and `Cache-Control: no-store`.

The response body is:

    {
      "error": {
        "code": "RATE_LIMIT_EXCEEDED",
        "message": "Too many requests. Please try again later."
      }
    }

When shared rate-limit storage is unavailable or the bounded Argon2 queue is full, the API fails closed with HTTP 503:

    {
      "error": {
        "code": "AUTHENTICATION_TEMPORARILY_UNAVAILABLE",
        "message": "Authentication is temporarily unavailable. Please try again later."
      }
    }

The 503 response includes `Cache-Control: no-store`. It does not currently include `Retry-After`.

The default policies and deployment requirements are described in [Authentication Rate Limiting and Abuse Protection](../security/auth-rate-limiting.md).

## Password security

Passwords are hashed using Argon2id before persistence.

| Parameter | Value |
|---|---:|
| Memory cost | 19,456 KiB |
| Time cost | 2 iterations |
| Parallelism | 1 |

Plaintext passwords are not stored in the database. Passwords and password hashes must never be exposed through API responses or application logs.

## Duplicate account protection

The database unique constraint on normalized email addresses is the authoritative duplicate protection mechanism.

The API translates a duplicate-email constraint violation into HTTP 409 Conflict. This also protects against concurrent registration requests attempting to create accounts with the same email address.

## Scope

This endpoint implements account creation only.

The following features are separate and are not implemented by this endpoint:

- User login.
- Session creation and validation.
- Logout.
- Password reset.
- Email verification.
- Social login.
- Role and permission assignment.

See [Backend Architecture](../architecture/0001-backend-architecture.md) for the broader API and authentication architecture.
