# Contributing to Resto Pro

Thank you for your interest in contributing to Resto Pro!

Contributions, bug reports, feature suggestions, documentation improvements, and code reviews are welcome.

## Before You Start

1. Check the existing GitHub Issues to see whether the problem or feature has already been reported.
2. For significant changes, open an issue first to discuss the proposed solution.
3. Keep contributions focused on one issue or feature at a time.
4. Do not include passwords, API keys, personal information, or local database files in commits.

## Development Setup

1. Fork the repository.
2. Clone your fork:

   ```bash
   git clone YOUR_FORK_URL
   cd resto-projo
   ```

3. Install dependencies:

   ```bash
   npm ci
   ```

4. Create your local development database.

   On Windows PowerShell:

   ```powershell
   Copy-Item db.example.json db.json
   ```

   On macOS or Linux:

   ```bash
   cp db.example.json db.json
   ```

5. Start the frontend development server:

   ```bash
   npm run dev
   ```

6. In a separate terminal, start the development API:

   ```bash
   npm run api
   ```

The application uses Vite for frontend development and JSON Server for the local development API.

## Branching

Create a separate branch for each contribution.

Use the following naming conventions:

- `feature/short-description` for new features.
- `fix/short-description` for bug fixes.
- `docs/short-description` for documentation changes.
- `refactor/short-description` for code improvements.

Example:

```bash
git checkout -b feature/restaurant-management
```

## Making Changes

- Follow the existing project structure and coding conventions.
- Keep components focused and reusable.
- Avoid introducing unnecessary dependencies.
- Update documentation when functionality changes.
- Include or update tests when applicable.
- Do not commit `db.json`, environment files, credentials, or generated build files.
- Keep changes relevant to the GitHub Issue being addressed.

## Commit Messages

Use clear and descriptive commit messages.

Follow these examples:

```text
feat: add restaurant registration
fix: correct user validation
docs: update installation instructions
refactor: simplify signup component
test: add restaurant registration tests
```

## Continuous Integration

Resto Pro uses GitHub Actions to validate frontend and backend changes. The workflow is defined in `.github/workflows/ci.yml` and runs on:

- Pushes to `main`.
- Pull requests targeting `main`.
- Manual execution through the **Actions** tab using `workflow_dispatch`.

### Node.js version

CI uses the Node.js version pinned in `.node-version` (currently `26.15.1`). Both root and backend package manifests require Node.js `>=26.15.1 <27`. This follows the Node.js 26 runtime selected in [ADR-0001](docs/architecture/0001-backend-architecture.md). Use the repository-pinned version when running checks locally.

### CI jobs and required status check

The workflow runs frontend and backend checks independently:

- **Frontend checks:** Installs root dependencies with `npm ci`, runs frontend tests with `npm test`, runs project-wide ESLint with `npm run lint`, and builds the production frontend with `npm run build`. The root ESLint configuration covers JavaScript, module, and Vue files across the repository, including backend source and tests.
- **Backend integration (PostgreSQL 18):** Installs backend dependencies with `npm ci` using `backend/package-lock.json`, starts an ephemeral PostgreSQL 18 service, provisions the isolated `resto_projo_test` database and separate migration and application roles, verifies migration rollback and reapplication, and runs `npm test`.

The **Lint and Build** job is the final aggregate status check. It depends on both frontend and backend jobs and fails unless both succeed. Keep the required `Lint and Build` status check in the `main` branch protection rules or ruleset. Do not replace it with only the frontend job: backend failures must also block merging.

CI uses temporary credentials and a generated session secret for its isolated PostgreSQL service. It does not require production credentials or a production database. Test failures cause their job and the aggregate required status check to fail.

### Running the CI checks locally

From the repository root, run the frontend tests, lint, and production build:

```bash
npm ci
npm test
npm run lint
npm run build
```

For backend integration tests, first provision a dedicated isolated PostgreSQL test database and configure `backend/.env.migrate` and `backend/.env.test` to use that database with the appropriate separate migration and application roles.

Then run:

```bash
cd backend
npm ci
npm run migrate:up
npm test
```

**Database safety:** The migration command loads `.env.migrate`, while backend tests load `.env.test`. Verify both files point to the isolated test database before running migrations or tests. Never point test configuration at development or production data.

See the [Frontend Testing Guide](docs/frontend/testing.md) and [Backend Testing Guide](backend/docs/testing.md) for detailed environment setup, test conventions, and coverage commands.


### Browser end-to-end testing

The Playwright browser suite is maintained separately from frontend and backend unit and integration tests. To configure the local E2E PostgreSQL database, install Chromium, run browser tests, and inspect failure diagnostics, follow the [End-to-End Browser Testing Guide](docs/testing/end-to-end.md).

The current E2E infrastructure is for local execution and preparation for a later CI integration. Do not use development, backend integration, or production credentials or databases for browser tests.
### Troubleshooting failed checks

Open the pull request's **Checks** tab, select the failed job, and inspect the failing step's logs. A failed installation, test, lint, migration, or build step must be fixed before the aggregate `Lint and Build` status check can pass.

## Pull Request Process

1. Push your branch to your fork.
2. Open a pull request against the repository's `main` branch.
3. Link the related GitHub Issue where applicable.
4. Explain what changed and why.
5. Include screenshots for relevant user-interface changes.
6. Describe the tests and checks you performed.
7. Respond to review feedback and make requested changes where appropriate.

All pull requests require maintainer review and approval before merging.

The maintainer is responsible for reviewing contributions and deciding whether they are ready to be merged.

## Reporting Bugs and Suggesting Features

Use the repository's GitHub Issue templates to report bugs or suggest improvements.

When reporting a bug, include:

- A clear description of the problem.
- Steps to reproduce the issue.
- Expected behaviour.
- Actual behaviour.
- Screenshots or error messages where relevant.

When suggesting a feature, explain the problem it solves and how you expect it to work.

## Code of Conduct

All contributors are expected to participate respectfully and constructively.

See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for the community standards.

## Licence

By contributing to Resto Pro, you agree that your contributions will be licensed under the project's MIT Licence.