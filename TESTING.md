# Verification notes

Local Windows and Ubuntu WSL2 checks, 21–22 December 2026. Node 22.13.0. No commit was available for this working tree. All measurements below are local.

The earlier six-delivery check per group with `node scripts/measure.mjs 6` recorded all 300 receipts for 50 clients and all 600 for 100 clients. Maximum latency was 15.77 ms and 13.08 ms respectively. Neither group reported socket errors, missing, duplicate, unordered, unexpected or late deliveries. Maximum write interval across groups was 2531.89 ms.

An extended run with `node scripts/measure.mjs 48` recorded 2,400 receipts at 50 clients and 4,800 at 100. Respective p50/p95/p99/max values in milliseconds were 4.70/7.76/10.51/11.26 and 5.59/12.96/17.87/20.19. Maximum write intervals were 2523.69 and 2537.90 ms. Both runs had zero missing, duplicate, out-of-order, unexpected or over-one-second deliveries and zero socket errors. Timing boundaries are described below.

## Repeat the checks

- Run `npm run check` for strict server and browser type checks, a Vite production build, Node tests, ESLint and Prettier. The Windows build with replay buttons reported 100.97 kB gzip for initial JavaScript. Rollup removed two unrecognized optimization annotations from Zod.
- Run `node scripts/offline.mjs` with Edge installed. Set EDGE_PATH if needed. The test starts a temporary embedded match and an isolated browser profile. It reopens the same origin with a proxy refusing the app and API. The second launch showed 1/0 after 0.3 overs and Offline. The app shell cache excluded API requests. This is a browser simulation of an outage.
- Run `node scripts/offline.mjs --access` to check Escape focus restoration with a synthetic keyboard event, Data Saver pressed state and all five navigation sections at 320, 360, 390, 430, 768, 1024, 1440 and 1920 pixels in both themes. All 80 combinations passed the document-width and active-section checks. This does not test a screen reader.
- Run the same command with `--fan`, `--chat-fixture` or `--recover`. The fan path checks signup, a pending pick and no notification permission change. The chat fixture substitutes model transport in the isolated test process only. The reconnect test drops one tab for seven seconds and observed three recovered deliveries, an RTT and no first-visit card. Widths were 1280 and 360 CSS pixels. The earlier sample shell also passed reflow checks at 320, 360, 390, 430, 768, 1024 and 1440.
- Run `node scripts/offline.mjs --outage` to break the socket and return HTTP 503 for 30 seconds. An earlier run observed five blocked requests. The database advanced from 2 to 14 during the interruption. After reconnect backoff, diagnostics reported 13 recovered deliveries, zero gaps and a cursor matching a fresh database read.
- Run `node scripts/restore.mjs` to generate 270 accelerated deliveries, close PGlite, copy the directory and restore to a fresh path. REST matched the full history across two games. A WebSocket replayed 2 through 271 with a second reader paused. This checks local cold restore and concurrent progress. It does not establish native PostgreSQL recovery or socket buffer exhaustion.
- Run `node scripts/measure.mjs 12` for three successive local fan groups. Each uses a fresh in-memory PGlite database and actual WebSockets. The harness drives the due-time writer and triggers a hub wakeup. It compares client sequences against stored rows. It measures from the writer promise resolving to the Node message callback using one process clock. Database commit acknowledgment delay, remote network, TLS, Redis transport and browser rendering are outside that interval.

| Fans | Receipts | p50 ms | p95 ms | p99 ms | Max ms | Max write interval ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 600 | 9.81 | 13.74 | 22.12 | 22.59 | 2614.49 |
| 100 | 1200 | 8.02 | 14.81 | 16.66 | 17.12 | 2517.36 |

Both groups recorded zero missing, duplicate, out-of-order, unexpected or over-one-second events. Twelve deliveries per group are a short sample. In an earlier four-delivery comparison, sharing an in-flight query for identical cursor bounds reduced observed maxima from 44.21 to 12.00 ms for 50 readers and 70.02 to 15.38 ms for 100 readers. Hardware load was uncontrolled. These figures cannot establish hosted capacity.

## Recovery and browser fixtures

Use `node scripts/offline.mjs` with one flag per run. The fixtures use temporary profiles and databases.

- `--rewind-fixture` seeds an out-of-range cursor of 9999999. After recovery the online and offline pages both reported sequence 6 and 2/0. The precise recovered score depends on timing.
- `--history-fixture` seeds 60 synthetic chat rows and inserts another while reading earlier messages. The visible anchor stayed in place, the latest message appeared on return and the page fit at 360 pixels.
- `--voice-fixture` substitutes a speech interface in the test frame. User activation, denial, cancellation, editable results, late events after typing, keyboard submission, unsupported fallback and narrow layout passed. No microphone or recognition service was used.
- `--chat-fixture` additionally checks that a synthetic chat event causes no new standings or prediction requests. The two-hub settlement test uses embedded SQL and real sockets. The tied ranks 1, 1, 3 became 1, 2, 3 on both hubs.

## Windows verification on 22 December 2026

- Run `node scripts/views.mjs` after the build. It uses an isolated embedded database, advances the normal writer 32 times and keeps play running. Each destination produces a PNG under dist with two themes and eight widths. The views are browser frames. The Ask view exercises a direct question. These checks do not use a real phone or microphone.
- Edge 158 with Lighthouse 12.8.2, default simulated mobile settings on loopback, returned 93 performance and 100 accessibility before asset compression. After compression the scores were 99 and 100. LCP changed from 2657 to 1575 ms, CLS was 0.00013 and total blocking time was 115 ms on the second run. The initial run warned about CPU speed. One run per build cannot isolate causality. The second run preceded the final chat scroll control change. A later run with Ask history and timeline commentary scored 99 performance and 100 accessibility, with LCP 1808 ms, CLS 0.00013, total blocking time 1 ms and no run warnings. No INP or frame rate was measured.
- To reproduce the lab setup, serve the production build with a fresh local demo. Set CHROME_PATH to Edge and run Lighthouse 12.8.2 against the loopback origin with `--only-categories=performance,accessibility --output=json --chrome-flags="--headless --disable-gpu --disable-background-networking"`. Use a separate test installation for Lighthouse.
- For the native test, supply the bin directory of a Windows PostgreSQL 18 distribution to `node scripts/native.mjs <bin-directory>`. The local run used @embedded-postgres/windows-x64 18.7.0-beta.19 installed separately with package scripts disabled. The harness initializes a new loopback cluster with random credentials, migrates twice, checks runtime privileges and rejects a competing automatic writer. It stops PostgreSQL before copying the cluster into a new directory. Two child API processes reading the restored copy received the same replay of 1 and 2 followed by live delivery 3 using database polling. The script stops the test server and leaves disposable directories under dist. The one-argument command uses database polling.
- The local outage probe blocked five requests for 30.11 seconds. The server went from sequence 2 to 14. Recovery including reconnect backoff reported 14 deliveries and the final cursor matched storage. The future-cursor fixture seeds six deliveries and commits the seventh when the restored browser connects. This prevents a later tick from racing browser shutdown. It reopened offline at sequence 7 with 3/0 and no API entries in the shell cache.

## What still needs verification

- A clean Windows copy passed npm ci --offline using the populated local cache and then npm run check. A path containing a hash character failed Vite resolution. The regenerated lockfile includes Linux Rollup and esbuild packages. The full npm audit returned zero known vulnerabilities. ESLint 9 still emits a deprecation warning. The Windows and Linux workflow has not run on GitHub.
- Production PostgreSQL grants, online backup, hosted Redis failover, TLS, long-duration tests, slow readers and deployed 50/100-client timing remain open. The isolated native test terminated its own lock session and confirmed that automatic writes stopped.
- The local examples informed prompt and filter changes. They cannot establish moderation accuracy, multilingual coverage or sustained throughput. Test the backlog at 34,560 deliveries per day before enabling continuous inference.
- The default suite also builds an encrypted aes128gcm request with disposable VAPID keys through the real web-push library. It checks authentication, expired subscriptions and revocation. Transport uses a test double. No real notification was sent. A crash after claiming a notification can lose that alert. Test permission revocation, actual delivery, Android installation, browser voice input and denial on supported devices.
- Physical keyboard, screen reader, contrast, zoom, device performance and real-user metrics need a full audit.
- No hosted URL or release declaration is provided.
## Reproduce the local integration checks

Use a clean directory on the Ubuntu 24.04 Linux filesystem, Node 22.13.0 and a non-root user. Install PostgreSQL 16 and redis-server from Ubuntu packages. The test starts disposable loopback services on separate ports and needs no existing database.

```sh
npm ci
npm run check
node scripts/native.mjs /usr/lib/postgresql/16/bin /usr/bin/redis-server
```

With PostgreSQL 16.16 and Redis 7.0.15 on WSL2, both hubs received Redis hints 1 through 5. Both sockets saw each sequence once. During the outage, database polling delivered 4 while its outbox row remained pending. After restart the subscribers caught up and the outbox drained. The hubs shared one Ask limit during the outage. Twenty requests succeeded and two returned 429.

For optional inference, run Ollama locally with OLLAMA_NO_CLOUD=1, a single parallel request and a 4096-token context. Use an installed qwen2.5:1.5b model on loopback. After building, run these commands in another shell.

```sh
export KRIK_LOCAL_AI=1 OLLAMA_MODEL=qwen2.5:1.5b
node scripts/preflight.mjs model
node scripts/model-check.mjs --full
```

The harness uses a fresh embedded database and accelerates the simulator. It checks a grounded paraphrase, three stored highlights and nine moderation examples including deterministic rejection rules. The short run requires eight lines without rejection. The full run allows up to five reported rejections through the normal job retry path and requires one stored line for every sequence.

On Windows with EDGE_PATH pointing to Chrome, run `node scripts/views.mjs --reading-fixture` after building. Both themes at eight widths must show 32 synthetic lines joined to the right deliveries. All 16 Ask frames submit a question. Four submit a follow-up and verify history order within the shared request limit. Screenshots in dist have a reading-fixture suffix.

Ollama 0.40.25 on CPU with Qwen2.5 1.5B stored 135 ordered lines for a simulated 182-run innings. Mean elapsed time per line was 1431 ms and the longest attempt took 2502 ms. No attempt was rejected on the final run. A previous run under load hit a timeout. Qwen2.5 0.5B failed preflight and missed friendly chat and a paraphrase. These are development examples and measure neither sustained capacity nor independent model accuracy.

## Feature evidence and remaining checks

| Area | Local evidence | Still open |
| --- | --- | --- |
| Accounts | Signup, login, role injection, authorization and duplicate identities | Hosted configuration and review |
| Simulation | Unattended ticks, concurrent writers, strike, extras, rollover and disk reopen | Long-running cadence across production restarts |
| Live delivery | Replay before live events, local 50 and 100 reader samples, two native hubs | Deployed latency, slow clients and long outages |
| Predictions | Bucket boundaries, first-wide lock, settlement, tied ranks and cross-hub updates | Production restart during settlement |
| Chat | Rolling limits, closed behavior on classifier failure, local inference and deterministic rejections | Independent multilingual and abuse evaluation |
| Commentary and Ask | Ordered lines, grounded answers, refusals and evidence links | Sustained queue delay and wider question coverage |
| Interface and engineering | Responsive themes, offline recovery, builds and regression tests | Real devices, hosted CI, public history and release |
| Redis and summaries | Two native subscribers during recovery, three distinct stored facts and rollover fixture | Hosted failover and extended model evaluation |
| Push, PWA and voice | Encrypted request construction, cached score recovery and simulated speech events | Actual push receipt, Android installation and microphone recognition |

## Integration and browser evidence

### Baseline

RELEASE.md maps contract, implementation, tests, gaps and priority. Windows npm run check 36/36, npm audit zero advisories. Ubuntu npm run build and native PostgreSQL/Redis test passed again on two hubs.

### Interface

web/main.tsx, Match.tsx, style.css and scripts/views.mjs, offline.mjs. npm run build passed. Chrome via EDGE_PATH, node scripts/views.mjs, --scorecard and --reading-fixture passed. node scripts/offline.mjs --access passed 80 checks including 430px. Reviewed five light and dark contact sheets. Reduced narrow table padding after an internal scrollbar and added explicit overflow checks. Edge CLI returned empty stdout even for a static title.

### Hosting

OPERATIONS.md compares Oracle A1 and Render Free against the simulator and inference requirements. No account created or card supplied.

### Session security

src/security.ts, routes.ts, auth.test.ts and web/Fan.tsx. npm run build and node --test dist/auth.test.js dist/security.test.js passed 2/2. Confirmed sibling token revocation, 401 on replay, cross-site POST rejection, no-store and private file 404s.

### Moderation

scripts/evaluate.mjs and heldout.json, src/model.ts and tests. WSL2 Qwen2.5 1.5B filtered 4 before inference. 21/30 legitimate messages rejected, 1/30 abusive messages approved, no unavailable verdicts. English FP/FN 4/0, Hindi 2/0, Telugu 6/1, mixed 4/0, adversarial 5/0. Critical release blocker. Frozen evaluation excluded from prompt tuning. Model and commentary tests passed 6/6 with service failure and retry.

### Offline recovery

web/public raster icons, manifest, web/index.html, storage.ts, main.tsx, useGame.ts, scripts/shell.mjs, offline.mjs and src/assets.test.ts. Chrome --rewind-fixture reopened at 7 with a saved-time label and no cached API responses. --recover restored three deliveries. Shell tests 2/2. Android installation remains pending.

### Push delivery

sql/0012_push_retry.sql, src/migrations.ts, push.ts and push.test.ts. node --test --test-concurrency=2 dist/push.test.js scripts/push-request.test.mjs dist/migrations.test.js passed 5/5. One retry in ten seconds only on explicit 503 without Retry-After and sufficient remaining TTL. No retry after timeout or an unknown outcome. HTTPS device receipt pending.

### CI and operations

.github/workflows/check.yml now runs npm audit, Windows Chrome E2E and Ubuntu native recovery in addition to the build and test matrix. OPERATIONS.md covers isolated staging settings, backup drills, device acceptance, monitoring and rollback. Hosted Actions and deployment pending owner authorization.

### Socket performance

scripts/measure.mjs 12 on Windows measured 120, 600 and 1200 receipts for 10, 50 and 100 sockets. Zero misses, duplicates, out-of-order or late messages. Chrome outage 30.10s from sequence 2 to 14, six blocked requests, 17 recovered including reconnect delay, exact final cursor. Hosted tests pending.

### Keyboard access

scripts/keyboard.mjs checked Tab, visible focus, Enter activation and first-ball replay in Chrome 159 at 320 dark and 1440 light with reduced motion. Accessibility checks passed for the sampled controls. Edge 159 CLI and separate headless launch failed. Synthetic voice and chat checks passed. Android, screen reader and real voice remain open.


## Current local performance

Windows, Node 22.13.0, embedded SQL, 12 deliveries per group. The sample includes the server and clients in the same Node process. CPU is process CPU seconds per wall second. Peak resident memory is sampled every 250 ms. The previous six-delivery maxima were 15.77 and 13.08 ms for 50 and 100 clients. Different load conditions preclude a causal comparison.

| Clients | Receipts | Mean ms | p50 | p95 | p99 | Max ms | Max write interval ms | CPU cores | Peak MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 120 | 3.12 | 2.46 | 7.93 | 8.33 | 8.56 | 2519.25 | .018 | 348 |
| 50 | 600 | 4.88 | 4.81 | 6.22 | 6.91 | 7.13 | 2517.34 | .022 | 343 |
| 100 | 1200 | 7.04 | 6.79 | 9.72 | 10.57 | 10.93 | 2527.54 | .024 | 335 |

Zero reported socket errors, missing, duplicated, unordered, unexpected or over-one-second deliveries. Hosted CPU, memory, connection pools, Redis usage, inference queue, API error rates, burst tests and sustained load remain unmeasured.

For keyboard checks use puppeteer-core 24.43.1 in an isolated lab installation, set EDGE_PATH to the Chromium executable and run `node scripts/keyboard.mjs <lab-directory>`. For the independent moderation evaluation use the same loopback setup as the model harness and run `node scripts/evaluate.mjs`. Four cases were blocked by the deterministic rules, the others reached inference. All labels are developer-authored. This small balanced set does not estimate real traffic prevalence. Use a new untouched set when evaluating later changes.



## Final local checks

Windows and Ubuntu WSL2 passed all 38 Node tests. The browser-only styling adjustment was followed by another Linux build, asset tests and lint/format checks. Native PostgreSQL migration 0012, repeated migration, two Redis subscribers, failover to database polling and termination of the test lock session passed. The disk restore script reopened at 270 in game two and replayed 270 events ending at 271. Windows Chrome 159 passed the keyboard, voice fixture, linked chat fixture and five-view screenshot checks.

Lighthouse 12.8.2 on Chrome 159, simulated mobile on loopback, reported performance 99, accessibility 100, LCP 1958 ms, CLS 0.00013 and total blocking time 0 ms with no run warnings. The comparison Edge baseline was 1808 ms and 100.22 kB compressed JavaScript. The new build is 100.97 kB. The browser versions differ and an earlier Chrome run on a nearly identical build measured 1819 ms. The observed margin below two seconds is small. No hosted timing, field INP or device frame rate is available.

The short local model rerun passed after separating prefilter rejection from actual classifier invocation. Eight commentary lines averaged 1296 ms with a maximum of 1473 ms. This does not supersede the independent moderation failure.

For a real interruption drill on an isolated host with port 11434 free, configure OLLAMA_NO_CLOUD=1, KRIK_LOCAL_AI=1, OLLAMA_MODEL and the installed model directory. Run `node scripts/model-recovery.mjs /path/to/ollama`. The script starts its own loopback server and uses a disposable database. In WSL2, delivery two committed during the outage, immediate retry was deferred, and both lines were stored exactly once after restarting the service.

The [release review](RELEASE.md) maps the mandatory routes, feature evidence and remaining gates. The release is blocked on moderation quality, authorization for hosted verification, and physical device and push evidence.

## Vercel output and match presentation

The production alias resolved to the ready deployment of a53577d. Its Vercel build log showed `dist/web/index.html`. Public GET requests returned 200 for `/web/index.html` and `/server.js` and 404 for the root, the HTML's root-level asset URL and `/api/health`. This identifies the published build directory as `dist`. The repository now declares `dist/web`. The public deployment still requires a verified HTTPS backend.

| View | Issue found in baseline Chrome capture | Implemented change and check |
| --- | --- | --- |
| Live | Score sat between secondary panels on desktop and commentary followed all batter figures | Full-width innings scoreboard and a single delivery section. Chrome showed both teams and verified clickable ball replay. |
| Match | Timeline and scorecard competed with the scoreboard and latest commentary | Shared score above the layout. Scorecard jump and timeline stay available and the reading fixture confirmed lines match delivery IDs. |
| Predict | Repeated the whole Live column while the pick and standings sat in the side column | Main column for prediction and standings with compact score context. The isolated fan flow registered and placed a pending pick. |
| Chat | Repeated the score and batting detail next to the conversation | Main column for chat with the compact score. Linked message flow passed using an isolated classifier fixture. |
| Ask | Short questions and pinned evidence competed with the full dashboard | Main column for questions and evidence. Chrome verified initial answers, follow-ups, voice fixture and earlier-answer order. |

The audit used score-first hierarchy and separate scorecard and commentary navigation as usability references. The implementation keeps Krikbuzz Live's own palette, content and layout. [Cricbuzz live scores](https://www.cricbuzz.com/cricket-match/live-scores).

`node scripts/views.mjs` passed all five destinations at eight widths in both themes with Chrome 159. `--reading-fixture`, `node scripts/offline.mjs --access`, `--chat-fixture` and `--voice-fixture` passed. The rewind fixture now returns from Chat to Live before sampling the scoreboard. It verified the same score and cursor offline. Keyboard and reduced-motion checks passed at 320 and 1440 pixels. Before and after contact sheets are in `dist/before72` and `dist/after72`. Fixtures do not establish actual device permissions or provider delivery.

`node scripts/deployment-smoke.mjs http://localhost:3000` passed built assets, readiness, replay and a subsequent new ball compared to committed HTTP history. Ubuntu passed all 38 tests and the native PostgreSQL and Redis recovery check. Lighthouse 12.8.2 simulated mobile on loopback measured 99 performance, 100 accessibility, LCP 1.81 s, CLS 0.0076, and total blocking time 0 ms. Final JS was 101.01 kB gzip versus 100.97 kB previously. An initial run during other testing measured 2.11 s LCP. The final run reserved commentary height and ran after the browser matrix. These are lab measurements. Hosted performance and current cross-browser and physical-device coverage remain pending.

## Checkpoints 73–77 · 23 December 2026

73. Read Vercel team, project environment metadata and integrations. Hobby, no project variables or connected integrations found. See OPERATIONS.md for provider constraints. No hosted data plane tested.

74. With npm start running, node scripts/deployment-smoke.mjs http://localhost:3000 passed asset isolation, health, ordered socket replay and the next committed ball. Local vercel.json selects dist/web and package.json requests Node 22.x. Repeat curl.exe -s -o NUL -w "%{http_code}" against https://krikbuzz-live-rust.vercel.app/ and each path. Root and /api/health returned 404, /web/index.html and /server.js 200, /AGENTS.md, /PROGRESS.md and /REQUIREMENTS.md 404. No production settings changed.

75. Windows npm run check and Ubuntu npm ci followed by npm run check passed 39/39 each. npm audit --audit-level=high reported zero vulnerabilities on Windows. Ubuntu node scripts/native.mjs /opt/test/usr/lib/postgresql/16/bin /opt/test/usr/bin/redis-server passed migrations, role checks, restart, writer exclusion, lock loss and Redis restart. Both sockets received 1–5 once each including 4 during the outage. The outbox drained. Hosted reliability, monitoring and performance remain unmeasured.

76. src/routes.ts, src/app.ts, src/auth.test.ts and .env.example separate production posting approval from inference. With local Ollama qwen2.5:1.5b (65ec06548149), node scripts/model-check.mjs passed bounded answers, stored highlights and eight commentary deliveries averaging 1474 ms with a 2306 ms maximum. node scripts/evaluate.mjs failed quality despite exiting zero. False rejections by group were English 4, Hindi 2, Telugu 6, mixed 4 and adversarial 5 out of six legitimate examples each. One of 30 abusive examples passed in Telugu. No unavailable results. Reusing this set cannot establish independent accuracy.

77. Inspect GitHub Actions job 157616962187. To reproduce on Windows, run git -c core.autocrlf=true checkout-index --all --prefix=dist/after77/ with a fresh destination, enter that directory and run ../../node_modules/.bin/prettier.cmd --check src web scripts. The same export without .gitattributes produced 91 warnings. With the LF rules it passed. This isolates checkout behavior on the indexed sources. The full working tree passed separately.

Browser evidence for 76–77. Set EDGE_PATH to the Chrome executable. Run node scripts/views.mjs and node scripts/offline.mjs separately with each of --access, --outage, --chat-fixture, --rewind-fixture and --voice-fixture. Chrome 159 passed all five modes. Inspected five contact sheets across eight widths in both themes. 80 access checks passed. After 30.1 seconds of disruption the client recovered 13 deliveries with exact history. Seeded offline restoration, chat and simulated voice tests provide fixture evidence only. With the separate Puppeteer installation, node scripts/keyboard.mjs dist/lab51 passed in Chrome and Edge 159 at 320 dark and 1440 light, including replay. Both browsers use Chromium.

## Current candidate after the checkpoint audit

Windows clean copy and Ubuntu WSL2 each passed npm ci and npm run check with 41 tests, including disposable VAPID preflight and rejection of the parent output directory, a source map and a stray server.js. Windows npm ci reported zero known vulnerabilities and an ESLint deprecation. Use the root vercel.json in clean copies. The build requires the frontend output directory and checks the files before creating the offline shell. The workflow now checks tracked file boundaries. Local PowerShell controls accepted .env.example and rejected all ten private/generated path samples. Hosted CI for this revision remains unverified.

Ubuntu ran node scripts/native.mjs /opt/test/usr/lib/postgresql/16/bin /opt/test/usr/bin/redis-server against disposable services. PostgreSQL and Drizzle preflights passed. Both hubs received events 1–5 exactly once, including 4 during the Redis interruption. Redis PING, outbox recovery, writer exclusion and lock loss passed. Across the hubs 20 questions were accepted and two rate limited during the outage. The separate node scripts/restore.mjs embedded restore returned 270 deliveries through sequence 271.

Chrome ran node scripts/offline.mjs once each with --fan, --chat-fixture, --access and --outage. All four passed locally, including 80 layout checks and exact recovery after a 30.10 second interruption. node scripts/measure.mjs 4 recorded 40, 200 and 400 local receipts with maxima of 20.68, 8.86 and 17.73 ms respectively. No recorded misses, duplicates, ordering errors or late callbacks. This short run overlapped other work. The expanded node scripts/deployment-smoke.mjs check passed against an isolated loopback instance built from the clean copy. No hosted capacity inference follows.

With loopback Ollama qwen2.5:1.5b, cloud disabled, run node scripts/preflight.mjs model, node scripts/model-check.mjs and node scripts/evaluate.mjs separately. The last command now returns a failure for any wrong verdict or unavailable decision. The retained prompt plus additional targeted Hindi, Telugu and Roman-script rules rejected all 30 harmful examples on the reused sample, but also 21 of 30 benign examples. Eight decisions were filtered before inference. All six benign Telugu examples were rejected. This is a failed moderation evaluation. No independent speaker review occurred.

An experimental alternate prompt allowed 14 harmful examples and was discarded. Concurrent local builds and tests coincided with model timeouts on highlights and two direct classifier calls. A subsequent run passed the short model checks with eight lines averaging 1268 ms and maximum 1423 ms. Neither run certifies sustained production inference. Keep posting approval unset.

## Staging branch verification

[Hosted run 51368546979](https://github.com/virat9999/krikbuzz-live/actions/runs/51368546979) passed on both Windows and Ubuntu at edbbf86, including Windows browser recovery and native PostgreSQL and Redis on Ubuntu. Authenticated preview checks returned 200 for the shell, JavaScript, CSS, manifest and worker. The server bundle and private documents were absent. The preview health route returned 404. This is frontend evidence only.

For independently labelled diagnostics use node scripts/evaluate.mjs path/to/samples.json with an opted-in local model. Input groups are triples containing a group name, benign strings and harmful strings. Keep raw samples outside version control. The command reports aggregate counts and fails on any misclassification or unavailable verdict.

We sampled ten examples per label per language from [English OLID, Zampieri et al.](https://huggingface.co/datasets/christinacdl/OLID_2019_Test_Set), [Hindi Multilingual HateCheck, Röttger et al.](https://huggingface.co/datasets/Paul/hatecheck-hindi) and [Telugu Hate Speech, Marreddy et al.](https://huggingface.co/datasets/mounikaiiith/Telugu-Hatespeech). The latter two datasets are CC BY 4.0. We used the test subsets, selected Hindi cases with agreement between gold and majority, removed duplicate strings, links, mentions and multiline inputs, and sampled lengths 5–180. Hate and offense labels differ from cricket moderation rules. Treat these as diagnostics only.

Qwen2.5 1.5B initially rejected 29/30 externally labelled negatives and accepted 0/30 positives for abuse. After Indic shaping normalization and contextual cricket instructions, incorrect rejections fell to 27/30 on the same cases. Harmful approvals remained 0/30. The earlier cricket set went from 21 to 13 false rejections with no harmful approvals. Both evaluations failed. Posting remains disabled pending independent in-domain validation.

### Follow-up on multilingual diagnostics

A second disjoint 60-case sample exposed one Telugu harmful approval after stripping shaping controls. It also produced 29 incorrect rejections. The candidate therefore restores the original format-control rejection before publication. This can block legitimate Indic text containing a joiner. Keep posting disabled. Retain the contextual cricket prompt and require a fresh independently adjudicated cricket set before changing the gate.

To reproduce selection, use the English train.json test mirror, Hindi test.csv and Telugu Hatespeech_test.csv. Filter as above, sort unique strings in PowerShell and use Get-Random -Count 10 with seeds 7921 and 7922 for negative and positive labels. Exclude those texts before the second draw with seeds 7931 and 7932. These are small selected samples. Rechecking the same items is regression evidence only.
