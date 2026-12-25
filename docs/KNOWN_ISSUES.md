# Known Issues

- **Docker/Postgres/Redis runtime**: Docker Desktop was not available for the latest verification pass, so live PostgreSQL and Redis runtime testing remain pending. The app passed the explicit memory-preview and local Pub/Sub smoke test. Run `npm run docker:up`, `npm run db:push`, and `npm run db:seed` once Docker Desktop is started.
- **`GEMINI_API_KEY` not configured**: Gemini REST calls are wired (`server/src/ai/gemini.ts`) and will activate automatically when `GEMINI_API_KEY` is set in `.env`. Without it, the app uses deterministic grounded stats/commentary/rule-moderation fallbacks (never inventing stats).
- **`server/` npm audit**: `npm install` reported 8 transitive vulnerabilities in `server/` dependencies (0 in `client/`). Run `npm --prefix server audit` before production deployment.
- **No browser visual check yet**: Frontend compiled cleanly with Vite + TypeScript, but interactive/visual testing at 375px mobile width against a live running server is still pending.
