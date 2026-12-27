# Krikbuzz Live

Real-time cricket match centre with AI. Built for the AccioJob India AI Open, Round 2.

Live scores and ball-by-ball commentary, over-by-over predictions with a leaderboard, fan chat with AI moderation, and an "Ask the Match" assistant that answers only from real match data.

| | |
|---|---|
| **Frontend** | https://krikbuzz-live-somya.vercel.app/ |
| **Backend API** | https://krikbuzz-live-n9cq.onrender.com |
| **Health check** | https://krikbuzz-live-n9cq.onrender.com/api/health |

> The backend runs on Render's free tier and sleeps after 15 idle minutes. The first request after a sleep can take about 30 seconds.

## Features

- **Auth and roles.** Signup and login with JWT. Roles are `fan` and `admin`. Admin gets a dashboard to simulate extra balls.
- **Live score.** A demo match (`demo`) bowls one ball every 2.5 seconds and loops forever through four fictional fixtures.
- **Real-time with reconnect replay.** Native WebSocket. A reconnecting fan receives exactly the balls it missed.
- **Predictions and leaderboard.** Predict the runs in the next over (`0-5`, `6-10`, `11+`). Exact hit = 10 points, adjacent bucket = 3. Predictions lock when the over starts.
- **Fan chat.** 5 messages per 10 seconds per user. Abusive messages are rejected with HTTP 422.
- **AI commentary.** Every ball gets an instant template line. Gemini upgrades it in the background.
- **Ask the Match.** Answers only from match data and refuses anything else.

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS 4, React Router 7, lucide-react |
| Backend | Node.js, Express, Mongoose, `ws`, zod, bcryptjs, jsonwebtoken, helmet, cors |
| Database | MongoDB Atlas |
| AI | Google Gemini (REST) |
| Hosting | Vercel (frontend), Render (backend) |

## How it works

### Reconnect without missing a ball
Every ball has a `seq` number that never resets. The client remembers the last `seq` it saw and connects to `/ws?matchId=demo&since=<seq>`. The server (`server/src/sockets/fanSession.js`):

1. subscribes to live events first and parks them in a buffer,
2. replays every ball with `seq > since` from the database in pages,
3. drains the buffer, skipping any ball already sent (`seq <= lastSent`),
4. sends `sync_complete` and goes live.

If a gap is ever detected it is refilled from the database. If the client's `since` is ahead of the server (for example after a database reset), the server sends `sync_reset`.

### The AI cannot invent stats
- Match facts (score, overs, partnership, batter and bowler figures) are computed in code. Gemini only phrases them (`server/src/services/askService.js`).
- A guard throws away any AI answer that contains a number not present in the facts.
- Questions outside the match data (other matches, real players, predictions of who will win) get a refusal.
- Commentary lines are accepted only if every number in them comes from that ball's facts (`commentaryService.js`).
- If Gemini is slow, down or has no key, template commentary and rule-based answers take over. The score never waits for AI.

### Scoring engine
`MatchEngine` keeps one match in memory and saves every ball to MongoDB with its full engine state, so the server resumes from the last ball after a restart. Rules covered: wides and no-balls (not legal deliveries), free hit, byes and leg byes, run-outs, strike rotation, over = 6 legal balls, innings end by all-out, overs or target.

## Project structure

```
krikbuzz-live/
  render.yaml            Render blueprint (optional)
  server/
    src/
      config/            env + demo match fixtures
      controllers/       thin HTTP handlers
      services/          scoring, match engine, predictions, chat, moderation, AI
      sockets/           /ws server, fan sessions, hub
      models/            User, Match, Ball, Prediction, ChatMessage
      middleware/        auth, validation, rate limits, error handler
      jobs/              simulatorJob (the live demo match)
      utils/ validators/ routes/
    tests/               unit + integration
  frontend/
    src/
      app/               router, shell, admin route
      components/        sidebar, bottom nav, top navbar
      features/          auth, home, live, chat, leaderboard, ask, admin
      lib/               constants, auth storage
```

## API

All errors look like `{ "error": { "code", "message", "details?" } }`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | status, database state, live fan count |
| POST | `/api/auth/signup` | `{name, email, password}` returns `{token, user}` |
| POST | `/api/auth/login` | `{email, password}` returns `{token, user}` |
| GET | `/api/auth/me` | Bearer token |
| GET | `/api/matches` | list with live score and upcoming queue |
| GET | `/api/matches/:id` | one match |
| GET | `/api/matches/:id/balls?since=<seq>` | returns `{ balls: [...] }` |
| WS | `/ws?matchId=<id>&since=<seq>` | `ball`, `commentary`, `chat`, `leaderboard`, `sync_complete`, `sync_reset` |
| POST | `/api/matches/:id/predictions` | `{over?, bucket}`; 409 when locked or already predicted |
| GET | `/api/matches/:id/predictions/me` | my predictions |
| GET | `/api/matches/:id/leaderboard` | ranked list |
| GET / POST | `/api/matches/:id/chat` | history / send; 422 abusive, 429 flooding |
| POST | `/api/matches/:id/ask` | `{question}` |
| POST | `/api/matches/:id/simulate` | admin only; bowl extra balls |

## Run locally

Requirements: Node 20+ and a MongoDB database (Atlas free tier works).

**Backend**
```bash
cd server
Add .env     # fill in the values below
npm install
npm run dev               # http://localhost:8000
```

**Frontend**
```bash
cd frontend
echo "VITE_API_URL=http://localhost:8000" > .env
npm install
npm run dev               # http://localhost:5173
```

Use a separate database name for local work (for example `krikbuzz-dev`). Two servers writing to the same database will both try to write the same ball number.

### Environment variables (server)

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB connection string (required) |
| `JWT_SECRET` | secret for signing tokens (required) |
| `PORT` | HTTP port (Render sets it automatically) |
| `CORS_ORIGINS` | allowed origins, comma separated, default `*` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | admin account created on boot |
| `GEMINI_API_KEY` | optional; without it templates and rules are used |
| `BALL_INTERVAL_MS` | default `2500` |
| `DEMO_OVERS` | overs per demo match, default `5` (change only on a fresh database) |

Never commit `.env` files.

## Tests

```bash
cd server
npm test
```

Covers the scoring rules, match engine, reconnect replay, WebSocket delivery, AI guards, moderation and the HTTP layer. One integration suite needs a real MongoDB (`MONGODB_URI_TEST=... npm run test:integration`) and is skipped otherwise.

## Deploy

- **Backend on Render.** Root Directory `server`, Build `npm install`, Start `npm start`, Health Check Path `/api/health`. Add the environment variables above. In Atlas, allow Render's IPs under Network Access.
- **Frontend on Vercel.** Root Directory `frontend`, set `VITE_API_URL` to the Render URL before building. `frontend/vercel.json` rewrites all routes to `index.html` so refreshing a page works.
- To stop the free Render instance from sleeping during evaluation, ping `/api/health` every 5 minutes (for example with UptimeRobot).

## Known limits

- One server process holds the live match in memory and writes its balls. Running two instances against the same database is not supported.
- At very large audiences the single-process WebSocket fan-out is the first thing to break. The fix is stateless WebSocket gateways fed by Redis pub/sub, with the engine as the single writer.
- The demo uses fictional teams and generated deliveries, not real match data.
- The AI number guard catches invented numbers. It cannot catch a wrong claim that contains no numbers, which is why prompts restrict the model to the given facts and Ask falls back to rules.
