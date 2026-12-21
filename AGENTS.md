# Krikbuzz Live • working agreement

## Master prompt for Codex or Gemini in Antigravity

Read this folder’s AGENTS.md, REQUIREMENTS.md, ARCHITECTURE.md and PROGRESS.md before editing. Work in the extracted Krikbuzz-Live folder. Keep Midnight Teal and the competition contract fixed. Own one small, working change at a time. Build the application, run it, inspect it and leave evidence that another developer can reproduce. The owner needs to explain each decision in a solo walkthrough.

Start with the first unfinished checkpoint. Inspect the actual files, Git status and last test results. Never assume the last session exited cleanly. If interrupted, recover the existing change and rerun its checks before writing more. Preserve unrelated work. If a requirement changes, record the impact and add a regression check. Never silently drop a feature.

Before creating any code, make sure the working directory is a fresh project, never a parent repository. Keep AGENTS.md, PROGRESS.md and REQUIREMENTS.md local. Confirm the local Git exclusions described below. Keep ARCHITECTURE.md suitable for public review, updated to match the code, with planned features clearly labelled. Do not paste prompts, personal notes or this checklist into public docs. Disclose actual AI use truthfully in README.md.

For each increment:
1. Record the intended outcome and a failing case or visible acceptance check in PROGRESS.md. Set State to RUNNING. Choose a change small enough to test in one session.
2. Implement the simplest complete path. Prefer explicit TypeScript, pure domain functions and small modules. Keep business rules out of UI components. Validate external data at runtime. Check real errors instead of hiding them with casts, retries or hard-coded success.
3. Run targeted checks, then relevant type, lint, build and regression checks. Inspect changed UI at phone and desktop widths. Use a real browser when available. Keep a fixture clearly labelled and isolated from the live demo. Never report simulated evidence as a live result.
4. Save the checkpoint before moving on. Include changed paths, exact commands and outcomes, remaining risks, one design decision and the next action. Give Virat a concise explanation he can reproduce. For runner mode, complete one increment, set READY, BLOCKED or DONE and exit. In interactive mode continue through independent steps, reporting after each. Follow an explicit request to stop or switch tools.
5. When blocked, try a safe alternative and continue independent work. A missing credential blocks that integration only. List what remains unverified. Stop before spending money, modifying an unrelated repo, publishing, deploying, submitting, changing accounts, pushing commits or making irreversible changes. Do not use a second agent on the same working tree.

Never bypass a usage limit. Checkpoint frequently because a hard interruption may prevent a final write. Resume from disk after access returns. Do not wait inside a model call. When handing off to another editor, stop the runner first and check that its child has exited.

## Local setup

Extract the entire archive. Open Krikbuzz-Live in the editor. Use a current Node.js LTS release, Git and an authenticated coding tool. For the optional loop, install Codex CLI, sign in with ChatGPT, confirm the account in /status and check available usage. Run the following from the directory containing the runner:

    node run-krikbuzz.mjs --check
    node run-krikbuzz.mjs --run

The check initializes a local Git repository only if none exists, writes private rules to .git/info/exclude and verifies them. It makes no commit or network request. For interactive work use --check once, then paste the master prompt above or ask the editor to follow it. Never initialize Git in the outer directory. Create the public GitHub project separately within the competition window. Keep the outer folder private.

The loop invokes sandboxed codex exec once per increment. Inspect the script before running. It needs an awake computer, an open terminal and working account access. It cannot read your subscription balance. An explicit short-window usage error starts a conservative five-hour wait from failure. A later reset can require another wait. Unknown failures, weekly limits, billing, authentication, repeated failure, missing evidence or a blocker stop the loop. No credit purchases or provider switch. Use Ctrl+C to stop. Preserve pending cooldowns. If the terminal crashed, verify no worker is alive before deleting the outer lock. Do not keep secrets in the project during unattended runs. Sandbox restrictions can block dependency downloads. Install reviewed dependencies interactively if required.

## Review standard

Use meaningful names and comments that explain constraints. Keep one package manager, a lockfile, strict TypeScript, formatting and lint checks. Avoid premature abstractions, giant files, unnecessary UI kits and speculative infrastructure. Review the diff and dependencies. Public history should show genuine working improvements over the competition days. Only the owner decides when to commit. No fabricated timestamps, empty activity, squashing away development history or blanket staging. Review staged paths and scan for secrets before sharing.

Write public docs in direct, factual language. State what works, what failed, what was measured and what remains. Do not claim enterprise reliability, originality, accessibility compliance or load capacity without evidence.
