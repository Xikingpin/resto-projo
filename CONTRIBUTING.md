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