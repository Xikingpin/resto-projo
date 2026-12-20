# Security Policy

## Project Status

Resto Pro is currently under active development.

The project does not yet guarantee production-level security or support for deployed production environments.

The current JSON Server implementation is intended for local development and testing only. It is not a production-ready backend.

Do not use real passwords, payment information, sensitive personal information, or confidential business data when testing the current application.

## Supported Versions

At this stage, security updates are intended for the latest code on the default development branch.

Older commits, branches, and unofficial forks may not receive security updates.

Formal release and version-support policies will be established as the project matures.

## Reporting a Vulnerability

Please report suspected security vulnerabilities responsibly.

**Do not disclose vulnerabilities publicly through GitHub Issues, Pull Requests, or Discussions before the maintainer has had an opportunity to investigate them.**

Preferred reporting method:

1. Open the Resto Pro repository on GitHub.
2. Navigate to the **Security** tab.
3. Select **Report a vulnerability** if private vulnerability reporting is enabled.
4. Provide a clear description of the vulnerability and its potential impact.

If private vulnerability reporting is unavailable, contact the project maintainer privately using an available contact method listed in the repository.

Do not include sensitive exploit details in a public report.

## Information to Include

When reporting a vulnerability, provide as much of the following information as possible:

- A description of the vulnerability.
- The affected component, file, endpoint, or feature.
- Steps to reproduce the issue.
- The potential security impact.
- Relevant screenshots, logs, or proof of concept where safe to provide.
- Any suggested mitigation or fix.

Please avoid accessing, modifying, or exposing another person's data while investigating or demonstrating a vulnerability.

## What Happens After a Report

The project maintainer will:

1. Review the report.
2. Assess the severity and potential impact.
3. Investigate and attempt to reproduce the issue.
4. Determine the appropriate mitigation or correction.
5. Communicate with the reporter where possible.
6. Coordinate responsible disclosure when a fix is available.

Please allow reasonable time for investigation and remediation before disclosing the vulnerability publicly.

## Security Responsibilities

Contributors are expected to:

- Never commit passwords, API keys, tokens, or other secrets.
- Avoid exposing personal or confidential information.
- Review dependencies and security warnings.
- Validate user input and handle errors safely.
- Avoid introducing insecure authentication or authorization mechanisms.
- Report suspected vulnerabilities responsibly.

## Disclaimer

Security reports will be handled in good faith. However, Resto Pro does not currently provide a guaranteed response time, security service-level agreement, or formal bug bounty programme.