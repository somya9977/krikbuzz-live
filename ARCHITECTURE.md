# Architecture

How Krikbuzz Live is put together, and why. For setup and API reference see [README.md](./README.md).

## 1. The big picture

```mermaid
flowchart LR
  subgraph Client["React app (Vercel)"]
    UI[Pages and panels]
    HOOK[useLiveMatch hook]
    UI --- HOOK
  end

  subgraph Server["Node process (Render)"]
    HTTP[Express REST /api]
    WS[WebSocket /ws]
    ENG[MatchEngine<br/>one per match]
    SIM[Simulator job]
    BUS((Event bus))
    PRED[Prediction service]
    CHAT[Chat and moderation]
    AI[Commentary and Ask AI]
    HUB[Hub and FanSessions]
  end

  DB[(MongoDB Atlas)]
  GEM[Gemini API]

  HOOK -- REST --> HTTP
  HOOK -- "ws ?since=seq" --> WS
  SIM -- bowl every 2.5s --> ENG
  HTTP -- admin simulate --> ENG
  ENG -- save ball --> DB
  ENG -- ball --> BUS
  BUS --> HUB --> WS
  BUS --> PRED
  BUS --> AI
  PRED --> DB
  CHAT --> DB
  CHAT -- chat --> BUS
  AI --> GEM
  AI -- commentary --> BUS
  HTTP --> PRED
  HTTP --> CHAT
  HTTP --> AI
```

Two ideas hold the design together:

1. **The ball is the unit of truth.** Every delivery is a document with a strictly increasing `seq`. The score, commentary, predictions and reconnect all hang off that number.
2. **An in-process event bus decouples everything.** The engine only saves a ball and announces it. Sockets, prediction settlement and AI commentary listen. None of them can slow down or break scoring.

## 2. Backend layers

| Layer | Folder | Job |
|---|---|---|
| Routes and controllers | `routes/`, `controllers/` | Parse the request, call a service, shape the response. No business rules. |
| Middleware | `middleware/` | JWT auth and roles, zod validation, rate limits, one error format. |
| Services | `services/` | All business logic. |
| Sockets | `sockets/` | `/ws` server, the hub (who watches what) and one `FanSession` per connected fan. |
| Jobs | `jobs/` | `simulatorJob` keeps the demo match live. |
| Models | `models/` | Mongoose schemas. |
| Utils | `utils/` | Event bus, mutex, seedable RNG, serializers, blocklist. |

### Boot order (`server.js`)
database connected, demo match and admin account seeded, one engine per match restored from its last saved ball, bus listeners registered, simulator started, then HTTP and WebSocket begin listening. Fans can never connect to a half-started server.

## 3. The match engine

`MatchEngine` holds one match in memory and is the **only writer** of its balls.

```mermaid
sequenceDiagram
  participant S as Simulator or Admin
  participant E as MatchEngine
  participant R as Scoring rules (pure)
  participant D as MongoDB
  participant B as Event bus
  S->>E: bowl()
  Note over E: Mutex: one ball at a time
  E->>R: generate delivery, apply to state
  R-->>E: next state and facts
  E->>D: insert ball (with next engine state)
  alt insert fails
    E-->>S: error, state and seq unchanged
  else insert ok
    E->>E: update ctx and lastSeq
    E->>B: emit ball
    E->>D: update match cache
  end
```

Decisions worth knowing:

- **Scoring is a pure function** (`scoringService`): `(state, delivery) -> (next state, facts)`. It is unit-tested without a database. Rules covered: wides and no-balls are not legal deliveries, free hit, byes and leg byes, run-out rules, strike rotation, over = 6 legal balls, innings end by all-out, overs or target.
- **Save first, then change memory.** If the database write fails, nothing in memory changed, so there is no hole in `seq`.
- **The next engine state is stored on each ball** (hidden field). After a restart the engine loads the last ball and carries on from exactly that point.
- **A mutex** serialises `bowl()` so the simulator and the admin `/simulate` endpoint cannot interleave.
- **`cycle`** counts how many times the demo match has looped. `seq` never resets across cycles. Each cycle uses the next fixture (four fictional pairs, rotating).
- **Self-healing.** If an insert fails with a duplicate `seq` (another writer touched the same database), the simulator reloads the engine state from the database and continues.

## 4. Data model

| Collection | Key fields | Important index |
|---|---|---|
| `users` | name, email, passwordHash, role (`fan` or `admin`) | unique email |
| `matches` | matchId, title, teams, maxOvers, cached live score | unique matchId |
| `balls` | matchId, `seq`, cycle, innings, over, batter, bowler, runs, extras, wicket, score snapshot, commentary, hidden `engine` state | unique `{matchId, seq}` |
| `predictions` | user, match, cycle, innings, over, bucket, status, points | unique `{user, match, cycle, innings, over}` |
| `chatmessages` | matchId, user, text, createdAt | by match and time |

Balls from old cycles are pruned after a few matches so the database does not grow forever.

## 5. Real-time delivery and reconnect

```mermaid
sequenceDiagram
  participant C as Client
  participant F as FanSession
  participant H as Hub / Bus
  participant D as MongoDB
  C->>F: connect ws ?matchId=demo&since=40
  F->>H: 1. subscribe, park live events in a buffer
  F->>D: 2. read balls with seq > 40 (pages of 500)
  D-->>F: 41 ... 57
  F-->>C: balls 41 to 57
  F->>F: 3. drain buffer, skip seq <= lastSent
  F-->>C: sync_complete
  Note over F,C: 4. live: every new ball is sent as it happens
```

- **Subscribe before replay.** If it were the other way round, a ball bowled during the replay would be lost.
- **`lastSent`** is the duplicate filter: anything with `seq <= lastSent` is dropped.
- **Gap check.** If a live ball arrives with `seq > lastSent + 1`, it is parked and the hole is refilled from the database.
- **`since` ahead of the server** (for example after a database reset) gets `sync_reset`, and the client starts over.
- **Slow clients** have a bounded buffer (`maxBuffer`); a client that falls too far behind is disconnected instead of slowing everyone else.
- **Client side** (`useLiveMatch.js`): load the match, recent balls, chat and leaderboard over REST, then open the socket with `since=lastSeq`. On close, reconnect with exponential backoff (1s up to 10s), always passing the latest `seq`.

Message types on `/ws`: `ball`, `commentary`, `chat`, `leaderboard`, `sync_complete`, `sync_reset`, `error`. The client may send `ping` and gets `pong`.

## 6. Predictions

- A fan predicts the runs in an over: bucket `0-5`, `6-10` or `11+`.
- **An over is locked the moment any delivery of it is bowled** (even a wide). The server checks this before and after inserting, so a prediction racing the first ball cannot sneak in.
- Scoring: exact bucket 10 points, adjacent bucket 3, otherwise 0.
- **Settlement** is triggered by the bus when an over ends. The leaderboard is recomputed and broadcast.
- If an innings ends early (all out or target reached), predictions for the overs that never happen are voided.
- The frontend works out the open over from the latest ball: if the last ball ended an innings, the open over is Over 1 of the next innings or match, otherwise the next over after the last ball.

## 7. Chat and moderation

```
message -> rate limit (5 per 10s per user, sliding window)
        -> local blocklist (English and Hinglish, leetspeak, spaced letters)
        -> Gemini moderation (fail-open if Gemini is unavailable)
        -> save -> broadcast on /ws
```

Abusive text returns HTTP 422 `MESSAGE_REJECTED`. Flooding returns 429 with a `Retry-After` header. The local blocklist runs first so obvious cases never cost an API call, and so moderation still works with no Gemini key.

## 8. AI pipeline

| Feature | Flow | Guardrail |
|---|---|---|
| Commentary | Template line is saved with the ball instantly. A batched Gemini call (one request for many balls) upgrades lines in the background. | A line is kept only if it is one clean sentence and every number in it exists in that ball's facts. Otherwise the template stays. |
| Ask the Match | Facts are computed in code from the balls. Gemini phrases the answer from those facts only, `temperature: 0`. | Answers with any number outside the facts are discarded. Out-of-scope questions are refused. Rule-based answers are the fallback. |
| Moderation | Second stage after the local blocklist. | Fails open, so an AI outage never blocks chat. |

The Gemini client has a **circuit breaker**: after 429 or 5xx responses it stops calling for a while instead of hammering a struggling API. With no key at all, everything still works from templates and rules.

## 9. Frontend structure

```
app/          router, app shell (auth gate), admin-only route
components/   sidebar, bottom nav (mobile), top navbar, page states
features/
  auth/       login and signup, profile, admin login
  home/       dashboard: featured match, recent balls, leaderboard, chat
  live/       Match Centre: score, commentary, prediction, chat, Ask AI
  chat/       full fan chat page
  leaderboard/ ranking page
  ask/        Ask AI page
  admin/      simulate balls, health
lib/          API URL constant, token storage
```

`useLiveMatch(id)` is the single source of live state (match, balls, chat, leaderboard, connection flag). Pages read from it and never open their own sockets for the same data. All requests go through one `api()` helper that turns the backend's error format into an `Error` with a `status`, so a 401 anywhere logs the user out cleanly.

## 10. Failure behaviour

| What fails | What happens |
|---|---|
| Gemini down or slow | Template commentary and rule-based answers. Score unaffected. |
| Database write fails for a ball | That ball is retried on the next tick. No `seq` gap. |
| Duplicate `seq` from a second writer | Engine reloads from the database and continues. |
| Fan's connection drops | Reconnects with backoff and `since`, gets exactly the missed balls. |
| Slow fan | Disconnected once its buffer is full. Others unaffected. |
| Database briefly unreachable | `/api/health` still returns 200 with `status: degraded`, so the host does not restart the process for a blip. |
| Server restarts | Engine resumes from the last saved ball. Fans reconnect and replay. |

## 11. Trade-offs and what changes at scale

| Choice | Why now | What breaks first at 100,000 fans |
|---|---|---|
| One process, in-memory engine and hub | Simple, correct, easy to explain and test | A single Node thread looping over every socket per ball; memory and file-descriptor limits |
| One engine writer per match | Guarantees a clean `seq` | Cannot add a second instance without leader election |
| Per-user rate limiter in memory | No extra infrastructure | Counts are not shared between instances |
| Leaderboard aggregate per over | Cheap at demo scale | Needs a cache and a slower broadcast cadence |

**Path to scale.** Keep the engine as the single writer in its own worker. Publish each ball to Redis pub/sub. Run many stateless WebSocket gateways that subscribe and fan out, serialising each ball once. Add jitter to reconnects and serve old-ball replay from a cache so a restart does not stampede the database. None of this has been load-tested here; the largest test was 50 concurrent fans with a worst delivery latency of 3 ms.
