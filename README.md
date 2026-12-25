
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

## Project Status

Under active development.

## License

MIT License. See [LICENSE](LICENSE).