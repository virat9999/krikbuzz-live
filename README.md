# Krikbuzz Live

Krikbuzz Live simulates fictional T20 games. A guest can follow the score, rewind to a delivery and ask questions about the innings. Signed-in fans can pick the next over's run range. The local server keeps playing when every browser closes.

## Review the application

Read the [release assessment](RELEASE.md), [verification notes](TESTING.md), [architecture diagram](ARCHITECTURE.md) and [operations guide](OPERATIONS.md). This checkout has local verification only. The evaluated moderation configuration is unsuitable for an unattended public feed.

React and TypeScript render the same live state across breakpoints. Node, Express and ws handle HTTP and native sockets. PGlite supports local development. Production processes use PostgreSQL, ordered Drizzle migrations, Redis hints and a separate writer. Ollama runs on loopback. Push alerts require user consent, VAPID and a delivery worker.

## Run locally

Use Node 22.13 or newer in the 22.x series and npm. From the project root, with no service variables set, run

```sh
npm ci
npm run check
npm start
```

Open [the local match](http://127.0.0.1:3000/). The API serves the compiled client on the same port. The Vite preview script alone does not start the match. Use a path without a hash character. The tested installation used a Windows npm cache. See [test conditions](TESTING.md) for platform limitations.

Local mode creates an embedded PGlite database in `.local/demo`. Keep one process per directory. Restarting resumes the match and expires local sign-ins. Create a disposable fan account in Profile with a display name, email and 12–128 character password. There is no shared admin login.

## Follow a match

Live shows the batting team, chase and recent deliveries. Match opens the innings timeline and a link to the full scorecard. Choose a delivery to freeze the score. Return to Live shows how many newer events arrived. Player numbers follow the simulator’s batting and bowling order. Boundary counts depend on complete innings history. An offline snapshot alone cannot supply them.

Predict shows the next open over. A correct bucket earns 10 points, a neighboring bucket earns 3 and a miss earns 0. Chat requires moderation. Ask supports direct questions such as Top scorer without a model. Expand supporting deliveries to inspect the evidence.

Select a recent ball to freeze its score and inspect the delivery. Return to Live shows the accumulated count. In Profile, Sign out clears the current tab. Sign out everywhere calls `POST /api/auth/revoke` with the bearer token and advances the account token version. Wicket subscriptions remain independent and must be disabled separately before leaving a shared device.

## Check the API

Run these from another terminal with the server running. The examples use PowerShell and a disposable local identity.

```powershell
$base = 'http://127.0.0.1:3000/api'
$match = "$base/matches/demo"
Invoke-RestMethod "$base/health"
Invoke-RestMethod "$base/ready"
Invoke-RestMethod "$base/matches"
$state = Invoke-RestMethod "$match/snapshot"
Invoke-RestMethod "$match/balls?since=$($state.seq)"
Invoke-RestMethod "$match/leaderboard"
Invoke-RestMethod "$match/ask" -Method Post -ContentType application/json -Body '{"question":"top scorer"}'
$credentials = @{email = "fan-$([guid]::NewGuid())@example.org"; password = [guid]::NewGuid().ToString()}
$registration = $credentials + @{name = 'Local fan'}
Invoke-RestMethod "$base/auth/signup" -Method Post -ContentType application/json -Body ($registration | ConvertTo-Json) | Select-Object user
$session = Invoke-RestMethod "$base/auth/login" -Method Post -ContentType application/json -Body ($credentials | ConvertTo-Json)
$headers = @{Authorization = "Bearer $($session.token)"}
$score = (Invoke-RestMethod "$match/snapshot").score
$over = [Math]::Floor($score.legal / 6) + 1
if ($score.ordinal -gt 0) { $over++ }
$pick = @{game=$score.game; innings=$score.innings; over=$over; bucket='6-10'}
if ($over -le 20) { Invoke-RestMethod "$match/predictions" -Method Post -Headers $headers -ContentType application/json -Body ($pick | ConvertTo-Json) }
Invoke-RestMethod "$match/predictions/me" -Headers $headers
Invoke-RestMethod "$match/chat" -Method Post -Headers $headers -ContentType application/json -Body '{"text":"Great over!"}'
```

A pick can close between requests. Chat returns 503 without a configured local moderator. On a new match, wait for the first delivery before trying replay. For a native socket test, run this in a Node 22 terminal.

```sh
node -e "const ws=new WebSocket('ws://127.0.0.1:3000/ws?matchId=demo&since=0');ws.onmessage=e=>console.log(e.data)"
```

Stop the reader with Ctrl+C. Use the last contiguous sequence instead of zero when resuming a long match.

## Contract choices

- Health returns exactly `{"status":"ok"}`. Readiness checks the demo row and simulator due time. It does not probe model quality, Redis or notification delivery.
- Signup and login return `{token,user}`. Signups are fans. Extra role fields fail validation. Tokens expire in 15 minutes. The client holds them in memory.
- Discovery returns `{matches:[{id,seq,score}]}`. Snapshot returns one such record. REST replay returns `{balls:[...]}` through a fixed high-water mark. A missing cursor starts at zero. Fractions, negative, future, repeated and noncanonical cursors fail validation.
- A socket delivery has `type: "ball"`, `matchId`, `seq`, `game`, `innings`, `over`, `ordinal`, `value`, batter and bowler indexes, bat runs, extra, legality and post-ball totals. Only ball events advance the score cursor. Secondary frames include chat, leaderboard and pong. Send the text ping for a round trip. The socket accepts no score or account mutations.
- The simulator uses five rotating bowlers. Wides and no-balls add one penalty run only. No-ball free hits survive wides. Dismissals are bowled on eligible legal deliveries. Ties stand. A new game keeps the demo sequence.
- Predict once per game, innings and over. Over numbers start at one. Accepted buckets are `0-5`, `6-10` and `11+`. Optional game rejects stale picks. The first delivery locks a pick, including a wide. Six legal balls settle it for 10, 3 or 0 points. Incomplete and unplayed overs are void. Rankings share equal scores. Accuracy counts exact hits among settled picks.
- Chat accepts text and optional numeric seq, string replyId and reaction. A reaction requires a reply and matching text, either Applause, Wow or Great play. GET chat returns up to 50 approved messages in ascending order. Append `?before=51` for the preceding page, excluding message 51. While reading older messages the browser keeps a separate latest page and a history window of up to 150 messages. Select Return to latest chat to resume following arrivals. Five attempts per rolling ten seconds are allowed per user.
- Ask accepts a question and optional seq. Supported wording includes top scorer, sixes, wickets, partnership, last five overs, most expensive over, chase and what if add 6 runs. The response includes answer, snapshot sequence and evidence. Unsupported requests get a refusal. Known commands use deterministic matching. With local inference enabled, a limited cricket vocabulary also supports paraphrases such as "Who has scored the most runs?". The model selects an intent only. A mismatch, timeout or invalid response falls back to the refusal. The server computes every answer from the pinned innings.
- POST `/api/matches/demo/simulate` requires a current admin bearer and uses the same due-time writer. A fan receives 403. For a local denial check run `Invoke-RestMethod "$match/simulate" -Method Post -Headers $headers -ContentType application/json -Body '{}'`.
- JSON errors distinguish malformed requests, missing credentials, forbidden operations, unknown paths, conflicts, oversized bodies, validation failures, throttling and unavailable services. No public test account grants elevated access.

## Optional services

The base installation runs the embedded demo. The lockfile includes Drizzle, Redis and Web Push. Local Windows tests exercised PostgreSQL with Drizzle and two API processes. Ubuntu tests exercised native Redis failure and recovery across two API processes and local Ollama inference. Push tests stop before provider delivery. See [reproduction steps](TESTING.md). Never point a test at someone else's database or service.

Use process environment variables from [.env.example](.env.example). The server does not automatically load a local env file.

| Command | Purpose |
| --- | --- |
| npm run migrate | Apply ordered SQL with the Drizzle Node Postgres adapter, a separate migration URL, a transaction lock and checksums. |
| npm run simulator | Run one PostgreSQL writer holding an advisory lock. With DATABASE_URL set, the API does not run its embedded timer. |
| npm start | Serve the API and built client on loopback. Use separate PORT values for additional hubs and a shared JWT secret. |
| npm run relay | Publish committed outbox sequence hints to Redis. API processes also poll PostgreSQL. |
| npm run worker | Process PostgreSQL commentary and innings highlights with an explicitly enabled local model. |
| npm run push-worker | Deliver queued wicket alerts. Requires the Web Push library, explicit user opt-in and configured VAPID keys. |

Use a separate migration owner and a restricted runtime role. For production, set NODE_ENV to production, configure PUBLIC_ORIGIN and terminate HTTPS/WSS at a trusted local reverse proxy. Preserve Host, overwrite forwarded client addresses and forward socket upgrades. Remote PostgreSQL requires verified TLS. The proxy, role grants and hosting have not been provisioned.

## Deployment checks

No hosted build has been validated. Use the following sequence in an isolated environment. Keep secrets outside the checkout. Run each check only with the credentials of the relevant process.

1. Run npm ci, npm audit and npm run check on the target OS. Keep the reviewed lockfile with the source.
2. Back up the target PostgreSQL database and verify a restore into a new isolated database before changes. Run npm run migrate with the migration role, then `node scripts/preflight.mjs drizzle`. The migration journal must match the ordered SQL files exactly. Never edit applied files. Restore to a new target on failure rather than overwriting the original. Test a second migration run for idempotence.
3. Use a separate runtime role with the required table and sequence privileges. Remove schema creation rights. Run `node scripts/preflight.mjs postgres` with the runtime connection. This checks a subset of role flags, schema creation privileges and the demo snapshot. Review table grants separately. Run `node scripts/preflight.mjs origin` for HTTPS origin and signing key format.
4. Run `node scripts/preflight.mjs redis` for a bounded PING. Start a single simulator, the relay and two API processes on distinct loopback ports with shared database, signing material and Redis. Verify that a second writer refuses the lock. Compare socket sequences from both ports before, during and after stopping the isolated test relay. Repeat with an actual Redis outage. Confirm replay after restarting a hub.
5. Run `node scripts/preflight.mjs model` only with a verified local GGUF model. It exercises actual inference with synthetic cricket inputs for commentary, Ask, three highlights and two moderation examples. These probes do not measure sustained capacity. Monitor queue depth during a longer soak. Run `node scripts/preflight.mjs push` in the worker environment for configuration validation. This sends no notification. Confirm delivery, expiry, revocation and microphone permissions separately on an HTTPS device.
6. Check exact health JSON, readiness and simulator cadence. Confirm that the HTTPS proxy binds the intended host, resets client forwarding headers, forwards upgrades and blocks direct public access to the application ports. Repeat guest replay, rejection paths and 50/100 client measurements on an authorized target before claiming readiness. Never copy local measurements into hosted results.

A missing setting, package or failed preflight check returns a nonzero status. Supplying no check names runs every check, including local inference when configured. Keep migration credentials away from API and worker processes.

## AI behavior and disclosure

After building, run `node scripts/queue.mjs` with DATABASE_URL set to inspect the demo commentary queue. Use a read-only account with access to balls, commentary_jobs and commentary. The report counts waiting jobs including backoff, active leases and exhausted jobs. It includes the oldest outstanding age in seconds and first exhausted sequence. Delay in milliseconds measures ball creation to stored commentary for up to 500 completed lines ordered by descending delivery sequence. Empty samples return null timing values. Check backlog alongside latency because unfinished jobs are excluded from the sample. The command does not retry jobs or call a provider.

For optional local inference use a verified, already-installed local GGUF model in Ollama on loopback with cloud features disabled. Set KRIK_LOCAL_AI to 1 and OLLAMA_MODEL to the local name. The app does not download models. In embedded mode the worker runs with the server. The local evaluation used qwen2.5:1.5b. Smaller models can fail the preflight.

The classifier receives public chat text only. Unchecked messages stay unpublished. The commentary model selects an allowed line for one delivery. The summary model selects exactly three verified fact indexes. The app rejects malformed, unsupported or stale outputs. These constrained choices limit variety. The default suite uses isolated doubles. The separate model check uses real inference on a small synthetic sample.

Codex assisted with the interface redesign, implementation, dependency repair, browser checks, PostgreSQL and Redis tests, local model evaluation and documentation. No deployment or submission is included.

## Production chat safety

Leave KRIK_REVIEWED_CHAT_MODEL unset. The current model failed multilingual evaluation. In production this keeps posting paused while allowing commentary and existing chat history. Only after independent review may an operator set it to the exact OLLAMA_MODEL value. Pin and verify the model digest separately. Remove approval before changing weights, prompts or filters, including changes under an existing tag.
