# Security Policy

## Reporting a vulnerability

If you find a security issue, please report it privately using **GitHub Security Advisories** ("Report a vulnerability" in the repository's **Security** tab) rather than opening a public issue. You should receive a response within 72 hours.

## Secrets used by this application

| Secret           | Purpose                                                                                            | Storage                                                                                                |
| ---------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `GEMINI_API_KEY` | Authenticates with the Gemini API for AI explanations and triage                                   | Google Cloud Secret Manager, injected as an env var at deploy time. Never committed to the repository. |
| `ADMIN_TOKEN`    | Authorises moderator actions (updating complaint status)                                           | Google Cloud Secret Manager, injected as an env var at deploy time. Never committed to the repository. |
| `COMPLAINT_SALT` | Hashes reporter IP addresses so each person can confirm a report only once, without storing the IP | Set as an environment variable at deploy time. A random value is generated on startup if not provided. |

## How secrets are protected

- **`.env` is git-ignored.** The `.gitignore` file excludes `.env` and `.env.local`. Any key or token that is ever exposed or committed must be rotated immediately.
- **Secret Manager on Cloud Run.** In production, `GEMINI_API_KEY` and `ADMIN_TOKEN` are stored in Google Cloud Secret Manager and mounted into the container as environment variables via `--set-secrets`. They never appear in source, build logs or container images.
- **Admin token comparison.** The moderator token is compared using `crypto.timingSafeEqual` (constant-time) to prevent timing attacks.
- **IP hashing.** Reporter IPs are salted and hashed with SHA-256 before storage. The raw IP is never persisted.
- **Coordinate rounding.** GPS coordinates are rounded to ~1 km before leaving the server and to ~100 m before storage, so precise locations are never logged or stored.

## Security controls in the application

- **Content Security Policy** — `script-src 'self'`; no inline scripts. Enforced via Helmet.
- **Additional Helmet headers** — `X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security`, `Referrer-Policy`, `X-Powered-By` removed.
- **Permissions-Policy** — Only geolocation is allowed; camera, microphone, payment and USB are blocked.
- **Input validation** — Every endpoint validates its input with Zod (bounds, enums, character allow-lists). JSON bodies are capped at 16 KB.
- **Rate limiting** — Per-IP rate limits on all API routes, with a tighter limit on AI endpoints and report submissions.
- **XSS prevention** — All dynamic text is rendered with `textContent`. There is no use of `innerHTML` anywhere in the codebase.
- **AI prompt hardening** — User questions are stripped of delimiter characters and wrapped in tags the system prompt treats as untrusted data. Model output is JSON-schema validated; unknown action IDs are rejected.
- **Error handling** — Errors return safe messages to the client. Full details go only to structured server logs, which never contain user text or precise locations.
- **Non-root container** — The Dockerfile runs the app as the `node` user, not root.

## Supported versions

Only the latest version on the `main` branch receives security fixes.
