# Krikbuzz Live • acceptance contract

Full Stack Developer / Build, India AI Open 2026. The supplied dashboard is the source for the endpoints and marks. Preserve the assigned name and exact paths. Resolve a later conflict against the authenticated brief and record the change. Extra fields and endpoints must remain backward compatible.

## Contract

| Request | Required behaviour |
| --- | --- |
| GET /api/health | 200 with exactly {"status":"ok"}. Use a separate readiness probe for dependencies. |
| POST /api/auth/signup | JSON {email,password,name} returns {token,user}. |
| POST /api/auth/login | JSON {email,password} returns {token,user}. |
| GET /api/matches | Discover the always-live match with string id demo. |
| GET /api/matches/:id/balls?since=<seq> | {"balls":[...]} containing every delivery strictly after seq in ascending order. |
| WebSocket /ws?matchId=<id>&since=<seq> | Native socket. Each delivery has top-level "type":"ball" and integer "seq". Replay before live events. |
| POST /api/matches/:id/predictions | {innings,over,bucket}. Accept exactly "0-5", "6-10", "11+". |
| GET /api/matches/:id/leaderboard | Return current rankings and broadcast changes when settled. |
| POST /api/matches/:id/chat | {text}. Moderate, persist and broadcast approved messages to that match only. |
| POST /api/matches/:id/ask | {question} returns {"answer":"..."}. Optional evidence may accompany answer. |
| POST /api/matches/:id/simulate | Admin only. Use the same safe writer as automatic play. |

Use Authorization Bearer tokens on protected HTTP routes. Public viewing, replay and live score socket must work incognito. Keep match questions usable by guests with abuse limits unless the published contract changes. Require fans or admins for predictions and chat. Document unspecified payloads and choices in README with runnable examples. Use JSON errors, consistent status codes and no stack traces. Reject malformed cursors, oversized bodies, invalid integers, invalid buckets and unknown matches. Distinguish 401, 403, 404, 409, 422 and 429. Never silently truncate replay.

## Mandatory scoring

- M1 • 10. Sign up, sign in, safe fan and admin separation. Test forged roles, expired or malformed credentials, duplicate email and fan attempts to simulate.
- M2 • 12. Persist each ball before release. A server-owned simulator runs unattended under demo, including with no viewers. Aim for 2.5 seconds per event, never more than 3 seconds during normal play, including match changes. Loop forever. Correct runs, wickets, legal overs, run rates, individual scores, strike and target.
- M3 • 20. Test 50 concurrent fans against the live link. Every connected client must receive each live ball within one second. Reconnecting clients receive all missed sequences once, in order, before newer ones. Target under 500 ms and test 100 clients separately. Report misses and slowest receipt, not just averages.
- M4 • 15. Predict the upcoming over while open. One pick per fan, innings and over per game. Lock at its first delivery, including an illegal ball. Settle after six legal balls, counting extras. Exact bucket 10, adjacent 3, otherwise 0. Test 5/6/10/11, competing requests, retries and crash recovery. Show pending, locked, won and closed states.
- M5 • 10. Live per-match fan chat. Enforce five messages per rolling 10 seconds per user across instances. Reject the sixth with 429. AI moderation must reject abuse with 422 before publication. Test multi-tab spam, repeated messages, Unicode abuse, harmless cricket banter and provider failure.
- M6 • 18. One LLM commentary line per delivery, based only on that delivery. Never hold up the score. Ask the match uses stored data only. Give factual answers with supporting deliveries. Explicitly refuse unavailable facts. Test ties, empty innings, ambiguous names, malicious instructions and stale responses.
- M7 and engineering • 15. Mobile-first accessible UI, contract and unit tests, genuine commits, docs and reproducible setup. Every feature must work on the deployed link to earn credit.

## Additional scope

Good-to-have G1 uses Redis Pub/Sub across two active socket instances. Prove fans connected to different processes get identical events. G2 generates an AI innings summary with exactly three verified highlights at innings end. Preserve it after rollover. If fewer than three notable plays exist, use supported innings facts rather than inventing events.

Bonus targets are wicket Web Push, installed/offline PWA scorecard and voice Ask the match with editable transcript and keyboard fallback. Request permissions on user action only. Support denial, revocation, expired subscriptions, duplicate notifications and unsupported browsers. The brief lists +30 for a working bonus. Do not assume +30 per feature.

## What the fan sees

1. On opening, show teams, innings, score, overs, chase equation, run rate and live status within one glance. Then recent balls, active batters, bowler, latest commentary and the next prediction. No marketing splash or forced sign-in to read.
2. Smart Catch-Up compares the last verified cursor with the recovered state. Show exact runs, wickets, deliveries, boundaries, standout moments and links to missed plays. Keep tracking live play. Split summaries at innings and game boundaries. First visit is not a disconnect. A zero-event return needs no card.
3. Ask the match links numerical claims to their source deliveries and snapshot. Support top scorer, sixes, wickets, partnerships, last five overs, most expensive completed over, chase requirements and clearly labelled what-if scenarios. Offer follow-ups and a concise refusal when unsupported.
4. Match Pulse shows the last 12 legal balls with accompanying extras, partnerships, scoring by over, phase and required versus current rate. Explain every indicator. No fabricated win probabilities. Time Machine restores the score at any delivery, filters wickets, boundaries or last over, and keeps a visible Return to Live action and unread count.
5. Data Saver reduces transfers, disables cosmetic updates, defers charts, reactions and older commentary. Never skip score events. Diagnostics is a secondary drawer with actual socket round-trip, last contiguous seq, gaps, recovered count and last sync. A local reconnect demo affects that browser alone.
6. Predictions show form, deadline, streak, accuracy, rank change and last five results. Reveal real community proportions after lock. Chat supports delivery references, replies, reactions, timestamps, historical messages and scroll preservation. Enforce moderation and spam controls on all entry paths. Optional delivery styles must stay factual. Do not display fake fans or activity.

## Midnight Teal • locked

| Token | Dark | Light |
| --- | --- | --- |
| Canvas | #080F1C | #F5F7FA |
| Surface | #101B2D | #FFFFFF |
| Raised | #17253A | #EEF3F8 |
| Primary action | #2DD4BF | #0F766E |
| On primary | #080F1C | #FFFFFF |
| Main text | #F1F5F9 | #0F172A |
| Secondary text | #A3B3C8 | #475569 |
| Links / four | #60A5FA | #2563EB |
| Six | #C4B5FD | #6D28D9 |
| Wicket / error | #FB7185 | #BE123C |
| Connected / positive | #34D399 | #047857 |
| Extra / warning | #FBBF24 | #92400E |

Follow system preference with a saved light/dark override. Use navy text on bright teal. Label every state and ball outcome in text. Dot balls and ordinary runs stay neutral. Start with self-hosted, licensed Inter Variable, system fallback and tabular figures. Body 16px, secondary 14px, score 44–64px responsive. Use an 8px spacing rhythm with 4px adjustments. Aim for 44px controls and clear focus. Use local lightweight SVGs.

One subtle navy-to-deep-teal gradient on the scoreboard. A restrained teal-blue accent may identify Ask. Translucency belongs on sticky navigation only, with opaque fallback. Keep commentary, tables, chat and forms solid. Use dividers instead of nested cards. Avoid excessive pills, shadows, decorative charts, glow and continual motion. A short boundary or wicket transition must never obscure the score. Respect reduced motion. Check gradient extremes, overlays, focus rings and both themes against WCAG 2.2 AA. Normal text ≥4.5:1, large text and essential controls ≥3:1 where applicable.

Android PWA has five destinations — Live, Match, Predict, Chat, Ask. Match contains scorecard, replay and commentary. Predict includes standings. Profile and diagnostics open on demand. Handle safe areas, keyboard, large fonts, landscape and thumb reach. Desktop keeps the same data and selection, with compact statistics on the left, score and timeline central, interaction on the right. Collapse progressively on tablets. Avoid duplicate sockets across layouts. Add labelled keyboard shortcuts outside text fields. Announce score updates politely without reading all chat. Provide loading, offline, resyncing, empty, permission-denied, locked and retry states.

Budget initial compressed JS under 150 KB. Aim for LCP under 2 s, INP under 200 ms, CLS below 0.1, Lighthouse mobile performance and accessibility ≥95, smooth 60 fps on supported hardware. Report test conditions. Lab checks cannot establish real-user INP. Test 320, 360, 390, 768, 1024 and 1440px, zoom, touch, keyboard and throttled networks. Record any real Android testing separately from emulation.
