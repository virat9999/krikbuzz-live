# Private work log • Krikbuzz Live

State: RUNNING
Checkpoint: 25
Next: Fan predictions
Owner: Virat
Last verified: See latest entry below.

Keep the first State, Checkpoint and Next lines unique. The runner reads them. For a new increment set RUNNING and write its objective before edits. After meaningful verified progress increase Checkpoint by one, update Next and set READY. Use BLOCKED with a precise reason if no independent work remains. Use DONE only after the release checks pass and the owner has reviewed any deferred optional work. Update the lines in place. A checkpoint is smaller than a stage. Record partial work before risky changes. Never log credentials.

## Competition calendar • IST

The brief opened 21 Dec 2026 at 00:00. Create a fresh public repo after unlock. Dashboard shows 27 Dec 23:59, while the public rules previously showed 26 Dec 23:59. Recheck the signed-in portal. Target submission by 26 Dec 18:00. Keep the app working independently through 31 Jan 2027. Work solo, preserve genuine development history across five days and explain every line. No published daily commit minimum was verified. Leave dates and authorship intact. Do not publish this log. README should document real AI use and observable engineering changes.

## Planned sequence

Each box stays open until evidence exists. Work on the earliest feasible item. If quota or time is short, protect the contract, data integrity, accessible UI and verified bonus paths first. Leave explicit deferrals for review.

21 Dec • foundation
- [ ] S01 Confirm private exclusions, inspect tools and establish strict TS, lockfile, health route, test and CI. Check free VM availability, WSS support and actual provider quota immediately. Record unresolved credentials privately.
- [ ] S02 Build the Midnight Teal responsive shell with labelled fixture data. Inspect both themes at phone and desktop widths. Test keyboard, contrast, navigation and reflow before wiring the full interface.
- [ ] S03 Add schema, clean migration, seed, role checks and auth tests. Verify least-privilege setup. Prepare deployment and an early smoke test when authorized.

22 Dec • live path
- [ ] S04 Test pure scoring, strike, extras, termination, rollover and replay invariants with deterministic fixtures.
- [ ] S05 Persist demo deliveries, snapshots and outbox. Test restart, concurrent writer exclusion, timing and admin-only simulation.
- [ ] S06 Connect UI to snapshot and native WebSocket. Test ordered replay during writes, duplicate handling and 50 clients early.

23 Dec • interaction
- [ ] S07 Implement transactional predictions, settlement, rankings and race tests including a wide as the first delivery.
- [ ] S08 Add chat, shared rolling limit, AI moderation and outage tests. Confirm isolation across matches.
- [ ] S09 Implement Smart Catch-Up, offline cursor recovery, Time Machine and diagnostics. Test 30 seconds offline, zero missed events, many missed overs and game rollover.

24 Dec • intelligence
- [ ] S10 Add commentary queue, validation, latency monitoring, retries and provider budget measurement. Verify every delivery receives a real line.
- [ ] S11 Add grounded Ask, linked evidence, refusals, what-if tests, Match Pulse and three-highlight innings summary.
- [ ] S12 Run every required endpoint against a real test database and the hosted candidate. Close mandatory gaps before extras.

25 Dec • bonuses and polish
- [ ] S13 Verify offline PWA reopening, Data Saver, voice input and real wicket push on a supported device. Test permissions, stale assets and fallback.
- [ ] S14 Run two hubs with Redis and one simulator. Prove cross-instance delivery, Redis outage recovery, shared limits and graceful restarts.
- [ ] S15 Finish community predictions, streaks, reactions and delivery-linked chat. Check reduced motion, screen reader basics, bundle sizes, mobile performance and incognito behaviour.

26 Dec • release
- [ ] S16 Clean install and migration, CI, dependency and secret checks including Git history, backup restore, production health, quota headroom and sustained simulator run.
- [ ] S17 Execute the release matrix below. Write README.md, .env.example, TESTING.md and update ARCHITECTURE.md from actual results. Document any unmet goal.
- [ ] S18 Review the public diff and deployed version, rehearse walkthrough, prepare the three-line summary and leave submission to Virat. Links lock after submission. Never tick the ownership declaration for the participant.

## Release matrix

Record command, release revision, environment, date, expected and observed result, and evidence path for each run. Separate local, simulated and deployed evidence. Never load-test third-party services. Use the owner’s deployment with permission.

- Contract. All 11 interfaces with valid and invalid payloads, non-admin denial, unknown match, malformed cursor, zero cursor, out-of-range cursor, unauthorized requests and guest browsing.
- Delivery. Compare each of 50 clients with the authoritative sequence list over a sustained window. Measure commit-to-client receipt with synchronized clocks and report timing uncertainty, sample count, p50, p95, p99, max, missing, late, duplicate and out-of-order totals. Separate reconnect backlog time from live latency. Test 100 clients as a separate stretch run. Include a slow reader and server restart.
- Integrity. Simultaneous prediction attempts, lock boundary, scoring exactly once, duplicate event, wrong-game write, all-out, chase on extras, tied scores, interrupted delivery, offline recovery, chat burst across servers and invalid role claims.
- AI. Empty data, unsupported question, malicious text, tied top scorers, mixed-up batch ids, grounded citations, slow and unavailable providers, rejected abuse, false positives and recovery after throttling.
- Product. Incognito without secrets, Android and desktop, both themes, offline reopen, font zoom, keyboard, screen reader, loading, empty, error and permissions. Confirm no false Live indicator or fake evidence.
- Documentation. README includes setup from a clean clone, scripts, environment names, safe test logins, feature status, AI usage log, known issues and live link. Architecture covers diagram, data, decisions and limitations. Keep private planning material out of history.

## Handoff entry format

Date and stage / objective / changed files / checks run and actual results / unresolved issue / decision and reason / next smallest action. Add a short walkthrough question and answer for each major change. Keep the last entry sufficient for another editor to resume.

## Walkthrough

The dashboard assigns 50% to project and 50% to walkthrough. Prepare before submission for one camera-and-microphone attempt of about 15–20 minutes. Trace a delivery from commit to fan, reconnect during replay, explain the prediction race, show why AI cannot invent scores, demonstrate a failure you repaired and explain the first likely bottleneck at 100,000 fans. Rehearse from real code. Prepare three clear lines under 600 characters covering what works, how it works and the next improvement. Never claim untested features.

## 21 Dec 2026 | S01 preflight
Confirm isolated Git root and private exclusions before code. Acceptance requires node ../run-krikbuzz.mjs --check to succeed, git rev-parse --show-toplevel to resolve here and git status --short --ignored to show all three local documents ignored.
Changed PROGRESS.md only. Get-ChildItem -Force -Name showed four planning files. git status --short and git rev-parse --show-toplevel found no repo or parent. Both setup attempts failed at git init -b main with .git permission denied. No application or prior results. node -v v22.13.0, npm.cmd -v 11.5.2, git --version 2.43.0.windows.1. npm.cmd view express version --fetch-retries=0 --fetch-timeout=4000 failed ENOTFOUND. npm.cmd cache ls --cache C:/Users/VIRAT/AppData/Local/npm-cache showed some cached dependencies. Offline install untested. Docker, psql, redis-server and oci absent from PATH. Oracle home-region capacity is dynamic and nginx supports WebSocket upgrade forwarding. Actual VM capacity, WSS and capped model quota unverified. No account changes.
Why stop here? The required local exclusions protect private files before code creation. Verify with git check-ignore -v AGENTS.md PROGRESS.md REQUIREMENTS.md .env .env.local after setup.

21 Dec | git rev-parse --show-toplevel, git status --short --ignored and git check-ignore -v AGENTS.md PROGRESS.md REQUIREMENTS.md .env .env.local passed after owner setup. Require exact health JSON and JSON 404 over HTTP.

21 Dec S01 | src, package*.json, tsconfig.json, eslint.config.js, .github/workflows/check.yml, README.md and ARCHITECTURE.md. npm run check passed strict build, 1 HTTP test, lint and format. Why separate app? Tests bind an ephemeral port without starting production. Used npm Arborist offline with cached metadata and integrity checks after npm install missed cache. Clean CI install, cloud and provider remain unverified.

S02 | Require isolated preview, no false live status, theme switching and five destinations with responsive layout.

S02 web/* package*.json | npm run check passed after ESM PostCSS fix. Vite gzip JS 62.39 KB. Edge --headless --virtual-time-budget=10000 --dump-dom file:///E:/Krikbuzz-Live/dist/frames.html with dist/probe.js (set widths array to 320,360,390,768,1024,1440) passed focus/click selection and horizontal overflow checks in both theme selections. Inspected dist/phone.png 360 dark and desktop.png 1440 light. Why separate fixture? Prevent sample scores entering live transport. Static Inter pending Variable. Physical keyboard, AA audit and device tests open.

S03 | Verify SQL on a fresh PostgreSQL-compatible test engine. Reject forged signup roles and duplicate email. Drizzle, Argon2 and native PostgreSQL unavailable here.

S03 sql/0001_core.sql src/identity.ts src/schema.test.ts package*.json | node_modules/.bin/tsc.cmd, node --test dist/*.test.js and node_modules/.bin/eslint.cmd src. 3 tests passed including embedded SQL 23505/23514. Why reject role? Public input cannot assign privilege. No auth endpoints, token or password verification yet. Native DB and Drizzle remain open.

S04 | Verify seeded games, free hit, wide chase, last wicket, score reconciliation, legal count and rollover.

S04 src/cricket.ts and test | node_modules/.bin/tsc.cmd, node --test dist/*.test.js (6 passed), node_modules/.bin/eslint.cmd src. 3000 seeded events reconciled. Why separate next? Preserve final ball before switching innings. Only penalty extras and bowled dismissals simulated. No timing evidence.

S05 | Test one commit under simultaneous attempts with matching sequence. Roll back if queue insertion fails. Require complete replay after reopening embedded database.

S05 sql/0002_play.sql src/database.ts src/store* | node_modules/.bin/tsc.cmd, node --test dist/*.test.js (7 passed), node_modules/.bin/eslint.cmd src. Queue check failure rolled back score and replay. Reopen preserved [1,2]. Why expected seq? Reject stale timers after lock. Single embedded instance only. Advisory lock and admin pending.

S06 | HTTP and WS guest replay, invalid cursors, no viewer timer and 50 local readers. No live deployment.

S06 .gitignore src/app.ts server.ts live* | node_modules/.bin/tsc.cmd and node --test dist/*.test.js 8 passed. node_modules/.bin/eslint.cmd src passed after forwarding broken streams. Why single drain? No race switching from replay to live. 50 localhost sockets got [1,2,3], reconnect [2,3]. No latency claims. UI still fixture.

S06 | Wire snapshot and one socket, no sample facts in served page. Verify local startup, UI state transitions and fixture separation.

S06 web/main.tsx useGame.ts index.html tsconfig.json src/server.ts cricket.ts store.ts ARCHITECTURE.md | npm run check passed 8 tests. JS gzip 85169 bytes. node dist/watch.mjs Edge observed seq 3 connected after snapshot, desktop dist/watch.png. Shared reducer detects inconsistent updates. Initial recent history not backfilled yet. Phone recheck pending.

S07 | Verify bucket boundaries, duplicate and stale requests, lock on wide, atomic settlement, rollback and ranking with embedded DB. No mock login.

S07 src/predictions*,app.ts,store.ts,database.ts sql/0003_predictions.sql | node_modules/.bin/tsc.cmd, node --test dist/*.test.js 10 passed, node_modules/.bin/eslint.cmd src. Wide locks, 6 legal balls settle, forced rollback and retry passed. Same transaction avoids double points. HTTP submit and broadcasts open.

S03 | Found cached noble hashes and jose. Verify signup login, duplicate, malicious role, invalid and expired token, fan/admin access.

S03 recovery src/auth* routes.ts app.ts package*.json | node_modules/.bin/tsc.cmd, node_modules/.bin/eslint.cmd src, node --test dist/auth.test.js passed after full Date mock replaced ineffective Date.now override. Initial suite 10/11 before fix. Why per-process random secret? Local only, logout on restart. Production needs managed shared key and shared limits.

S08 | Shared SQL rolling limit, moderation fail closed and persistence before fan-out. Test sixth attempt, provider failure and Unicode controls with isolated test double.

S08 src/chat* routes.ts database.ts live.ts web/useGame.ts sql/0004_chat.sql | node_modules/.bin/tsc.cmd, node --test dist/*.test.js 12 passed, node_modules/.bin/eslint.cmd src. SQL rolling limit before classifier. Only test double approves. HTTP chat fail closed 503. Provider, cross-process Redis and chat broadcast pending. Added settlement broadcast, not verified yet.

S09 | Persist contiguous score with sequence, group missed deliveries by game and innings, freeze replay without losing new events. Verify no card on first visit and group totals.

S09 src/history.ts catchup* app.ts store.test.ts web/main.tsx storage.ts style.css useGame.ts. npm run check build lint and 13 tests passed, format failed then node_modules/.bin/prettier.cmd --write web/useGame.ts and --check src web passed. node dist/replay.mjs Edge: froze #1 with one newer, returned at #3. Why independent frozen view? Socket stays current. Long disconnect and Android unverified.

S10 cannot verify free provider. No outbound jobs. S11 | pinned questions with evidence, empty game, unsupported prompts and what-if. Integrate fan login and predictions next.

S11 src/ask* routes.ts web/Ask.tsx main.tsx | node_modules/.bin/tsc.cmd, node --test dist/ask.test.js, node_modules/.bin/tsc.cmd -p web, node_modules/.bin/eslint.cmd src web after fixing widened fixture outcome. Typed allowlist prevents queries from becoming SQL. No model, restricted wording. Browser retest pending.

S12 | Wire profile, fan picks, current standings and guest Ask. Test contract, latency sample and browser controls. Guard against repeated bad cache.

S12 src/auth.test.ts live.test.ts web/Fan.tsx main.tsx style.css useGame.ts | npm run check passed 14 tests, gzip 92.62 kB. node dist/ui.mjs in isolated Edge profile confirmed pending fan pick, top scorer and replay #3. Why memory only? Credentials disappear on reload. All interfaces exercised locally but chat fails closed. Hosted tests unavailable.

S13 | Cache only built public files, never mutations. Support editable speech initiated by user and data saver. Wicket push blocked without verified HTTPS target and credentials.

21 Dec 2026 | Rechecked exclusions and Git root. npm run check passed all 14 tests after interruption. Verify real persisted state on second Edge launch with app and API unavailable. Current shell and editable voice input are present. No Redis, Ollama or PostgreSQL listener. npm registry ENOTFOUND.

21 Dec 2026 | S13 scripts/offline.mjs scripts/worker.js scripts/shell.mjs web/public web/Voice.tsx web/Ask.tsx web/main.tsx web/useGame.ts package.json. npm run check 14 passed, node_modules/.bin/eslint.cmd scripts/offline.mjs and node scripts/offline.mjs passed. Edge reopened cached 1/0 at 0.3 offline with server paths returning 503, no API cache. Real-time second launch avoids virtual-clock race. Android, microphone, push unverified. Dist evidence online.png offline.png.

21 Dec 2026 | Require dedicated transaction connection, rollback, no fallback on config errors, explicit migration command and fenced simulator. Verify with test DB when available.

21 Dec 2026 | src/db.ts postgres* simulator.ts server.ts app.ts live.ts routes.ts auth.ts chat.ts history.ts predictions.ts store.ts package*.json. node_modules/.bin/tsc.cmd, node --test dist/postgres.test.js (2 pass), node_modules/.bin/eslint.cmd src. pg 8.16.3 from cache. Same-session lock and writes prevent detached writer. No native DB lock proof. Explicit migration next.

21 Dec 2026 | Separate privileged migration from runtime. Verify journal corresponds to SQL, embedded clean install and repeat migration. No real Drizzle dependency cached.

21 Dec 2026 | scripts/migrate.mjs src/migrations.ts database.ts package.json. node --check scripts/migrate.mjs, node_modules/.bin/tsc.cmd, node --test dist/store.test.js and node_modules/.bin/eslint.cmd scripts passed. Share ordered SQL to prevent schema drift. Drizzle package unavailable, script not executed. Must install and lock dependency before production.

21 Dec 2026 | Integrate local-only model with structured validation and fail closed on timeout, remote model, invalid response or prompt injection. Test through isolated transport fixture.

21 Dec 2026 | src/model* chat.ts routes.ts. node_modules/.bin/tsc.cmd, node --test dist/model.test.js dist/chat.test.js dist/auth.test.js (3 passed), node_modules/.bin/eslint.cmd src. Opt-in localhost GGUF, no redirects or cloud models. Test double only. No running Ollama for inference.

21 Dec 2026 | Require id-bound model output, exact factual grammar, lease recovery, no blocked delivery, and rejection of stale or fabricated lines.

21 Dec 2026 | sql/0005_commentary.sql src/migrations.ts commentary* worker.ts server.ts app.ts package.json. node_modules/.bin/tsc.cmd, node --test dist/commentary.test.js and node_modules/.bin/eslint.cmd src passed. Lease releases DB before inference, stale result rejected while next ball committed. Model constrained to verified phrasing options. No real inference or throughput measurement.

21 Dec 2026 | Display stored lines only for matching sequence. Show approved history and deliver approved chat over match socket, with clear unavailable state. No synthetic activity.

21 Dec 2026 | Acceptance: history excludes rejected bodies, only approved messages broadcast after commit, stale commentary never replaces a newer ball.

21 Dec 2026 | src/chat* live.ts app.ts web/Community.tsx main.tsx useGame.ts style.css scripts/offline.mjs. npm run build, node --test dist/chat.test.js, node_modules/.bin/eslint.cmd src, node scripts/offline.mjs passed. Fixture classifier approved one message; socket matched history. Desktop 1280 and phone 360 fit and showed posting paused. Committed history is the relay source. Live moderation quality unknown.

21 Dec 2026 | Validate trusted origin, same-origin headers, production key requirement, readiness, socket heartbeat, bounded requests and fan-out. Reject spoofed Origins.

21 Dec 2026 | src/security* auth.ts live* app* routes.ts. node_modules/.bin/tsc.cmd, node --test dist/security.test.js dist/app.test.js dist/live.test.js and node_modules/.bin/eslint.cmd src passed. Browser origins restricted, API no-store, CSP, socket heartbeat, readiness and shared signing key guard. Keep health independent of readiness. HTTPS proxy not tested.

21 Dec 2026 | Use Redis only as wakeup. Verify ordered outbox, failure before acknowledgement, identical streams from two hubs sharing embedded data and continued receipt without notifications. Actual Redis unavailable.

21 Dec 2026 | src/live.ts server.ts relay* migrations.ts sql/0006_outbox.sql scripts/redis.mjs publish.mjs package.json. node_modules/.bin/tsc.cmd, node --test dist/relay.test.js and node_modules/.bin/eslint.cmd src scripts passed. Two local hubs and fixture publisher recovered after rejected publish. Redis used only for wakeups by design. Redis package, multi-process proof and real outage test pending.

21 Dec 2026 | Run separate 50 and 100 client samples, compare exact committed sequences, capture slowest delivery and misses. Optimize repeated room reads and compare with same harness.

21 Dec 2026 | scripts/measure.mjs. node scripts/measure.mjs 4 localhost, 50 clients 200 receipts max 44.21 ms, 100 clients 400 receipts max 70.02 ms. Zero late, missed, duplicate or reordered. dist/before.log. One monotonic clock from writer resolution to ws callback excludes external network. Repeated SQL per client scales poorly.

21 Dec 2026 | Share in-flight replay pages only when both bounding sequences match. Rerun 4-round benchmark then longer sample.

21 Dec 2026 | src/live.ts in-flight pages keyed by both bounds to avoid sharing different recovery windows. node_modules/.bin/tsc.cmd, node --test dist/live.test.js dist/relay.test.js and node_modules/.bin/eslint.cmd src/live.ts scripts/measure.mjs passed. node scripts/measure.mjs 4 maxima 12.00/15.38 ms. node scripts/measure.mjs 12: 50 clients n600 p50/95/99/max 5.35/10.05/10.65/10.83, max interval 2533.17 ms. 100 clients n1200 6.91/9.54/11.4/11.64 max interval 2518.64 ms. No misses, late, duplicate or out-of-order. dist/after.log and dist/delivery.log. Local only.

21 Dec 2026 | S16 verify clean install using isolated directory. Check optional dependency records and reproducible build. Preserve installed working dependency tree.

21 Dec 2026 | Clean Windows copy with only tracked candidates, npm.cmd ci --offline --cache E:/Krikbuzz-Live/dist/krik-npm --no-audit --no-fund then npm run check: 20 passed, build lint format passed. dist/clean.log. Sandbox temp path with # failed Vite module resolution, ordinary E:/workspace path passed. Optional off-platform lockfile entries (52) incomplete, especially Rollup Linux. ESLint deprecated. No online audit or CI run.

21 Dec 2026 | S11 verify exactly three distinct evidence-backed choices selected by local model, including short innings, saved after rollover. Fail closed for unsupported selections.

21 Dec 2026 | src/summary* store.ts commentary.ts app.ts migrations.ts sql/0007_summaries.sql. node_modules/.bin/tsc.cmd, node --test dist/summary.test.js dist/commentary.test.js and node_modules/.bin/eslint.cmd src passed. One-wide innings retained three distinct sourced facts after rollover. Model chooses valid indexes only. No real inference.

21 Dec 2026 | S15 replace stale pending indicators with authenticated history, accuracy, streak, rank movement and post-lock proportions. Verify no leaked pending picks or private ids.
