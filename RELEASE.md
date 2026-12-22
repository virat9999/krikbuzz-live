# Krikbuzz Live verification matrix

A pass applies only to the named local check. Hosted verification is pending for every row. Priority describes the remaining work. The official demo requires a deployed URL.

| Requirement and walkthrough | Implementation | Evidence and environment | Local status | Remaining acceptance |
| --- | --- | --- | --- | --- |
| M1 · Register, log in, try fan simulation | src/auth.ts, identity.ts, routes.ts, web/Fan.tsx | auth and schema tests, HTTP and embedded SQL | Pass | High · confirm proxy identity and production role grants |
| M2 · Leave demo unattended, inspect score through rollover | src/cricket.ts, store.ts, simulator.ts, sql/0001–0002 | cricket, store and live tests, Linux writer exclusion | Pass | High · sustained hosted cadence under load |
| M3 · Connect since an earlier cursor, disconnect, inspect gaps | src/app.ts, live.ts, web/useGame.ts | live and relay tests, Edge outage, local socket measurements | Pass | Critical · hosted 50-client one-second threshold and 100-client run |
| M4 · Predict before first ball, inspect settlement and ranks | src/predictions.ts, form.ts, web/Form.tsx | predictions and relay tests, SQL bucket boundaries and locks | Pass | High · restart during hosted settlement |
| M5 · Post as a fan, check rejection and sixth attempt | src/chat.ts, model.ts, web/Community.tsx | chat and model tests, CPU evaluation | Fail | Critical · multilingual misclassification. Re-evaluate with independent native speakers and an untouched sample |
| M6 · Read a delivery and ask for top scorer, then open evidence | src/commentary.ts, ask.ts, history.ts, web/Ask.tsx | commentary and ask tests, WSL CPU 135 deliveries | Pending | High · sustained inference throughput and timeout recovery |
| M7 · Navigate all five tabs with keyboard and phone | web/main.tsx, style.css, .github/workflows/check.yml | Edge lab, npm run check on Windows and Ubuntu | Pending | Critical · hosted URL and genuine owner-managed history. Medium · physical accessibility |
| G1 · Compare two sockets through Redis restart | scripts/processes.mjs, redis.mjs, src/relay.ts | Ubuntu native test, two subscribers and two sockets | Pass | High · repeat on staging |
| G2 · Finish innings, inspect three facts after rollover | src/summary.ts, sql/0007_summaries.sql | summary test and local model harness | Pass | Medium · sustained full match coverage |
| Wicket alerts · enable, receive, revoke | web/Alerts.tsx, src/push.ts, scripts/worker.js | encrypted request test with disposable keys | Pending | High · real HTTPS receipt and expiry |
| PWA · open offline, reconnect, confirm score | web/storage.ts, scripts/shell.mjs, worker.js | Edge offline and restore fixtures | Pending | High · Android installation and background resume |
| Voice · edit transcript and submit | web/Voice.tsx | Edge simulated speech interface | Pending | High · physical microphone and denial |
| Catch-Up and Time Machine · disconnect, replay, return live | src/catchup.ts, pulse.ts, web/Timeline.tsx | catchup and pulse tests, Edge recovery | Pass | Medium · long device sleep and slow network |

## Engineering review

The contract uses demo as the public match ID. Public reads and sockets are intentional. Admin simulation requires server-side role checks. The migration journal checks an ordered SQL prefix. The PostgreSQL probe restores a stopped cluster. It cannot verify online backups. Redis carries sequence hints. SQL holds committed deliveries and shared request limits.

Source review found an unused sample in web/fixture.ts, no production mock model switch and no outstanding TODO or FIXME marker in application code. Test doubles run in separate scripts. Local development can use an embedded database. Production requires PostgreSQL. A configured local inference service is necessary for moderated chat and generated lines. Treat service configuration, abuse controls and outage recovery as release gates. See [test conditions](TESTING.md).


## API walkthrough and evidence

Use the commands in [README](README.md) against a fresh local instance. In the table, match routes start with /api/matches/demo. Every hosted check is pending. The application uses JSON errors. Unknown matches are outside the demo routes.

| Request | Expected result | Evidence | Status |
| --- | --- | --- | --- |
| GET /api/health | Exactly {"status":"ok"} | app.test | Pass |
| POST /api/auth/signup | Fan token and profile, no elevated role | auth.test | Pass |
| POST /api/auth/login | New short-lived bearer token | auth.test | Pass |
| GET /api/matches | String ID demo while unattended | live.test | Pass |
| GET /balls?since=1 | Contiguous strictly newer rows | live.test and restore script | Pass |
| GET /ws?matchId=demo&since=1 with upgrade | Ordered ball frames, replay before live | live.test and native hubs | Pass locally |
| POST /predictions | One fan pick with 0-5, 6-10 or 11+ before lock | auth and predictions tests | Pass |
| GET /leaderboard | Tied ranks and settlement updates | predictions and relay tests | Pass locally |
| POST /chat | Reject sixth attempt in ten seconds and reject abuse before broadcast | chat.test and held-out evaluation | Fail for evaluated moderation configuration |
| POST /ask | Supported answer, snapshot and source links, refusal otherwise | ask.test and model check | Pass on tested intents |
| POST /simulate | Fan denied, current admin allowed | auth.test | Pass |

For the browser walkthrough, inspect the score, strike rate, extras and over chart. Select a recent ball and let the newer count advance. Return to Live, disconnect from Diagnostics and compare Catch-Up to the timeline. Pick an unlocked over, then inspect form, rank movement and accuracy after settlement. Use Data Saver and keyboard shortcuts. Ask for wickets and top scorer, expand history and inspect supporting deliveries. Run the isolated chat test for linked replies. Its model is a fixture. Use the device procedure in [operations](OPERATIONS.md) for alerts, installation and voice.



## Security review

- Passwords use Argon2id with individual salts, 19 MiB memory, two iterations and parallelism one. Compare with the [OWASP password storage recommendations](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Signed 15-minute tokens remain in browser memory. Roles and token version are checked against SQL. Validate key rotation and production privileges before exposure.
- Browser write controls include origin checks, cross-site fetch metadata rejection, bearer authorization for protected routes, a restricted content policy and an 8 KiB JSON limit. Public sockets accept the read-only timing probe. The test suite covers foreign origins, invalid messages, malformed requests and private file exclusion. Trusted proxy forwarding is a deployment dependency.
- On both systems the package audit reported zero known vulnerabilities. ESLint 9 is deprecated. Plan a compatible tooling update. An audit cannot establish the absence of vulnerabilities. No hosted proxy, certificate, production permissions or external security audit was exercised.
- High risks include moderation failure, model resource contention and hosting limits. Keep public posting closed until independent evaluation supports enabling it. Delivery after a push worker crash remains uncertain. Never log raw subscriptions, credentials or chat in operational telemetry.

## Submission checklist

- [x] Rebuild on Windows and Ubuntu, verify native PostgreSQL and Redis recovery and review local UI evidence.
- [x] Provide setup, diagram, operational procedures and test limitations.
- [ ] Replace or improve the moderation configuration and independently validate multilingual safety and quality. Measure full-day inference backlog under simultaneous Ask and chat traffic.
- [ ] Review the public file list and genuine development history with the owner. Confirm current competition terms and deadlines.
- [ ] Obtain separate approval for publishing and staging. Require a green hosted workflow and isolated database restore drill.
- [ ] Run staged burst and sustained tests at 10, 50 and 100 fans. Compare receipt counts and maximum delay per client to server commit acknowledgements with a documented clock method. Monitor every service. Interrupt Redis, AI and one API in isolation and reconcile cursors after each event.
- [ ] Complete the physical-device and notification checklist in [operations](OPERATIONS.md). Record screen-reader, keyboard, zoom, device timing and cross-browser results.
- [ ] Verify the public link, walkthrough and every endpoint before requesting separate submission approval.

**Release blocked.** No public endpoint or hosted CI result exists for this checkout. The local checks establish development behavior only. Do not label the current build a release candidate.
