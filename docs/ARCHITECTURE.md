# Architecture Overview

## Components
1. **React + Vite + TypeScript Client (`client/`)**
   - Mobile-first dark navy sports UI with blue & green accents.
   - Connects to REST API (`/api/*`) and WebSocket hub (`/ws?matchId=<id>&since=<seq>`).
   - Tracks highest applied `seq` in ref + state, deduplicates replays vs live frames, auto-reconnects with backoff.
   - Caches latest scorecard in `localStorage` + service worker for offline scorecard viewing.

2. **Express + WebSocket Server (`server/`)**
   - `AppStore` persistence boundary backed by **PostgreSQL + Prisma** (`PrismaStore`) in production. Explicit test-only `MemoryStore` exists strictly for isolated unit/contract/load tests.
   - **Cricket Scoring Engine (`src/engine/scoring.ts`)**: Pure, deterministic state machine deriving runs, wickets, legal balls, overs (`floor(legal/6).legal%6`), run rate, extras, striker/non-striker rotation, bowler figures, fall of wickets, and match state solely from the ordered ball log.
   - **Weighted Ball Simulator (`src/engine/simulator.ts`)**: Drives always-live `demo` match (IND vs AUS T20, ≤ 3s interval, loops forever after completion with clean reset preserving historical audit or creating next loop epoch cleanly). Leader-locked via Redis `SET NX PX` + local mutex to prevent duplicate simulators.
   - **Redis Service (`src/services/redis.ts`)**:
     - Pub/Sub channel `krikbuzz:match:<id>` fans out committed balls, commentary updates, chat, predictions/leaderboard updates, and innings summaries across multiple API instances (G1).
     - Sliding-window sorted-set rate limiter enforcing 5 chat messages per 10 seconds per user per match.
   - **WebSocket Hub (`src/ws/hub.ts`)**:
     - On connect, parses `matchId` and `since`.
     - Subscribes socket to live queue buffer, reads missed balls (`seq > since`) from DB in ascending order, flushes replay frames first, then drains queued live frames strictly deduplicated by `seq` so clients never miss or duplicate a delivery.
   - **Gemini AI Layer (`src/ai/`)**:
     - `commentary.ts`: Triggered asynchronously after ball commit and WS broadcast so AI latency never blocks live scores.
     - `askMatch.ts`: Executes verified DB aggregation queries first, passes only structured facts to Gemini with strict grounding & refusal system prompt.
     - `moderation.ts`: Deterministic abuse guardrail + Gemini classification before persistence/broadcast (HTTP 422 on reject).
     - `summary.ts`: Generates 3 highlights when an innings concludes.

## Walkthrough Key Answers
- **How a reconnecting fan gets missed balls**: Client stores `lastSeq` and opens `/ws?matchId=demo&since=<lastSeq>`. Server attaches a per-socket replay buffer immediately, queries `balls WHERE seq > since ORDER BY seq ASC`, sends every missed ball in order, then flushes buffered live events whose `seq > lastSentSeq`, and switches to streaming mode.
- **How we stop the AI from inventing stats**: Ask the Match never asks the LLM to compute or recall match stats. Our deterministic backend computes exact stats from the persisted balls table and hands Gemini a compact verified JSON snapshot plus a refusal rule for unsupported questions (e.g., injuries, weather, umpire mood, future results). When `GEMINI_API_KEY` is absent, the same verified fact engine returns structured grounded answers directly.
- **What breaks first at 100,000 fans**: Single-node Node.js event loop / socket memory / outbound bandwidth & DB read storms on reconnect (`GET /balls?since=...` and WS replay fan-in). Mitigation path: horizontally scale stateless WS gateways behind L4/L7 LB with Redis Cluster/NATS fan-out, serve replay snapshots/chunks from Redis sorted sets or CDN edge cache, move simulator to a single leader worker with Postgres advisory lock, and rate-limit/batch non-critical broadcasts (chat/leaderboard).
