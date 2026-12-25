# Krikbuzz Live

## Implementation status

The default server runs a single PGlite database, an Express API and a native WebSocket hub on loopback. The React application reads a snapshot before connecting. On reconnect it replays from its last contiguous cursor. A separate frozen view supports replay while live updates continue. IndexedDB stores the score and cursor together. The service worker caches a versioned list of public assets. Server-side history is required for full replay. After a restore, an authoritative snapshot can replace an ahead-of-server cursor if that observed cursor still matches the IndexedDB record. Older chat pages use exclusive message IDs and preserve the visible reading position.

The SQL files in sql/ cover users, matches, balls, outbox, commentary, predictions, chat, summaries, push delivery and request limits. A ball stores the game and innings identifiers and compact post-delivery totals. The match row holds the latest complete reducer state. Separate match cycle, team and player tables remain planned. Batters and bowlers currently use stable order indexes.

The optional pg adapter moves the automatic writer to a separate simulator process. A dedicated session acquires the advisory lock. Admin operations still serialize against the match row. The migration entry point uses Drizzle to execute the ordered repository SQL in one transaction. The embedded and Drizzle migration paths require a matching ordered prefix of file checksums. Legacy local databases establish their first checksums when upgraded. This cannot detect prior file edits. The Redis relay publishes a hint after commit. Each hub periodically checks the database even without a hint. Hubs share in-flight reads only when both cursor bounds match. An Ubuntu integration test uses two subscriber processes and native Redis. It checks subscriber hints separately from socket output because database polling can mask a broken subscription.

Request limits use database time and transactional rows so an outage of the notification bus does not reset them. Login and Ask keys are keyed digests. Chat attempts use the authenticated user id. AI inference is optional and separate from score transactions. An operator CLI reads job counts and recent storage latency in one SQL statement. No public metrics endpoint exposes the queue. The local model adapter caps metadata at 2 MiB and chat responses at 64 KiB. It rejects explicit truncation. Standard Ask commands execute directly. Eligible paraphrases can use a local model to select an intent that must agree with the recognized topic. The server supplies all facts. Stored highlights and commentary use delivery evidence and schema checks. Push subscriptions are encrypted and restricted to supported endpoints. The worker prunes up to 256 expired delivery records per poll and checks the subscription revision before removing a rejected endpoint. Notification claims favor avoiding duplicates over retrying an ambiguous send.

The production diagram and remaining target design below describe intended deployment. An isolated Windows PostgreSQL test exercised the actual migration entry point, a restricted runtime role, competing writers and two API processes after restoring a stopped cluster. Local CPU inference has been exercised on synthetic match data. Hosted services and push delivery remain unverified. See [verification notes](TESTING.md) and [setup](README.md).

## Browser presentation and transport

Live and Match keep the full scoreboard above the content. Predict, Chat and Ask retain a compact score and chase context while giving the workflow the main column. The recent-delivery section combines replay controls, latest commentary and batter figures. The replay cursor still pins the displayed score and evidence.

Ask keeps up to ten answers in component memory with their original sequence and evidence. Leaving the view clears this history. The timeline requests commentary for up to 32 visible delivery IDs at once and joins by sequence. Data Saver skips these batch requests. The original single-delivery route remains available.

One React tree owns the live connection across all layouts. The Match scorecard combines the current or frozen reducer state with batter indexes from the same innings. When history is incomplete, the browser omits boundary counts. The five destinations share one navigation control and use a self-hosted Inter Variable font. The build produces Brotli and gzip variants for JavaScript and CSS. Express negotiates these public assets using Accept-Encoding. The worker caches the normal URLs. API responses remain outside the asset cache.

## Target design

A fan who returns after a tunnel should see the current score, how it changed and which deliveries mattered. The live view, replay, catch-up and answers share one ordered record of play. A slow commentary request must never delay a delivery.

## System boundaries

```mermaid
flowchart TD
    App["React PWA"] <--> Edge["HTTPS and WSS reverse proxy"]
    App <--> Cache[("IndexedDB")]
    Edge <--> A["HTTP and WebSocket A"]
    Edge <--> B["HTTP and WebSocket B"]
    A <--> DB[("PostgreSQL")]
    B <--> DB
    Sim["Active simulator"] --> DB
    DB --> Relay["Outbox relay"]
    Relay --> Bus["Redis Pub/Sub"]
    Bus --> A
    Bus --> B
    DB <--> Worker["Commentary, summary and push jobs"]
    Worker <--> Model["LLM provider"]
    A --> Service["Match questions and moderation"]
    B --> Service
    Service <--> Model
```

One TypeScript codebase with explicit modules for identity, cricket, predictions, chat, live transport and AI. React, Vite, Tailwind and local SVGs on the client. Node.js, Express, native WebSocket protocol via ws, Zod and Drizzle migrations on the server. PostgreSQL owns durable state. Redis handles small notifications. PostgreSQL currently owns the shared rate limits. Separate process entry points for the simulator, relay and workers keep slow services off the score path. Start with one API instance and prove replay before running two. Avoid independent microservices for tightly coupled writes.

## Data and invariants

| Relation | Important keys and constraints |
| --- | --- |
| users | id, unique normalized email, display name, password hash, constrained role, token version |
| matches | stable id demo, last_seq, current_cycle, current innings, next_due_at and current snapshot |
| match_cycles | match_id and cycle number, distinct game id, teams, format, result and timestamps |
| teams, players | stable identifiers, fictional names, batting order, team membership |
| innings | game id and innings number, legal balls, runs, wickets, target, striker, non-striker, bowler and status |
| balls | primary key (match_id,seq), game, innings, over, delivery ordinal, legal count, batter, bowler, runs off bat, typed extras, dismissal, timestamp and compact post-ball totals |
| predictions | unique (user_id,game_id,innings,over), bucket, state, awarded points and settled sequence |
| chat_messages | id, match, game, author, optional ball and reply, approved body, server time |
| outbox | unique event key, kind, entity, committed sequence, publish status and attempts |
| commentary_jobs, commentary | unique (match_id,seq), input version, attempts, available_at, lease, text and validation state |
| innings_summaries | unique game and innings, evidence sequences and validated highlights |
| push_subscriptions, deliveries | owner and endpoint, consent, encrypted subscription material and unique subscription/event pair |

Index balls by game, innings and seq. Index chat by match and descending id, predictions by settlement key and outstanding jobs by due time. Enforce foreign keys, nonnegative counts and valid enum values. Use server UTC times. Keep seq a safe JSON integer. Never identify a delivery solely by its overs label. Retain full replay through evaluation. Measure actual row and index growth before selecting retention. Avoid storing an entire scorecard on every ball.

## One delivery

1. Elect one simulator using a dedicated PostgreSQL advisory lock connection. Stop on connection loss. A transaction locks the match row, checks due time and game version, and rejects duplicate work. Admin triggers use the same transaction and idempotency protections. No timer per viewer.
2. Run a pure reducer over the previous state and a validated event. Assign last_seq + 1 inside the transaction so rollback leaves no artificial gap. Update the snapshot, persist the event, settle any completed over and enqueue the outbox and commentary work atomically. Commit before broadcasting.
3. Wake the relay after commit, with a short bounded poll for missed wakeups. Publish small ordered events per match. Mark published only after success. A crash after publication can cause a repeat. Consumers ignore old sequences. Wakeups are hints. On Redis failure each API tails committed rows by cursor until caught up. Reconcile high-water marks periodically even if no later event reveals a gap.
4. Commentary is a separate update keyed by match and seq. It never increments the score cursor. Keep secondary message types distinct. Clients may refetch chat, commentary and standings after reconnect. Limit slow socket buffers and disconnect overloaded peers with a recoverable reason.

## Rules of play

Use a seeded generator for repeatable tests and continuous fictional T20 games in demo. Support dots, singles, twos, threes, fours, sixes, wickets, wides and no-balls. Store bat runs, extras and completed running separately. Wides and no-balls score extras without advancing the legal count. A penalty run alone never changes strike. Track free hits and valid dismissals or restrict simulation to legal supported cases. Rotate on odd completed runs and at over end. Keep individual batter and bowler totals reconciled. Enforce bowler rotation and format limits. Document any simplified rules.

Overs equal floor(legal/6) followed by a dot and legal modulo 6. Rate equals 6 × runs / legal, with an empty display at zero. At 85 after 10.3 overs show 8.10. Handle a wicket on ball six, the tenth wicket, a target reached on a wide, a tie, innings limits and zero remaining balls. End a chase immediately on reaching first-innings total + 1. Rollover changes game id and keeps demo seq increasing. Preserve the final score and highlights.

Number overs 1–20 for predictions and explicitly expose the open over. Serialize prediction acceptance against the same match row as the first delivery. Reject a late or duplicate pick with 409. The first delivery closes the market even if it is a wide. Carry an optional game id in the UI to reject stale requests. Only completed overs count. Proposed policy for shortened play is to void unfinished or unplayed picks and exclude them from accuracy. Document this assumption. Award 10/3/0 by bucket index distance, settling only pending rows once. Derive rankings from settled rows, share ranks on equal points and use stable ordering. Resync after reconnect.

## Replay without a race

Register a connection in buffering mode before reading the committed high-water mark H. Stream indexed rows where since < seq <= H in ascending order using bounded internal batches. Merge buffered events above H by sequence, filling any gap from storage. Switch to live delivery without an asynchronous gap. Bound the queue and repeat from the last confirmed cursor on overflow. Validate match scope, since=0, absent, invalid and future cursors. Provide a snapshot endpoint with its own consistent seq for first visits. Never make a first-time visitor download weeks of history. Keep the required REST replay complete using streamed JSON when large.

Persist the score snapshot and last contiguous seq in one IndexedDB transaction. Ignore duplicates. On a gap, buffer later messages and replay from the previous cursor. Use ping/pong, jittered bounded exponential reconnect, online and app-resume checks. After sleep, show the last known timestamp until synchronized. Freeze replay selection independently of the live cursor. Group missed plays by game and innings. Never subtract totals across resets. Resume after browser crash, server restart and Redis loss. No silent data loss.

## AI and cost controls

At 2.5 seconds per delivery there are 34,560 events per day and 1,451,520 over 42 days. Eight per batch would still require 4,320 calls a day before chat or questions. Test token and request quotas, measured latency, storage growth and queue age before launch. Interactive chat subscriptions do not establish API capacity. Use only a verified free provider configuration, with billing disabled or hard provider-side caps. If the budget fails, report the gap. Do not represent placeholder text as AI commentary.

- Generate one short line per seq using only that ball’s permitted fields. For batching, isolate each record by id, cap wait time and validate every output against its own input. Reject invented shots, names, figures, swapped or missing ids. Retry missing rows with bounded backoff, leases and idempotent writes. Show factual pending text until the validated line arrives. Track backlog and alert on sustained failure.
- Questions go through a constrained intent schema. Execute allowlisted parameterized queries at a pinned game and seq. Format numbers from typed results and link evidence. No model-generated SQL, tool execution from user text or guessed totals. Distinguish historical facts, estimates and hypothetical scores. Clarify ambiguous input. Refuse unsupported requests. Never expose secrets or private messages to the model.
- Rate-limit before moderation. Combine deterministic filters with actual LLM classification. Use multilingual tests including Hindi and Telugu transliteration, normalize Unicode and keep display names safe. Never publish unchecked messages. On provider outage return a retryable service error. Persist only approved content. Summaries cite the final innings snapshot. Deduplicate push notifications and respect revoked subscriptions.

## Security and delivery

Hash passwords with Argon2id, tune cost on the host, use generic login errors and throttle by identity and IP. Default signups to fan. Never accept a role from registration. Validate short-lived bearer tokens, algorithm, signature, issuer, audience and expiry. Check current roles server-side for privileged actions. Keep access tokens in memory. If refresh cookies are used, rotate and revoke them, require Secure, HttpOnly and SameSite attributes and protect cookie-authenticated mutations against CSRF. Never put credentials in URLs.

Serve same-origin HTTPS/WSS. Restrict CORS, validate browser socket origins and allow the public read-only evaluator protocol without private data. Authenticate mutations via HTTP. Apply input lengths, body limits, connection budgets, heartbeat and safe rendering. Avoid raw HTML. Restrict push endpoints against server-side request abuse. Use CSP, secure headers, least-privilege database roles and redacted logs. Keep keys server-side. No privileged credentials in public test accounts. Cache only the app shell, versioned assets and public score snapshots. Never cache protected responses or replay stale offline predictions. Clear personal state on logout.

Package with Docker Compose, a TLS reverse proxy and versioned migrations. Evaluate Oracle Always Free capacity in a nearby region early. Two processes on one free VM test fan-out but share a failure domain. Confirm storage, quota, public HTTPS, free address, backups, restore and restart behaviour. Free capacity and uptime through 31 January are unproven. No paid provisioning. Monitor simulator interval, oldest job, database latency, reconnect gaps, active sockets and delivery delay without recording personal content.

At 100,000 fans, measure egress, open descriptors, slow consumers, serialization cost and reconnect bursts first. Serialize events once per room, use bounded queues, shard hubs, stagger retries and serve consistent snapshots. Keep one fenced writer per match. Scale reads and add redundant infrastructure only after measuring. A 100-client test cannot establish capacity for 100,000.


## Session, recovery and notification boundaries

The server rechecks role and token version on protected operations. Account-wide revocation conditionally increments the authenticated version. A stale token cannot revoke a newer version. Requests with cross-site fetch metadata are refused for writes in addition to Host and Origin validation.

The browser stores the save time with the score. On resume a previously connected view waits for another verified delivery before indicating synchronization. The shell version covers the manifest, SVG and both PNG sizes. An offline cached score cannot authorize predictions.

Migration 0012 adds a per-delivery attempt count and eligibility time. An explicit HTTP 503 without a provider retry directive permits a single delayed attempt while the subscription revision matches and time remains. Other failures are terminal for that delivery. An ambiguous network outcome or worker crash can lose a notification. No device delivery guarantee is implied.

Production chat requires both a configured model and matching KRIK_REVIEWED_CHAT_MODEL approval. The same decision controls the posting capability and classifier availability. Read access and commentary remain independent. The comparison checks the configured name only. See README.md for model review steps.

The browser build checks the configured output and permits only the expected shell, launcher icons, hashed bundles and font. The deployment smoke checks that private files and server code are inaccessible. These checks describe the local candidate. Existing deployments must be verified separately. Moderation applies targeted Unicode-aware rejection rules before model inference. Passing those rules alone never authorizes a post.

## Product upgrade architecture (local branch `codex/product-upgrade`)

- **Browser accounts & Google Sign-In (`sql/0013_accounts.sql`, `src/accounts.ts`)**: HttpOnly/SameSite=Lax session cookies (`krik_session`) stored hashed in `browser_sessions` alongside existing bearer JWT compatibility. Origin/CSRF verification applies to unsafe browser requests. Google ID tokens are verified server-side (`jose` RS256, issuer, audience, expiry, `iat`, `email_verified`, single-use `krik_nonce` cookie challenge). Accounts match strictly by stable `google_subject` with no automatic email linking. Single-use expiring `identity_actions` tokens back email verification and password reset (which increments `token_version` and clears active browser sessions). CSP allows Google GSI origins only when `GOOGLE_CLIENT_ID` is configured.
- **Preferences, results & provider cache (`sql/0014_platform.sql`, `src/provider.ts`, `src/analytics.ts`)**: Authenticated theme and notification preferences persist in `user_preferences`. Completed simulated games persist atomically into `match_results` on 2nd-innings completion. `createProviderAdapter` centralizes server-side CricAPI polling with Zod validation, quota-aware DB caching (`provider_cache`), exponential backoff, and explicit data-source labels (`live_provider`, `delayed_provider`, `simulated`, `offline_cache`, `unavailable`). When `CRICAPI_KEY` is unset, external fixture routes return empty lists and `unavailable` rather than inventing fixtures. `computeAnalytics` calculates worm, manhattan, boundary, partnership, projected score, chase pressure, momentum, and qualified 2nd-innings logistic win probability strictly from stored deliveries.
- **13-destination shell, 5-theme system & notifications (`web/`)**: Exact 13 locked destinations grouped under Match Centre, Smart Experience, Community, and Account, plus contextual `/match/demo` (6 tabs), `/login`, `/register`, `/forgot-password`, `/#reset=`, and `/#verify=`. Express and Vercel rewrite only approved client routes to `index.html`, keeping private paths returning `404`. `web/public/theme.js` applies the saved theme before first paint (CSP-safe, zero inline script) across the 5 locked themes (`midnight-teal`, `arctic-blue`, `royal-amethyst`, `solar-amber`, `pearl-light`). Verified single-step live notifications deduplicate by delivery key, suppress replay/reconnect bursts, and respect per-category and sound preferences.
