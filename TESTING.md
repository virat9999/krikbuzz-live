# Verification notes

Local Windows checkout, 21 December 2026. Node 22.13.0. No commit was available for this working tree. All measurements below are local.

An extended run with `node scripts/measure.mjs 48` recorded 2,400 receipts at 50 clients and 4,800 at 100. Respective p50/p95/p99/max values in milliseconds were 4.70/7.76/10.51/11.26 and 5.59/12.96/17.87/20.19. Maximum write intervals were 2523.69 and 2537.90 ms. Both runs had zero missing, duplicate, out-of-order, unexpected or over-one-second deliveries and zero socket errors. Timing boundaries are described below.

## Repeat the checks

- Run `npm run check` for strict server and browser type checks, a Vite production build, Node tests, ESLint and Prettier. The latest clean offline Windows run passed 31 tests. Vite reported 97.52 kB gzip for initial JavaScript. Rollup removed two unrecognized optimization annotations from Zod.
- Run `node scripts/offline.mjs` with Edge installed. Set EDGE_PATH if needed. The test starts a temporary embedded match and an isolated browser profile. It reopens the same origin with a proxy refusing the app and API. The second launch showed 1/0 after 0.3 overs and Offline. The app shell cache excluded API requests. This is a browser simulation of an outage.
- Run `node scripts/offline.mjs --access` to check Escape focus restoration with a synthetic keyboard event, Data Saver pressed state and all five navigation sections at 320, 360 and 1280 pixels in both themes. All 30 combinations passed the document-width and active-section checks. This does not test a screen reader.
- Run the same command with `--fan`, `--chat-fixture` or `--recover`. The fan path checks signup, a pending pick and no notification permission change. The chat fixture substitutes model transport in the isolated test process only. The reconnect test drops one tab for seven seconds and observed three recovered deliveries, an RTT and no first-visit card. Widths were 1280 and 360 CSS pixels. The earlier sample shell also passed reflow checks at 320, 360, 390, 768, 1024 and 1440.
- Run `node scripts/offline.mjs --outage` to break the socket and return HTTP 503 for 30 seconds. The latest run observed five blocked requests. The database advanced from 2 to 14 during the interruption. After reconnect backoff, diagnostics reported 13 recovered deliveries, zero gaps and a cursor matching a fresh database read.
- Run `node scripts/restore.mjs` to generate 270 accelerated deliveries, close PGlite, copy the directory and restore to a fresh path. REST matched the full history across two games. A WebSocket replayed 2 through 271 with a second reader paused. This checks local cold restore and concurrent progress. It does not establish native PostgreSQL recovery or socket buffer exhaustion.
- Run `node scripts/measure.mjs 12` for two successive local fan groups. Each uses a fresh in-memory PGlite database and actual WebSockets. The harness drives the due-time writer and triggers a hub wakeup. It compares client sequences against stored rows. It measures from the writer promise resolving to the Node message callback using one process clock. Database commit acknowledgment delay, remote network, TLS, Redis transport and browser rendering are outside that interval.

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

## What still needs verification

- A clean Windows copy passed npm ci --offline using the populated local cache and then npm run check. A path containing a hash character failed Vite resolution. The cached lockfile has incomplete optional packages for other platforms. Regenerate against a reachable registry and verify Linux CI, security advisories and the deprecated ESLint version.
- Real PostgreSQL, Drizzle migration and restore, separate API processes, Redis outage, TLS, long-duration tests, slow readers and deployed 50/100-client timing remain open. Check that a second simulator exits and that a lost lock stops writes.
- No real model responses, moderation accuracy, multilingual evaluation, throughput or provider budget have been established. Test the backlog at 34,560 deliveries per day before enabling continuous inference.
- Web Push registration and delivery tests used a fixture sender. No real notification was sent. A crash after claiming a notification can lose that alert. Test permission revocation, actual delivery, Android installation, browser voice input and denial on supported devices.
- Keyboard, screen reader, contrast, zoom, device performance, Lighthouse and real-user metrics need a full audit. Inter uses self-hosted static weights pending the variable font.
- No hosted URL or release declaration is provided.