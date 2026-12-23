# Operating Krikbuzz Live

## Hosting decision

Prefer one owner-controlled Linux host with a public HTTPS reverse proxy, two loopback API ports and separate supervised workers. Serve Vite assets from the APIs to keep authentication, the service worker and sockets on the same origin. Keep PostgreSQL, Redis and cloud-disabled Ollama on private interfaces. This matches the tested process model. One host is a single failure domain. No provider has been provisioned or load-tested.

| Candidate | Documented limits and fit |
| --- | --- |
| Oracle Cloud Always Free A1, conditional lab candidate | [Compute](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) describes 1,500 OCPU-hours and 9,000 GB-hours monthly, equivalent to 2 Arm OCPUs and 12 GB RAM, with 200 GB total block storage including boot. Capacity can be unavailable and idle instances can be reclaimed after a seven-day evaluation. [Account verification](https://www.oracle.com/cloud/free/faq/) requires a supported card and may place temporary holds. [Network pricing](https://www.oracle.com/cloud/networking/virtual-cloud-network/pricing/) includes the first 10 TB of monthly outbound data. |
| Render Free, rejected for always-on play | [Service limits](https://render.com/docs/free) include 750 shared hours monthly, sleep after 15 minutes without incoming traffic and roughly one minute to wake. Free Postgres has 1 GB and expires after 30 days. One free Key Value instance loses data on restart. [WebSockets](https://render.com/docs/websocket) share the public HTTP port without a fixed duration cap. [Plan bandwidth](https://render.com/docs/outbound-bandwidth) is shared. Without payment details, exhausting allowances can suspend service. The [compute table](https://render.com/docs/compute-plans) lists free web at 0.1 CPU and 512 MB, Postgres at 0.1 CPU and 256 MB with 100 maximum connections, and Key Value at 25 MB with 50 connections. Hobby includes 5 GB outbound monthly. Account-specific verification requirements and maximum concurrent WebSockets remain unconfirmed. No bundled local inference capacity was established. Render advises against production use of free instances. |

Render’s [published small-business example](https://render.com/articles/how-much-does-cloud-application-hosting-cost-for-small-businesses) estimated about $13 monthly for one always-on starter service and a small database before growth. That excludes the second hub, Redis and inference. A split deployment would also need a compatible private inference transport and proxy configuration. Do not expose the loopback Ollama port.

On a VM there is no managed AI request quota or managed SQL/Redis connection allowance. CPU, disk, Redis memory, PostgreSQL max_connections, proxy limits and 150 sockets per application process bound the installation. Reserve resources for the simulator before testing the model. The observed Windows CPU timings do not predict Arm throughput. Require a native Arm install, 34,560 lines per day plus moderation, and a measured staging run before accepting a free VM. If unavailable, price a dedicated long-running host with the same topology and obtain explicit cost approval first. Confirm provider terms for the competition and any commercial use with the owner. Neither free capacity nor commercial eligibility is guaranteed.


## Staging and production

### Vercel build and the public 404

The ready production deployment for commit a53577d served `/web/index.html` and `/server.js` with HTTP 200, while `/`, the root-level asset paths and `/api/health` returned 404. Vercel published the compiled `dist` tree. Vite put the HTML in its `web` subdirectory and emitted absolute asset URLs, so the deployed filesystem layout could not serve the page. The Vercel project also reported Node 26.x. The repository configuration selects Vite, `npm ci`, `npm run build`, and `dist/web`, and the package specifies Node 22.x. Use the repository root, and verify the project settings and build logs at rollout. [Vercel project configuration](https://vercel.com/docs/project-configuration/vercel-json).

The compiled browser calls `/api/...` and `/ws` at its own origin. The static output contains neither route. Keep the existing API and simulator running on a persistent host with PostgreSQL, Redis, Ollama and supervised workers. If Vercel remains the public origin, map only the API and socket paths to a verified HTTPS backend. Confirm WebSocket upgrades and ensure the trusted proxy preserves the public hostname for origin validation and supplies a verified client IP for rate limits. Never forward arbitrary client-supplied forwarding headers. Vercel Functions support WebSockets with a connection lifetime bounded by function duration. The existing simulator and other continuous workers still require separate supervision. [Vercel rewrites](https://vercel.com/docs/routing/rewrites) · [Vercel WebSockets](https://vercel.com/docs/functions/websockets).

Verify the backend HTTPS origin before rollout. Run `node scripts/deployment-smoke.mjs https://your-stage-origin` against the full staging origin. It checks the generated assets, health and readiness, compiled server file isolation, ordered replay and receipt of a newly committed ball. Once routing is live, repeat against the public alias and run the browser and load tests. Inspect which deployment the alias targets before and after rollout. Avoid a catch-all HTML rewrite because this app uses in-page sections and the smoke probe must see missing API or private paths return 404.

The existing project had Web Analytics disabled during inspection. Consider enabling analytics on a confirmed Hobby plan within its 50,000 monthly events and standard Speed Insights within its team-wide 10,000-event rolling allowance. Verify that the scripts and event endpoints work on the actual public origin after the app is ready. Treat analytics on other billing plans, telemetry settings and additional packages as rollout configuration. [Web Analytics pricing](https://vercel.com/docs/analytics/limits-and-pricing) · [Speed Insights pricing](https://vercel.com/docs/speed-insights/limits-and-pricing).

Keep independent hosts, origins, keys, databases, Redis and alert subscriptions per environment. Set NODE_ENV=production for both. Use the variable names in .env.example with an OS secret store and separate service identities. Do not expose secrets to Vite, log request bodies or include credentials in command lines. Leave the API bound to loopback. Point the public proxy to two processes on ports 3000 and 3001. This example assumes a locally managed nginx TLS virtual host with a valid certificate, private key and only the configured hostname accepted.

```nginx
# http context
map $http_upgrade $krik_connection {
    default upgrade;
    '' close;
}
upstream krik {
    least_conn;
    server 127.0.0.1:3000;
    server 127.0.0.1:3001;
}
# Inside the HTTPS server
location / {
    proxy_pass http://krik;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $krik_connection;
    proxy_read_timeout 90s;
    proxy_buffering off;
}
```

1. Build an immutable release on the target OS with `npm ci`, `npm audit` and `npm run check`. Keep the prior artifact and configuration. Include dist, scripts, sql and runtime dependencies. Exclude local profiles, evidence, test clusters and environment files. Serve only dist/web.
2. Quiesce writers before a schema change. With PostgreSQL credentials supplied through restricted service files, run `pg_dump -Fc -d service=krik_backup -f backup.dump` to an encrypted private location. Verify `pg_restore --list backup.dump` and restore to an empty isolated database using `pg_restore --exit-on-error --single-transaction --no-owner --no-acl -d service=krik_restore backup.dump`. Reapply reviewed privileges. Check the migration journal, highest sequence, snapshot and replay before proceeding. Protect the matching push storage key separately. Schedule daily off-host backups and test restores. The automated native check exercised a stopped-cluster restore only.
3. Run `npm run migrate` twice with MIGRATION_DATABASE_URL, then `node scripts/preflight.mjs drizzle`. Remove migration credentials. Restrict runtime roles to needed schema, table and sequence privileges. Do not grant ownership or CREATE. Account for up to 12 connections per Node pool and leave administrative headroom.
4. With DATABASE_URL and the appropriate process secrets, run each relevant check separately using `node scripts/preflight.mjs postgres`, then redis, origin, model and push. APIs share JWT_SECRET_HEX, PUSH_STORAGE_HEX, VAPID_PUBLIC_KEY and PUBLIC_ORIGIN. Keep the two hex secrets independent. Pass REDIS_URL to the relay and APIs. Keep VAPID_PRIVATE_KEY and VAPID_CONTACT on the push worker. Run cloud-disabled Ollama on loopback with a verified local model. Set KRIK_LOCAL_AI and OLLAMA_MODEL for APIs and the commentary worker.
5. Supervise one `npm run simulator`, one `npm run relay`, one `npm run worker`, the two `npm start` processes with distinct PORT settings, and one `npm run push-worker` only after approved device testing. Restart on failure with bounded backoff. Check /api/health for process liveness and /api/ready for fresh writes using the configured Host. Verify both sockets replay, signed-in fan restrictions and the worker queues before moving traffic.
6. If readiness fails, inspect the simulator session, last committed sequence and database connectivity. For slow sockets compare both hub cursors, Redis subscriptions and outbox backlog. For missing lines run `node scripts/queue.mjs` and inspect age, leases and exhausted jobs. Stop rollout on accumulating backlog, duplicated deliveries or a failed security gate. Observe CPU, disk, RSS, HTTP status counts, PostgreSQL connections and Redis memory without logging message bodies or tokens.
7. For rollback drain both hubs, stop writers and preserve the failed database. Reuse the prior artifact only with a compatible journal. Older versions can reject a later migration. Otherwise validate a new restored database, reconcile writes after the backup and get owner approval before cutover. Restart one writer first, verify readiness, replay and alerts, then route traffic. Never overwrite a live database during rollback.

## Device acceptance

On an authorized HTTPS staging origin, record device, browser, build, sequence and timestamps. Use disposable fan accounts. Keep any subscription endpoint and transcript private.

- Install on Android Chrome, verify launcher icon and standalone launch, rotate, zoom and check all five destinations. Tab through forms and exercise TalkBack. Return from background and confirm a fresh score.
- Deny microphone access, submit with the keyboard, then grant by explicit action and edit a spoken query. Check cancel and delayed results.
- Enable airplane mode, reopen the saved score, verify saved time and offline status, then reconnect after short and long gaps. Confirm exact replay and no repeated catch-up after refresh. Update the shell, close all old tabs and verify the new build loads.
- Deny notifications first. On an opted-in test device subscribe to wickets, verify owner and expiry in SQL and receive an actual alert in foreground, background and with windows closed where supported. Tap to focus the app. Confirm one notification per wicket. Compare with a second unsubscribed device. Turn alerts off, confirm server deletion and check the next wicket is silent. Check 404/410 cleanup and permission revocation. OS battery policy or a force-stopped browser can prevent delivery. An accepted push request alone is insufficient.

## Hosting decision for checkpoints 73–74

Keep Vercel as the frontend target. The checked Hobby project has no configured environment variables or connected storage integrations. [Daemons](https://vercel.com/docs/daemons) provide background execution only, with no inbound traffic, preview execution or persistent disk. The smallest worker running for 30 days needs 720 hours at 1 GiB. The [Hobby allowance](https://vercel.com/docs/daemons/limits) is 420 GB-hours and five active CPU-hours monthly. A short evaluation could fit the memory budget, but exhaustion stops workers. [Function sockets](https://vercel.com/docs/functions/websockets) also require reconnects across invocation limits.

A separate persistent Linux host can run the existing services behind TLS with PostgreSQL, Redis and private inference. [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) depends on available capacity and idle reclamation. [Render Free](https://render.com/docs/free) has inactivity spin-down. Neither was provisioned. At one delivery every 2.5 seconds, plan for 34,560 commentary requests daily before retries and interactive traffic. Neither [AI Gateway credits](https://vercel.com/docs/ai-gateway/pricing) nor [Gemini rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) establish that capacity. Hosted inference needs a tested adapter and renewed moderation evaluation.

Before rollout, verify the backend directly, then verify routing for /api and /ws from the public origin. Test WSS upgrade and replay through the actual proxy. Publishing dist/web alone leaves those routes unserved. Reject any release that serves /server.js or private files.

## Preview and firewall maintenance

The project firewall denies root-level server bundles, maps and private file extensions, with an exception for the service worker. It also denies environment-file paths. Verify the worker and hashed assets return 200 and the server bundle returns 403 or 404. An edge denial does not remove files from older deployments or repository history. Keep the rule active when promoting a clean build. Require authenticated preview verification and direct backend smoke before promotion. A successful frontend build cannot establish simulator continuity or WSS routing.

For staging, use a host with restricted SSH, private persistent storage and a public DNS name. Confirm free account capacity and terms before provisioning. Do not configure API rewrites to an unverified target. The public origin, proxy host, secure WebSocket endpoint and worker scope must agree. Run the existing restore and independent service checks before enabling traffic.

[Railway Free](https://docs.railway.com/reference/pricing/free-trial) also has sleep behavior and limited per-service memory. It cannot establish independent continuous inference for this candidate. The front end can be staged on Vercel, but a deployment still needs a verified backend. On a single host, validate the existing same-origin reverse proxy topology and worker supervision first. Avoid pointing the public hostname at an incomplete backend.
