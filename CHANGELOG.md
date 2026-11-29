# Changelog

All notable changes to this project will be documented in this file.

## [1.0.0] - 2026-11-30

### Security

- Enforced untracked `.env` check and `npm audit --omit=dev --audit-level=high` in CI, added Dependabot and CodeQL workflows, and pinned CI action SHAs.
- Added Zod-based `validateConfig()` enforcing strong `COMPLAINT_SALT` in production with Firestore and disabling moderation on weak `ADMIN_TOKEN`.
- Hardened CSP (`base-uri 'none'`, `form-action 'self'`, `script-src-attr 'none'`, `require-trusted-types-for 'script'`, `manifest-src 'self'`, `worker-src 'self'`), COOP/CORP, and expanded `Permissions-Policy`.
- Enforced `.strict()` on all Zod request schemas, stripped control characters from free text, neutralised prompt-injection tags, and rejected non-JSON `POST`/`PATCH` payloads with HTTP 415.
- Added container `HEALTHCHECK` and `NODE_OPTIONS=--disable-proto=delete` in `Dockerfile`.

### Code Quality & Architecture

- Added strict `checkJs` static type checking (`jsconfig.json`, `src/types.js`, full JSDoc annotations).
- Modularised `src/domain/planner/`, `public/js/components/community/`, `airPanel/`, `planView/`, `public/js/controller.js`, `public/js/state.js`, and `public/styles/*.css`.
- Centralised domain/operational constants (`src/domain/constants.js`, `src/lib/constants.js`) and machine-readable `ERROR_CODES` in `src/lib/errors.js`.
- Tightened ESLint (`complexity`, `max-depth`, `max-lines-per-function`, `max-params`, `max-lines`, `no-magic-numbers`) and added Stylelint + `html-validate`.
- Added Mermaid architecture & sequence diagrams, env var table, `CONTRIBUTING.md`, `CHANGELOG.md`, and `.editorconfig`.
