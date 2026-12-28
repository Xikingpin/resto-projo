
# Resto Pro

A restaurant management system built with Vue 3 and Vite.

## Project Overview

Resto Pro is a web application designed to manage restaurant operations, including users, restaurants, menus, and orders.

This project is currently under active development.

## Technology Stack

### Frontend
- Vue 3
- JavaScript
- Vite
- Vue Router 4

### Development API
- JSON Server

## Getting Started

### Prerequisites

- Node.js
- npm
- Git

### Installation

Clone the repository:

```bash
git clone https://github.com/Xikingpin/resto-projo.git
cd resto-projo
```

Install dependencies:

```bash
npm install
```

### Set Up the Development Database

Create your local database from the example file:

```powershell
Copy-Item db.example.json db.json
```

### Run the Application

Start the development API in one terminal:

```bash
npm run api
```

Start the Vue development server in another terminal:

```bash
npm run dev
```

The application will be available at:

http://localhost:5173

The development API will be available at:

http://localhost:3000

## Current Features

- User registration
- Form validation
- Duplicate email checking
- User data storage using JSON Server
- User listing

## Project Roadmap

- [ ] Dashboard
- [ ] User management
- [ ] Restaurant management
- [ ] Menu management
- [ ] Order management
- [ ] Authentication
- [x] Automated testing
- [ ] CI/CD pipeline

## Development Workflow

Development follows an issue-driven workflow using GitHub Issues, feature branches, pull requests, and automated testing.

Each feature should have a defined scope, implementation tasks, and acceptance criteria.

## Frontend Testing

Run frontend tests and coverage independently of the development server:

```bash
npm test
npm run test:coverage
```

See [Frontend Testing Guide](docs/frontend/testing.md) for testing conventions, mocking practices, coverage reporting, and development commands.

## Backend Testing

Run backend tests and coverage from the `backend` directory:

```bash
npm test
npm run test:coverage
```

See the [Backend Testing Guide](backend/docs/testing.md) for test database configuration, isolation safeguards, testing conventions, and coverage details.

## Backend API Documentation

- [Restaurant Membership Management API](backend/docs/api/restaurant-memberships.md) — membership endpoints, authorization rules, lifecycle transitions, audit behavior, and HTTP errors.
- [Authentication Sessions](backend/docs/api/auth-sessions.md) — application sessions, authentication, CSRF protection, and session security.

## Browser End-to-End Testing

Resto Pro uses Playwright and Chromium for automated browser-level testing. Run the E2E suite from the repository root:

```bash
npm run test:e2e
```

The E2E suite starts the frontend and backend automatically and uses a dedicated PostgreSQL database. See the [End-to-End Browser Testing Guide](docs/testing/end-to-end.md) for first-time database setup, environment configuration, test conventions, fixtures, cleanup, and debugging.
## Project Status

Under active development.

## License

MIT License. See [LICENSE](LICENSE).
