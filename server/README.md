# Krikbuzz Live - Backend

Node.js + Express + MongoDB (Mongoose) + raw WebSocket (`/ws`) + Socket.IO + JWT + Gemini.

## Run it

```bash
cd server
cp .env.example .env        # fill MONGODB_URI, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD (GEMINI_API_KEY optional)
npm install
npm run dev                 # demo match starts bowling by itself
npm test                    # 59 tests, no database needed
MONGODB_URI_TEST=mongodb://127.0.0.1:27017/krikbuzz_test npm run test:integration   # real-MongoDB test (drops that DB!)
```

Deploy: Render web service (root `server`, build `npm ci`, start `npm start`, health check `/api/health`),
MongoDB Atlas for the database. Render's free tier sleeps after 15 idle minutes: ping `/api/health` every ~10 min
(UptimeRobot) so the demo match keeps running.

## API (the exact contract)

| Method | Path | Auth | Success | Notes |
|---|---|---|---|---|
| GET | `/api/health` | - | 200 | status, db, uptime |
| POST | `/api/auth/signup` | - | 201 `{token,user}` | `{name,email,password}`; role is always `fan` unless `ALLOW_ADMIN_SIGNUP=true` |
| POST | `/api/auth/login` | - | 200 `{token,user}` | 401 on wrong credentials |
| GET | `/api/matches` | - | 200 `[match]` | includes `demo` |
| GET | `/api/matches/:id/balls?since=<seq>` | - | 200 `[ball]` | seq > since, oldest first, `limit` (default 1000); headers `X-Last-Seq`, `X-Has-More` |
| WS | `/ws?matchId=<id>&since=<seq>` | - | stream | replay `seq > since`, then live |
| POST | `/api/matches/:id/predictions` | fan | 201 `{prediction}` | `{over?, bucket}`; 409 locked / duplicate |
| GET | `/api/matches/:id/leaderboard` | - | 200 `[{rank,name,points,...}]` | |
| POST | `/api/matches/:id/chat` | fan | 201 `{message}` | 422 abusive, 429 over 5 per 10 s |
| POST | `/api/matches/:id/ask` | optional | 200 `{answer,answerable,source,asOfSeq}` | refuses unanswerable questions |
| POST | `/api/matches/:id/simulate` | admin | 201 `{generated,balls,score}` | `{balls?:1-60, outcome?:{...}}`; 403 for fans |

Extras (not in the contract, used by the UI): `GET /api/auth/me`, `GET /api/matches/:id`, `GET /api/matches/:id/chat`, `GET /api/matches/:id/predictions/me`, Socket.IO at `/socket.io` (`query: {matchId, since}`; events `ball`, `commentary`, `chat`, `leaderboard`, `sync_complete`, `sync_reset`, `stream_error`).

Errors always look like `{ "error": { "code": "...", "message": "...", "details": [...] } }`.

**If the official challenge text defines other response shapes, change only `src/utils/serializers.js` and `src/sockets/messages.js`.**

### WebSocket messages (server -> fan)
`{type:'ball', seq, over, overBall, runs, runsBat, extras, extraType, legal, wicket, batter, bowler, score:{runs,wickets,overs,runRate,...}, commentary, ...}`,
`{type:'commentary', ballSeq, commentary, source:'ai'}`, `{type:'chat', message}`, `{type:'leaderboard', leaderboard}`,
`{type:'sync_complete', lastSeq}` (replay done), `{type:'sync_reset', lastSeq}` (your `since` was ahead of the server), `{type:'error', code, message}`.
Client may send `{type:'ping'}` and gets `{type:'pong'}`.

## Where is each requirement?

| Req | Files |
|---|---|
| M1 auth + roles | `services/authService.js`, `middleware/auth.js` (`authenticate`, `authorize('admin')`), `models/User.js` |
| M2 scoring + seq | `services/scoringService.js` (rules), `services/matchEngine.js` (seq, persistence), `models/Ball.js` (unique `matchId+seq`) |
| Demo loop | `jobs/simulatorJob.js` + `services/deliveryGenerator.js`; cycle rollover in `matchEngine.js` |
| M3 real time + reconnect | `sockets/fanSession.js` (the algorithm), `sockets/wsServer.js`, `sockets/ioServer.js`, `sockets/hub.js` |
| M4 predictions | `services/predictionService.js`, `services/leaderboardService.js`, `utils/cricket.js` (buckets, points) |
| M5 chat | `services/chatService.js`, `services/moderationService.js`, `middleware/rateLimit.js` |
| M6 AI | `services/geminiClient.js`, `services/commentaryService.js`, `services/askService.js` (+ `matchStats.js`, `askRules.js`) |

## Things to explain in the walkthrough

**One ball, start to finish.** `SimulatorJob` calls `engine.bowl()` -> generator picks an outcome -> `scoringService.applyDelivery` (pure rules) ->
ball saved with `seq = lastSeq + 1` -> `bus.emit('ball')` -> three listeners react independently: sockets broadcast it, predictions settle the over if it just ended, commentary queues it for the AI.
The engine knows nothing about sockets or AI, so a slow AI can never delay a score.

**Why `seq` is safe.** A `Mutex` makes balls one-at-a-time; memory only advances after the database save succeeded (no gaps); a unique index on `(matchId, seq)` makes duplicates impossible; the demo loop keeps counting (`cycle` marks each loop, `seq` never resets).

**Why restarts are safe.** Every ball stores the engine state for the *next* ball, so on boot we read the last ball and carry on.

**Reconnect algorithm** (`fanSession.js`): subscribe to live events first (park them in a buffer) -> replay `seq > since` from MongoDB in pages -> drain the buffer skipping anything already sent -> only then go live. Subscribing before reading is what makes a lost or duplicated ball impossible; `lastSent` is a second safety net and a gap triggers a refill from the DB.

**Prediction lock.** An over is "started" as soon as any delivery (even a wide) is bowled in it. We check before and after inserting, and the unique index `(user, match, cycle, innings, over)` enforces one prediction per over. Points: exact bucket 10, neighbouring bucket 3, else 0. Innings that end early void the overs never completed.

**AI never blocks, never invents.**
- Every ball gets an instant template line; Gemini later upgrades it in *batches* (a call per ball would exceed the free quota). If Gemini is slow/down/429, the template stays. A circuit breaker pauses calls after a 429.
- Ask the Match: facts are computed in code from stored balls; Gemini only phrases the answer. Any answer containing a number that is not in the facts is discarded, then rules answer or the question is refused. Without a Gemini key the rule engine still works.
- Moderation: instant local filter (English + Hinglish, leetspeak) then Gemini; if Gemini fails we allow (the local filter already ran).

## Known limits (be honest about these)
- Single server instance: chat rate limits and the WebSocket hub live in memory (fine for Render's single instance; Redis would be needed to scale out).
- `DEMO_OVERS` defaults to 5 so a full loop takes about 3.5 minutes; set 20 for a full T20. Change it only on a fresh database.
- The Mongo-dependent paths were verified with faked models in this build environment; run `test:integration` against a real MongoDB before submitting.
