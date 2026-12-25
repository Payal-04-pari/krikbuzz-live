# Krikbuzz Live — Project Specification

## Goal
Build **Krikbuzz Live**, a real-time, mobile-first cricket match centre with AI commentary, grounded Q&A, chat moderation, over-by-over predictions, leaderboard, WebSocket replay, and Redis Pub/Sub scaling.

## Required API & WebSocket Contract
- `GET /api/health` → `{ "status": "ok" }` (+ optional metadata)
- `POST /api/auth/signup` `{ email, password, name }` → `{ "token", "user" }`
- `POST /api/auth/login` `{ email, password }` → `{ "token", "user" }`
- `GET /api/matches` → list of matches (includes `demo` India vs Australia T20)
- `GET /api/matches/:id` → match details + live summary + innings summaries + win probability
- `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }` (every ball strictly after `seq`, ascending)
- `GET /api/matches/:id/scorecard` → full batting/bowling/extras/fall-of-wickets scorecard
- `POST /api/matches/:id/simulate` (admin only) → start/stop/step/reset simulation
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` where bucket ∈ `0-5`, `6-10`, `11+`
- `GET /api/matches/:id/leaderboard` → ranked fan leaderboard (10 exact / 3 adjacent / 0 miss)
- `GET /api/matches/:id/chat` → recent persisted messages
- `POST /api/matches/:id/chat` `{ text }` → rate-limited (5 / 10s), AI-moderated (HTTP 422 on abuse)
- `POST /api/matches/:id/ask` `{ question }` → `{ "answer": "..." }` grounded strictly in stored DB data
- `WS /ws?matchId=<id>&since=<seq>` → JSON events including `{ "type": "ball", "seq": <int>, ... }`

## Mandatory Requirements
- **M1**: JWT + bcrypt auth; server-enforced `fan` and `admin` roles.
- **M2**: Sequenced balls (`seq`), accurate runs, wickets, legal-ball overs, extras, strike rotation, run rate.
- **M3**: WebSocket fan-out ≤ 1s for 50+ clients; ordered reconnect replay before live deliveries.
- **M4**: Over predictions (`0-5`, `6-10`, `11+`), locked when over starts, DB-level unique constraint, 10/3/0 scoring, live leaderboard.
- **M5**: Real-time fan chat, 5 msg / 10s rate limit, AI moderation returning HTTP 422 before persist/broadcast.
- **M6**: Non-blocking async 1-line commentary from ball data only; grounded Ask the Match with refusal guardrails.
- **M7**: Responsive mobile-first UI (375px+), loading/empty/error states, keyboard & screen-reader basics.

## Good-to-Have & Bonus
- **G1**: Redis Pub/Sub for multi-instance WebSocket fan-out.
- **G2**: AI innings summary with 3 highlights on innings completion.
- **Bonus**: PWA manifest & offline scorecard service worker; Web Speech API voice input for Ask the Match; browser notification toggle for wickets.
