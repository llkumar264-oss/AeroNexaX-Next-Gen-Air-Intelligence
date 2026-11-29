# Contributing

Thank you for contributing to the Urban Air Quality Assistant.

## Development setup

1. Use Node.js 20 or 22 (`node -v`).
2. Install dependencies:
   ```bash
   npm ci
   ```
3. Copy `.env.example` to `.env` (optional: the app runs without `GEMINI_API_KEY` using deterministic rule fallbacks).
4. Start the local dev server:
   ```bash
   npm run dev
   ```

## Quality gates

Every pull request must pass all checks before merge:

```bash
npm run lint
npm run lint:css
npm run lint:html
npm run typecheck
npx prettier --check .
npm run test:coverage
npm audit --audit-level=high --omit=dev
```

## Architecture & coding conventions

- **Pure domain code:** Keep `src/domain/` free of Node.js or browser globals and free of I/O so it runs identically on the server and in the browser via `/shared`.
- **No `innerHTML`:** All dynamic UI rendering must use `dom.js` (`el`, `svg`, `replaceChildren`) so Trusted Types and XSS protections stay intact.
- **Type safety:** Annotate exported functions and shared types in `src/types.js` using JSDoc so `npm run typecheck` (`tsc -p jsconfig.json`) passes with zero errors.
- **Small commits:** Keep changes focused with clear commit messages.
