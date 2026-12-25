# Contributing to invoice-builder

Thank you for considering contributing to invoice-builder! We appreciate the time and effort you dedicate to helping this project grow.

## Code of Conduct

This project adheres to the [Code of Conduct](code-of-conduct.md).

## Getting Started

1. Fork the repository and clone it to your local machine.
2. Install project dependencies: `npm install`
3. Run tests to ensure everything is set up correctly: `npm test`

## Issues and Feature Requests

If you encounter a bug or have a feature request, please create an issue following the template provided.

### Bug Report

#### Description

Provide a concise description of the bug.

#### Steps to Reproduce

1.  Step 1 to reproduce the bug
2.  Step 2 to reproduce the bug
3.  Additional steps if needed

#### Expected Behavior

Describe what you expected to happen.

#### Actual Behavior

Describe what actually happened.

#### Screenshots

If applicable, add screenshots to help explain the problem.

#### Additional Information

Include any additional information or context about the bug.

### Feature Request

#### Description

Provide a concise description of the feature request.

#### Motivation

Why do you want this feature? What use case does it address?

#### Proposed Solution

If you have a potential solution in mind, describe it here.

#### Alternatives Considered

Have you considered any alternative solutions or features?

#### Additional Information

Include any additional information or context about the feature request.

## Branching Strategy

- **main:** Main development branch.
- **feature/{tickent number}-{branch name}:** Use feature branches for developing new features.
- **bugfix/{tickent number}-{branch name}:** Use bugfix branches for fixing bugs.

## Pull Requests

1. Fork the repository and create a new branch based on the [branching strategy](#branching-strategy).
2. Make your changes and ensure that all tests pass.
3. Submit a pull request with a clear title and description of the changes.

## Windows Release Signing

The manual release workflow signs the Windows installer with a PFX code-signing certificate. Add these GitHub Actions secrets to the repository's `release` environment before running the workflow:

- `WINDOWS_SIGNING_CERTIFICATE`: the PFX file encoded as Base64.
- `WINDOWS_SIGNING_CERTIFICATE_PASSWORD`: the PFX password.

Keep the certificate and password in GitHub environment secrets; never commit them or include them in workflow logs. GitHub limits each secret to 48 KB, so the Base64-encoded PFX must fit within that limit. After adding both secrets, run the **Manual Release (Win + Linux + MacOS)** workflow. It validates the installer signature before uploading the release artifact.

For a self-signed certificate, the Windows job temporarily trusts the certificate on its runner to verify the build, then removes it. This does not make the certificate trusted on users' computers; users must separately trust the certificate to avoid publisher warnings. Self-signed signing does not provide publicly trusted publisher identity.

## Code Style

### General Guidelines

- Use 2 spaces for indentation.
- Always use meaningful variable and function names.
- Follow a consistent naming convention for variables and functions (e.g., camelCase).
- Use single quotes for strings unless interpolation is needed.

### TypeScript Specific Guidelines

- Take advantage of TypeScript's static typing to enhance code robustness.
- Use TypeScript interfaces for defining data shapes.

### Linting

We use ESLint to enforce our coding standards. You can run the linter locally by using the following command:

```bash
npm run lint
npm run format
```

## Review Process

1. Pull requests will be reviewed within [5 days].
2. Feedback and possible adjustments may be requested during the review process.
3. Once approved, changes will be merged into the main branch.

## License

By contributing to this project, you agree that your contributions will be licensed under the [LICENSE](LICENSE) file.

## Conclusion

Thank you for contributing to invoice-builder! Your time and efforts are greatly appreciated.

## Feedback

We welcome your feedback on these contribution guidelines. Feel free to open an issue to suggest improvements.
