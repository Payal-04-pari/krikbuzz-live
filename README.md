# Krikbuzz Live — Real-Time Cricket Match Centre with AI

A mobile-first, real-time cricket match centre featuring sub-second WebSocket fan-out, sequence-number reconnect replay, Redis Pub/Sub scaling, grounded Google Gemini AI commentary and Q&A, over-by-over predictions with live leaderboard, and AI-moderated fan chat.

## Tech Stack
- **Frontend**: React 19 + Vite + TypeScript (dark navy sports theme, mobile-first 375px+, PWA offline scorecard, Web Speech voice input, wicket alerts)
- **Backend**: Node.js + Express + TypeScript + `ws`
- **Database**: PostgreSQL 16 + Prisma ORM
- **Realtime & Rate Limiting**: Redis 7 (`ioredis` Pub/Sub, sliding-window rate limiter, simulator leader lock)
- **AI**: Google Gemini API (`GEMINI_API_KEY`, configurable `GEMINI_MODEL`, default `gemini-2.0-flash`)
- **Auth**: JWT + bcrypt (`fan` and `admin` roles enforced server-side)
- **Testing**: Vitest + Supertest + 50-client WebSocket load & replay test

## Quick Start (Docker + Postgres + Redis)

1. **Copy environment template**
   ```bash
   cp .env.example .env
   ```
   Set at minimum:
   - `JWT_SECRET` (long random string)
   - `GEMINI_API_KEY` (optional to boot; required for live Gemini phrasing/moderation/summaries)

2. **Start PostgreSQL and Redis**
   ```bash
   npm run docker:up
   ```

3. **Install dependencies, push schema, and seed demo data**
   ```bash
   npm --prefix server install
   npm --prefix client install
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```
   Seeded accounts:
   - Admin: `admin@krikbuzz.live` / `Admin@12345` (override via `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`)
   - Fan: `fan@krikbuzz.live` / `Fan@12345`

4. **Run server and client**
   ```bash
   npm run dev:server
   npm run dev:client
   ```
   - Frontend: `http://localhost:5173`
   - API: `http://localhost:4000/api`
   - WebSocket: `ws://localhost:4000/ws?matchId=demo&since=0`

## Quick Preview Without Docker (In-Memory Opt-In Only)
To preview the app quickly without PostgreSQL/Redis running:
```bash
# PowerShell
$env:USE_IN_MEMORY_STORE="true"; npm run dev:server
```
This explicitly opts into the isolated in-memory store and local single-instance Pub/Sub emitter. Never use `USE_IN_MEMORY_STORE=true` in production.

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes (prod) | PostgreSQL connection string |
| `REDIS_URL` | Recommended | Redis URL for Pub/Sub fan-out (G1), rate limit, and simulator lock |
| `JWT_SECRET` | Yes (prod) | Secret used to sign and verify Bearer JWTs |
| `GEMINI_API_KEY` | Optional | Google Gemini API key for live commentary, Ask the Match, moderation, and innings summary |
| `GEMINI_MODEL` | Optional | Default `gemini-2.0-flash` |
| `SIMULATOR_ENABLED` | Optional | Default `true`; auto-runs `demo` match |
| `SIMULATOR_INTERVAL_MS` | Optional | Default `2800` (≤ 3s per delivery) |
| `INSTANCE_ID` | Optional | Unique ID for multi-instance Redis Pub/Sub deployments |

## Required API & WebSocket Contract
- `GET /api/health` → `{ "status": "ok", ... }`
- `POST /api/auth/signup` `{ email, password, name }` → `{ "token", "user" }` (always enforces `role: "fan"`)
- `POST /api/auth/login` `{ email, password }` → `{ "token", "user" }`
- `GET /api/matches`
- `GET /api/matches/:id`
- `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }`
- `GET /api/matches/:id/scorecard`
- `POST /api/matches/:id/simulate` or `POST /api/admin/matches/:id/simulate` (admin only; actions: `step`, `start`, `stop`, `reset`)
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`)
- `GET /api/matches/:id/predictions/me`
- `GET /api/matches/:id/leaderboard`
- `GET /api/matches/:id/chat`
- `POST /api/matches/:id/chat` `{ text }` (1 msg / 5s and 10 msgs / minute -> HTTP 429; abuse -> HTTP 422)
- `POST /api/matches/:id/ask` `{ question }` → `{ "answer": "...", "grounded": true, "refused": boolean }`
- `WS /ws?matchId=<id>&since=<seq>` → `{ "type": "ball", "seq": <int>, "ball": {...}, "score": {...} }`

## Tests & Load Test
```bash
npm test          # Vitest unit, contract, prediction, chat/AI, and 50-client WS tests
npm run loadtest  # Standalone 50-client WS latency test against a running server
npm run build     # TypeScript + Vite production build for server and client
```

## Scaling to 2 Instances with Redis Pub/Sub (G1)
Start two server processes sharing the same `DATABASE_URL` and `REDIS_URL`:
```bash
INSTANCE_ID=api-1 PORT=4000 SIMULATOR_ENABLED=true npm run dev:server
INSTANCE_ID=api-2 PORT=4001 SIMULATOR_ENABLED=true npm run dev:server
```
The Redis leader lock ensures only one instance emits simulator deliveries; Redis Pub/Sub (`krikbuzz:match:<id>`) broadcasts every ball, commentary update, chat message, leaderboard change, and innings summary to WebSocket clients connected to both instances.

## Walkthrough Key Notes
1. **Reconnecting fan catch-up**: Clients persist their highest applied `seq` and reconnect to `/ws?matchId=demo&since=<lastSeq>`. The server buffers live Pub/Sub events immediately, replays all DB deliveries with `seq > since` in ascending order, flushes buffered live events strictly deduplicated by `seq`, and sends `sync_complete`.
2. **Preventing AI hallucinations**: `askMatch.ts` deterministically computes exact match statistics from persisted ball records and passes only that verified JSON snapshot to Gemini with strict refusal instructions. Unsupported questions (weather, injuries, history, future predictions) are refused outright.
3. **What breaks first at 100,000 fans**: Single-node WS memory/event-loop fan-out and reconnect replay read storms on Postgres. Mitigation: horizontally scale stateless WS gateways behind L4/L7 LB with Redis Cluster/NATS fan-out, cache recent replay ranges in Redis sorted sets / CDN edge, keep a single leader-locked simulator worker, and batch non-critical updates (chat/leaderboard).

## Documentation
- [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md)
- [docs/NEXT_STEPS.md](docs/NEXT_STEPS.md)
- [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md)
