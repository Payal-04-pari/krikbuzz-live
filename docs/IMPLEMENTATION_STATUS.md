# Implementation Status

Updated: 2026-12-23

## Completed & Verified
- **Project setup & Docker Compose**: `docker-compose.yml` (PostgreSQL 16 + Redis 7), `.env.example`, `.gitignore`, root `package.json`, `README.md`.
- **Database & Persistence (`server/prisma/schema.prisma`, `server/prisma/seed.ts`, `server/src/store/`)**:
  - Prisma Client v6.19.3 generated successfully.
  - Real `PrismaStore` (PostgreSQL transactions, unique constraints on `[matchId, seq]` and `[matchId, userId, innings, over]`).
  - Test/preview `MemoryStore` enforcing identical uniqueness constraints (`USE_IN_MEMORY_STORE=true` opt-in only).
- **Cricket Scoring Engine & Weighted Simulator (`server/src/engine/`)**:
  - India vs Australia T20 squads with batting/bowling ratings.
  - Legal-ball-only overs, wides, no-balls, byes, leg-byes, wickets, strike rotation, run rate, fall of wickets, extras, win probability.
  - Weighted-probability simulator for `demo` running automatically every 2.8s (≤ 3s), looping cleanly on completion, protected by Redis leader lock + local mutex.
- **Realtime WebSocket Hub & Redis (`server/src/ws/hub.ts`, `server/src/services/redis.ts`)**:
  - `/ws?matchId=<id>&since=<seq>` with ordered replay before live drain and sequence deduplication.
  - `ioredis` Pub/Sub channel fan-out (`krikbuzz:match:<id>`) for multi-instance scaling (G1), sliding-window rate limiter (5 msgs / 10s), and distributed simulator lock.
- **Gemini AI Integration (`server/src/ai/`)**:
  - Non-blocking async 1-line commentary from ball data only.
  - Grounded Ask the Match backed by deterministic database statistics + refusal guardrails.
  - Pre-persistence/broadcast chat moderation returning HTTP 422 on abusive content.
  - Innings summary with 3 highlights on innings end (G2).
- **Express API Contracts (`server/src/routes/`)**:
  - All required endpoints implemented and contract-tested.
- **React + Vite + TypeScript Frontend (`client/`)**:
  - Dark navy sports theme with blue & green accents, responsive down to 375px.
  - Home, Auth, Live Match Centre (scoreboard, win prob, ball-by-ball feed, full scorecard, innings summary, predictions, leaderboard, fan chat, Ask the Match), Admin Dashboard.
  - Bonus features: PWA manifest + offline scorecard service worker, browser wicket notifications toggle, Web Speech API voice input for Ask the Match.

## Verification Results (Actually Run)
- **2026-12-25 live memory-preview smoke**: Health, fan/admin auth, the `/api/admin/matches/demo/simulate` alias, live simulator persistence, and `/ws` replay were exercised against a running server.
- `/ws?matchId=demo&since=15` replay verified ordered sequences `16-24` with `sync_complete`.
- Chat limits aligned to one message per 5 seconds and 10 messages per minute.
- `npm --prefix server run db:generate`: **PASS** (Prisma Client v6.19.3 generated in 170ms)
- `npx --prefix server tsc -p server/tsconfig.json`: **PASS** (0 errors)
- `npm --prefix client run build`: **PASS** (TypeScript + Vite production bundle built in 1.29s)
- `npm --prefix server test`: **PASS** (5/5 test files, **15/15 tests passed** in 6.15s)
  - `scoring.test.ts`: 5 passed
  - `ws_load.test.ts`: 2 passed (50 clients received `seq=1` in **27ms**; ordered replay `[2,3,4,5,6]` verified)
  - `chat_and_ai.test.ts`: 3 passed (HTTP 422 abuse block, HTTP 429 5/10s rate limit, grounded Ask + refusal)
  - `predictions.test.ts`: 2 passed (10/3/0 scoring, 409 dup, 409 locked after over start, live settlement)
  - `api.contract.test.ts`: 3 passed (health, signup/login/role enforcement, admin-only simulate, `balls?since`, scorecard)
- Compiled server smoke test + standalone 50-client CLI load test (`server/dist/index.js` + `loadtest.ts`): **PASS** (auto-simulator produced live balls; all 50 clients received live `seq=4` with **3ms** fan-out spread)
