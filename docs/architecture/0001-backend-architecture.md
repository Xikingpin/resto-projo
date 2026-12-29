# ADR-0001: Backend Architecture and Technology Selection

- **Status:** Accepted
- **Date:** 2026-12-21
- **Project:** Resto Pro
- **Related Issue:** #5
- **Decision Owners:** Project Maintainer

## 1. Context

Resto Pro is a restaurant management application currently built using Vue 3, JavaScript, Vite and Vue Router.

At the time this decision was prepared, the frontend communicated directly with JSON Server for development data storage. The registration and personal-profile frontend flows have since migrated to the Express API; JSON Server remains only as legacy development infrastructure pending retirement.

The project requires a dedicated backend capable of supporting:

- User registration and authentication.
- Personal user profiles.
- Multiple restaurants per user.
- Multiple users per restaurant.
- Restaurant-specific membership roles and permissions.
- Restaurant management operations.
- Secure data persistence.
- Future restaurant operations and business functionality.

The backend must be independently maintainable, testable and deployable while remaining in the same Git repository as the frontend.

The architecture must prioritize security, maintainability, understandable code organization and reasonable infrastructure costs.

## 2. Architectural Goals

The backend architecture must:

1. Separate frontend presentation from backend business logic.
2. Provide a versioned REST API.
3. Use a relational database to maintain data integrity.
4. Support secure authentication and authorization.
5. Support multiple restaurants and restaurant-specific user memberships.
6. Enforce access restrictions at the backend.
7. Separate configuration from application code.
8. Support automated testing.
9. Support database migrations and controlled schema changes.
10. Remain straightforward to operate and extend.

## 3. Architectural Style

### 3.1 Modular Monolith

Resto Pro will initially use a modular monolithic backend architecture.

The backend will run as one application but will be separated into independently organized business modules.

Initial modules:

- Authentication.
- Users.
- Restaurants.
- Restaurant memberships.

Each module will own its relevant application routes, controllers, business logic, database access and validation schemas where appropriate.

Modules will communicate through defined internal interfaces rather than directly depending on unrelated implementation details.

Microservices are not required for the initial product.

### 3.2 Monorepo Structure

The frontend and backend will remain in the same Git repository.

They will have independent dependency manifests, configuration and testing procedures.

The backend will initially be organized under `backend/`.

The project will not introduce unnecessary monorepo tooling or workspace complexity.

## 4. Technology Decisions

### 4.1 Runtime and Language

**Selection: Node.js 26 LTS with JavaScript ES modules.**

Node.js 26 is the current Active LTS release and provides a longer support horizon for this new backend.

The existing development environment currently uses Node.js 24.20.0. The local runtime will be upgraded to Node.js 26 before backend implementation begins.

Rationale:

- Consistency with the existing frontend language.
- Existing developer familiarity.
- Compatibility with the selected backend ecosystem.
- Reduced initial tooling complexity.

Runtime versions must be maintained on a supported Node.js LTS release.

**Implementation gate:** Backend development must not begin until the local development environment and automated CI environment use the project's approved Node.js 26 LTS standard.

### 4.2 Backend Framework

**Selection: Express 5.x.**

Express will handle HTTP requests, route definitions and middleware execution.

Rationale:

- Straightforward REST API implementation.
- Modular routing and middleware.
- Established Node.js ecosystem.
- Minimal framework overhead.
- Suitable for a modular monolithic architecture.

Alternatives considered:

- Fastify.
- NestJS.

Express was selected because the initial product does not require the additional architectural complexity of a highly opinionated framework.

### 4.3 API Architecture

**Selection: Versioned REST API.**

All business API endpoints will use the prefix:

`/api/v1`

The independent operational health endpoint will use:

`/health`

Initial endpoint conventions:

| Method | Endpoint | Purpose |
|---|---|---|
| POST | /api/v1/auth/register | Register user |
| POST | /api/v1/auth/login | Authenticate user |
| GET | /api/v1/auth/session | Validate session |
| POST | /api/v1/auth/logout | End session |
| GET | /api/v1/users/me | Retrieve own profile |
| GET | /api/v1/restaurants | List accessible restaurants |
| POST | /api/v1/restaurants | Create restaurant |
| GET | /api/v1/restaurants/:id | Retrieve restaurant |
| PATCH | /api/v1/restaurants/:id | Update restaurant |
| DELETE | /api/v1/restaurants/:id | Archive restaurant (logical deletion; retain records) |

Staff and membership endpoints will follow the same conventions.

### 4.4 Database

**Selection: PostgreSQL 18.x.**

PostgreSQL will be the primary persistent database.

Rationale:

- Relational data management.
- Foreign key constraints.
- Unique constraints.
- Database transactions.
- Reliable relationships between users, restaurants and memberships.
- Support for future business data and reporting.

The project will use a currently supported PostgreSQL 18 minor release.

### 4.5 Database Connectivity

**Selection: node-postgres (`pg`).**

The backend will communicate with PostgreSQL through the `pg` library.

Database connection pooling will be used.

Parameterized SQL queries will be used for dynamic query values.

Transactions will be used for operations requiring atomic execution.

An ORM will not be introduced initially.

Alternatives considered:

- Prisma.
- Drizzle ORM.

Direct SQL was selected to maintain visibility and understanding of database operations, query behaviour, relationships and transaction boundaries.

### 4.6 Database Migrations

**Selection: node-pg-migrate.**

Database schema changes will be recorded through version-controlled migrations.

Migrations will support:

- Creating tables.
- Altering schemas.
- Adding constraints.
- Creating indexes.
- Reversing supported changes.

Database schema modifications must not rely on undocumented manual production changes.

### 4.7 Request Validation

**Selection: Zod 4.**

Zod will validate untrusted incoming request data.

Validation will be performed on the backend, independently of frontend form validation.

Schemas will define expected request structures and validation rules.

Validation failures will return consistent API error responses.

### 4.8 Password Storage

**Selection: Argon2id.**

Passwords will never be stored in plaintext.

Argon2id will be used to produce password hashes.

The implementation must use a maintained library and appropriate security parameters.

Password hashing settings must be benchmarked against the intended deployment environment.

Passwords, password hashes and credentials must never be exposed through API responses or application logs.

## 5. Authentication and Session Architecture

**Selection: Server-side sessions using secure browser cookies.**

The backend will maintain authenticated sessions.

The browser will receive an opaque session identifier through an appropriately configured cookie.

Session records will be stored server-side using PostgreSQL-backed storage.

The production implementation must not use an in-memory session store.

Security requirements include:

- HttpOnly cookie configuration.
- Secure cookies in production HTTPS environments.
- Appropriate SameSite configuration.
- Session expiration.
- Session invalidation on logout.
- CSRF protection for state-changing operations.
- Strict origin and CORS configuration.
- Protection against session fixation.
- No session credentials in URLs or logs.

The exact session middleware and PostgreSQL session-store package will be selected during authentication implementation.

## 6. Domain Architecture

The backend distinguishes between global user identity and restaurant-specific membership. A Resto Pro account represents a person; restaurant access and responsibilities are represented by that person's membership in a restaurant.

The detailed restaurant and membership domain decision is defined in [ADR-0002: Restaurant and Membership Domain Model](0002-restaurant-membership-domain.md). The proposed entities, attributes, constraints, indexes, lifecycle states, ownership invariants, and tenant-isolation requirements are documented in the companion [Restaurant and Membership Domain Model](../database/restaurants-and-memberships.md).

### Users

Represent individual Resto Pro accounts and personal profiles.

A user has one global identity. The `users` entity does not store a restaurant ID or restaurant-specific role. Restaurant membership and authorization are represented separately.

### Restaurants

Represent independently managed restaurant entities and tenant boundaries.

A restaurant has its own lifecycle and may have multiple users as members. Current ownership is represented by an active Owner membership, not by a separate owner field on the restaurant.

### Restaurant Memberships

Represent the relationship between a user and a particular restaurant.

Membership records determine the user's restaurant-specific role and access status. The model supports:

- One user belonging to multiple restaurants.
- One restaurant having multiple users.
- Different roles for the same user across different restaurants.
- One current membership per user/restaurant pair.
- Restaurant-specific authorization and membership lifecycle management.

The initial roles are:

- Owner.
- Administrator.
- Staff.

Roles belong to memberships, not to global user attributes. Each active restaurant must have exactly one active Owner membership. Ownership creation and transfer must preserve this invariant transactionally.

The backend must authorize protected restaurant operations using the authenticated user, the requested restaurant, the user's active membership, and the role permitted for the operation. Client-supplied user IDs or role values must not be treated as authorization evidence.

Restaurant administrators must not receive unrestricted access to the global Resto Pro user directory. Restaurant staff access must remain scoped to the relevant restaurant.

## 7. Backend Code Organization

The proposed initial backend structure is:

```text
backend/
├── src/
│   ├── config/
│   │   └── env.js
│   │
│   ├── database/
│   │   └── pool.js
│   │
│   ├── middleware/
│   │   ├── errorHandler.js
│   │   ├── requireAuth.js
│   │   └── validateRequest.js
│   │
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── restaurants/
│   │   └── memberships/
│   │
│   ├── app.js
│   └── server.js
│
├── migrations/
├── tests/
├── package.json
└── .env.example
```

Responsibilities:

**Configuration:** Manages and validates environment-specific settings.

**Database:** Establishes database connectivity and connection pooling.

**Middleware:** Handles reusable request processing and security checks.

**Routes:** Defines the HTTP endpoints exposed by each module.

**Controllers:** Handle HTTP request and response responsibilities.

**Services:** Contain business rules and application operations.

**Repositories:** Encapsulate database queries and persistence operations where appropriate.

**Migrations:** Maintain the version-controlled database schema history.

**Tests:** Verify backend behaviour independently of the frontend.

The architecture should avoid introducing unnecessary abstractions for trivial operations.

## 8. API Response Conventions

Successful responses should follow a consistent structure:

```json
{
  "data": {
    "id": "example-id",
    "name": "Example Restaurant"
  }
}
```

Error responses should follow a separate consistent structure:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The submitted information is invalid"
  }
}
```

HTTP status codes must communicate the outcome of requests appropriately.

Production responses must never expose database credentials, internal stack traces or sensitive implementation details.

### Backend error handling and request correlation

The Express backend uses typed `ApiError` instances and centralized error middleware to preserve HTTP status codes and return the standard error response envelope containing a public `code` and `message`.

Unexpected errors receive a generic public 500 response. Internal exception messages, database diagnostics and stack traces must not be returned to clients.

The request-ID middleware generates a server-controlled UUID and returns it in `X-Request-Id`. Central server-error logs use that identifier when available.

The backend uses a shared Pino logger with validated environment-specific log levels and configured sensitive-field redaction. See the [Backend Error Handling and Structured Logging Guide](../../backend/docs/error-handling-and-logging.md) for event names, redaction boundaries, test coverage and operational limitations.

## 9. Security Principles

The backend must follow these foundational security principles:

- Never trust frontend validation as the sole validation mechanism.
- Never store plaintext passwords.
- Use parameterized database queries.
- Enforce authorization on the backend.
- Verify restaurant membership before allowing restaurant access.
- Use database transactions for operations requiring atomicity.
- Keep secrets outside source control.
- Validate and normalize incoming data.
- Apply authentication rate limiting.
- Protect cookie-authenticated state-changing requests against CSRF.
- Redact sensitive data from logs.
- Apply least-privilege database access.
- Avoid exposing unnecessary personal or business information.

Security implementation must be informed by the application's threat model.

## 10. Environment Configuration

The frontend and backend will maintain separate environment configurations.

Development, testing and production environments must be distinguishable.

Backend-only secrets must never be exposed through frontend environment variables.

Production credentials must be provided through the selected hosting platform's secret-management facility or another approved secure mechanism.

Real environment files must not be committed to Git.

## 11. Testing Strategy

The backend must support:

- Unit testing of business logic.
- Integration testing of database operations.
- API endpoint testing.
- Authentication and authorization testing.
- Cross-restaurant access testing.
- Migration testing.

Testing must use isolated configuration and database resources.

Production credentials and production user data must never be required for ordinary test execution.

## 12. Architectural Alternatives Considered

| Decision | Selected | Alternatives |
|---|---|---|
| Backend framework | Express 5 | Fastify, NestJS |
| Database | PostgreSQL | MySQL, MongoDB |
| Data access | Direct SQL with pg | Prisma, Drizzle |
| Migrations | node-pg-migrate | Other migration tools |
| Validation | Zod 4 | Joi, Ajv |
| Password hashing | Argon2id | bcrypt, PBKDF2 |
| Authentication | Server-side sessions | JWT-based authentication |
| Architecture | Modular monolith | Microservices |
| Repository | Monorepo | Separate repositories |

Selections prioritize simplicity, maintainability, security and the application's relational data requirements.

## 13. Consequences and Trade-offs

### Benefits

- Clear separation between frontend and backend.
- Centralized authorization and business logic.
- Strong relational data integrity.
- Understandable database operations through SQL.
- Version-controlled schema changes.
- Reusable backend modules.
- Straightforward local development.
- A foundation for future restaurant functionality.

### Trade-offs

- More backend responsibilities must be implemented manually than with an ORM or highly opinionated framework.
- SQL queries require careful maintenance and testing.
- Session management requires persistent session storage.
- The modular monolith requires discipline to prevent modules from becoming tightly coupled.
- Hosting and database operations introduce additional deployment responsibilities.

These trade-offs are acceptable for the initial Resto Pro architecture.

## 14. Deferred Decisions

The following decisions will be finalized in subsequent implementation issues:

- Exact session middleware and PostgreSQL session-store package.
- Exact Argon2id library and production cost parameters.
- Detailed API request and response schemas.
- Membership-management permissions are approved in [ADR-0003](0003-membership-management-authorization.md); broader restaurant-operation permissions remain deferred.
- Email delivery and invitation infrastructure.
- Production hosting provider.
- Deployment topology and domain configuration.
- Monitoring provider.

These decisions must remain consistent with the architecture documented here.

## 15. References

- Node.js releases: https://nodejs.org/en/about/previous-releases
- Express 5 documentation: https://expressjs.com/en/5x/api/
- PostgreSQL 18 documentation: https://www.postgresql.org/docs/18/
- PostgreSQL version support: https://www.postgresql.org/support/versioning/
- node-postgres: https://node-postgres.com/
- node-pg-migrate: https://salsita.github.io/node-pg-migrate/
- Zod: https://zod.dev/
- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html

---

## Approval

This document establishes the proposed backend architecture for Resto Pro.

Implementation must follow these decisions unless a subsequent Architecture Decision Record formally documents a justified change.

- [x] Architecture reviewed.
- [x] Technology choices approved.
- [x] Trade-offs understood.
- [ ] ADR accepted and committed.
