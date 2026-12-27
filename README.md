# Krikbuzz Live

**Real-time cricket scores, match intelligence and fan engagement.**

A full-stack cricket match centre that brings ball-by-ball updates, interactive analytics, historical replay, AI-assisted insights and a moderated fan community into one responsive application.

Built by **Virat Madupu** for the AccioJob / India AI Full Stack Developer challenge.

[Open the application](https://krikbuzz-live-rust.vercel.app/) · [Backend health](https://krikbuzz-live-backend.go.altare.global/api/health) · [Backend readiness](https://krikbuzz-live-backend.go.altare.global/api/ready)

## Product overview

Krikbuzz Live combines an always-running, server-generated T20 match with real cricket fixtures and results from an external provider. The fictional Coastal Kings and Deccan Hawks match supplies a reproducible ball-by-ball stream, even when no external match is in progress. Real cricket data is kept separate from simulated match history.

Scores are derived from committed delivery events, not AI output. Fans can reconnect, inspect previous deliveries, make free predictions, and explore match facts without interrupting the live stream.

## Product walkthrough and screenshots

The following screenshots are actual application captures. Scores reflect their capture times, so values may differ between screens.

### Dashboard

[Open Dashboard](https://krikbuzz-live-rust.vercel.app/)

Follow the evolving score, innings progress, recent deliveries, run rate and commentary. Open the Match Centre, analytics or next-over predictions directly from the scoreboard.

![Krikbuzz Live Dashboard](https://github.com/virat9999/krikbuzz-live/releases/download/readme-screenshots/dashboard.png)

### Results

[Open Results](https://krikbuzz-live-rust.vercel.app/results)

Browse completed matches, innings totals, winning margins and venues. External cricket results are presented separately from simulated match history.

![Krikbuzz Live Results](https://github.com/virat9999/krikbuzz-live/releases/download/readme-screenshots/results.png)

### Match Analytics

[Open Analytics](https://krikbuzz-live-rust.vercel.app/analytics)

Explore cumulative runs (Worm), runs per over (Manhattan), wickets, boundaries, partnerships and projected scores. The calculations are derived from delivery data.

![Krikbuzz Live Match Analytics](https://github.com/virat9999/krikbuzz-live/releases/download/readme-screenshots/analytics.png)

### Time Machine

[Open Time Machine](https://krikbuzz-live-rust.vercel.app/time-machine)

Jump to a particular delivery and inspect the historical score and innings timeline. Background live updates continue independently while a fan reviews the past.

![Krikbuzz Live Time Machine](https://github.com/virat9999/krikbuzz-live/releases/download/readme-screenshots/time-machine.png)

### Match Pulse

[Open Match Pulse](https://krikbuzz-live-rust.vercel.app/pulse)

Understand short-term momentum using the most recent 12 legal deliveries, scoring rate, wickets, partnerships and runs by completed over.

![Krikbuzz Live Match Pulse](https://github.com/virat9999/krikbuzz-live/releases/download/readme-screenshots/match-pulse.png)

## All 13 product features

| Feature | What it offers |
| --- | --- |
| [Home](https://krikbuzz-live-rust.vercel.app/) | Real-time scoreboard, recent balls, ticker and quick actions |
| [Live Matches](https://krikbuzz-live-rust.vercel.app/live) | Current match discovery with source-aware data |
| [Upcoming](https://krikbuzz-live-rust.vercel.app/upcoming) | Upcoming fixtures when available from the provider |
| [Results](https://krikbuzz-live-rust.vercel.app/results) | Completed scores and match history |
| [Analytics](https://krikbuzz-live-rust.vercel.app/analytics) | Run trends, wickets, partnerships and other match statistics |
| [Smart Catch-Up](https://krikbuzz-live-rust.vercel.app/catch-up) | Review missed events and jump to key deliveries |
| [Time Machine](https://krikbuzz-live-rust.vercel.app/time-machine) | Historical delivery replay with independent live updates |
| [Match Pulse](https://krikbuzz-live-rust.vercel.app/pulse) | Recent scoring patterns, momentum and chase pressure |
| [Ask AI](https://krikbuzz-live-rust.vercel.app/ask) | Evidence-grounded match questions, with voice where supported |
| [Predictions](https://krikbuzz-live-rust.vercel.app/predictions) | Free next-over predictions with server-enforced locking and settlement |
| [Leaderboard](https://krikbuzz-live-rust.vercel.app/leaderboard) | Rankings derived from settled prediction points |
| [Fan Zone](https://krikbuzz-live-rust.vercel.app/fan-zone) | Authenticated, moderated chat with replies, reactions and delivery links |
| [My Profile](https://krikbuzz-live-rust.vercel.app/profile) | Account details, personal statistics and saved preferences |

The [Match Centre](https://krikbuzz-live-rust.vercel.app/match/demo) combines the detailed live feed, scorecard and match interactions. Global search, theme selection, notifications, Data Saver and responsive navigation support the experience across pages.

## System architecture

```mermaid
flowchart TD
    Browser["Browser · React + TypeScript"]
    Vercel["Vercel · Frontend"]
    Proxy["Altare · Nginx"]
    API["Node.js · Express API"]
    Hub["WebSocket hubs"]
    Simulator["T20 simulator"]
    DB[("PostgreSQL · Durable state")]
    Relay["Transactional outbox relay"]
    Redis[("Redis · Pub/Sub")]
    Worker["Commentary / push workers"]
    AI["Groq · AI inference"]
    External["CricAPI · Fixtures and results"]
    Browser -->|REST| Vercel
    Vercel -->|API rewrite| Proxy
    Browser <-->|WSS| Proxy
    Proxy --> API
    Proxy --> Hub
    Simulator -->|Atomic commit| DB
    API <--> DB
    DB --> Relay
    Relay --> Redis
    Redis --> Hub
    DB --> Worker
    Worker <--> AI
    Worker -->|Validated results| DB
    API -->|Chat moderation / Ask AI| AI
    API --> External
```

### How a live delivery reaches the browser

1. The server-side simulator produces a delivery approximately every 2.5 seconds.
2. PostgreSQL commits the delivery, score state, monotonic sequence number and outbox event atomically.
3. The relay publishes the committed event through Redis; WebSocket hubs distribute it to connected clients.
4. The React application updates the shared scoreboard and related views without reloading.
5. On reconnect, the client requests events after its last verified sequence. Ordered replay and deduplication recover missed deliveries before live updates resume.

AI processing runs separately from the authoritative scoring flow. Provider errors do not stop the simulator or invalidate committed scores.

## Technology stack

| Layer | Technologies | Purpose |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite, CSS, SVG | Responsive UI, typed features and interactive charts |
| Backend | Node.js 22, Express, Zod | REST endpoints, validation, auth and domain logic |
| Real-time | WebSocket (WSS), Redis 7, transactional outbox | Live fan-out, inter-process synchronization and replay |
| Database | PostgreSQL 16, Drizzle ORM | Durable match records, user data, predictions, chat and jobs |
| AI | Groq GPT-OSS, provider adapters | Grounded commentary, summaries, questions and moderation |
| Cricket data | CricAPI, server simulation | External fixtures/results and a consistent delivery stream |
| Identity | Google Identity Services, server-managed sessions | Account access and role enforcement |
| Browser capabilities | IndexedDB, service workers, Web Push, Web Speech | Offline snapshots, notification and voice support where available |
| Deployment | Docker, GHCR, Nginx, Altare, Vercel | Containerized persistent backend and independently hosted frontend |
| Quality | GitHub Actions, npm, ESLint, Prettier, Playwright, Lighthouse | Automated checks, browser validation and release verification |

## Engineering highlights

- **Deterministic cricket logic:** legal balls, extras, wickets, innings transitions, run rates and results are calculated consistently on the server. Analytics and replay use the same delivery history.
- **State recovery:** PostgreSQL remains authoritative; Redis distributes events. Ordered WebSocket replay and locally cached verified snapshots support interrupted connections.
- **Predictions:** one permitted pick per fan and over; picks lock when play starts and settle with exact/adjacent/incorrect scores of 10/3/0 points. No wagers or real-money prizes.
- **Grounded AI:** useful match facts are extracted from recorded deliveries, then optionally phrased by a language model. Unsupported questions are refused; commentary is validated before publication.
- **Fan Zone:** moderation combines deterministic checks with a single approved configured model, currently Groq `openai/gpt-oss-20b` in the documented release. Approved messages are persisted and broadcast; rejected or unavailable moderation never publishes unverified content.
- **Quota-aware processing:** durable budgets, batching, visitor-presence prioritization, interactive reserves and backoff control free-tier model usage.
- **Security:** server-enforced roles, signed identity validation, revocable sessions, origin checks, parameterized database queries, runtime schema validation and request limits.
- **Responsive experience:** shared theme tokens, adaptive navigation, accessible controls and an offline snapshot state support desktop and mobile use.

## Core API contracts

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness |
| POST | `/api/auth/signup` | Register a fan account |
| POST | `/api/auth/login` | Authenticate |
| GET | `/api/matches` | Match discovery |
| GET | `/api/matches/:id/balls?since=<seq>` | Ordered delivery history |
| WSS | `/ws?matchId=<id>&since=<seq>` | Replay and live stream |
| POST | `/api/matches/:id/predictions` | Submit a prediction |
| GET | `/api/matches/:id/leaderboard` | Settled standings |
| POST | `/api/matches/:id/chat` | Moderated posting |
| POST | `/api/matches/:id/ask` | Grounded match questions |
| POST | `/api/matches/:id/simulate` | Administrator-only simulation action |

The additional `GET /api/ready` endpoint reports readiness. Browser REST requests use Vercel's API rewrite; secure WebSocket connections go directly to the backend.

## Repository and verification

The TypeScript backend lives in `src/`, the React frontend in `web/`, and verification utilities in `scripts/`. The repository includes automated tests and deployment configuration.

For an existing configured development checkout, run the project's verification suite:

```sh
npm ci
npm run check
```

Use the repository's current environment and database setup requirements for local execution. Server credentials, identity configuration and provider keys belong in private environment configuration, never the public README.

### Recorded release evidence

The following results are from the project's documented release checks on 27 December 2026, not a new benchmark of the current production site.

| Check | Recorded result |
| --- | --- |
| Regression suite at `2ca5db1` | 60/60 tests passed; lint, formatting, types and build clean |
| GitHub Actions | Ubuntu and Windows checks passed |
| Hosted core API contracts | 11/11 previously verified |
| Hosted WebSocket fan-out | 50 clients; 150/150 frames; no reported anomalies |
| Fan Zone activation | 60/60 automated held-out moderation cases; 15/15 hosted checks; 9/9 isolated failure checks |
| Responsive simulation-label regression | 18/18 checks across three viewports and six routes |

The reported WebSocket test measures event delivery and inter-client arrival spread, not absolute commit-to-browser latency. Moderation results describe a bounded automated evaluation, not a guarantee against every abusive message.

## Deployment and operating scope

- **Production frontend:** [krikbuzz-live-rust.vercel.app](https://krikbuzz-live-rust.vercel.app/)
- **Persistent backend:** [krikbuzz-live-backend.go.altare.global](https://krikbuzz-live-backend.go.altare.global/api/health)
- **Hosting:** Vercel frontend and a single Altare container/node running Nginx, PostgreSQL, Redis and supervised Node.js processes.
- **Releases:** GitHub Actions checks, frontend deployments on Vercel and backend container images through GHCR.
- **Cost:** ₹0 additional infrastructure cost reported for the documented free-tier deployment; ongoing availability depends on hosting and provider limits.

The simulator is intentionally distinguished from actual external cricket matches. AI throughput depends on free-tier quotas; chat fails closed when moderation is unavailable. Automated moderation activation was owner-authorized; independent linguistic review was not performed. Google identity, email delivery, physical-device voice/push/install behavior and provider availability depend on their external configuration and device support. The multi-hub backend shares one hosting failure domain.

## Skills demonstrated

Full-stack development · TypeScript · REST API design · relational data modeling and SQL · event-driven systems · WebSocket synchronization · concurrency and idempotency · AI grounding and moderation · quota management · application security · responsive UI and accessibility · offline recovery · automated testing · Docker and CI/CD.

## Author

**Virat Madupu** — [GitHub](https://github.com/virat9999)

[Launch Krikbuzz Live](https://krikbuzz-live-rust.vercel.app/)
