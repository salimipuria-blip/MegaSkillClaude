# TASK 05 — Orchestrator & Agent Governance Audit (V2.0)

Generated: 2026-12-16 (UTC) · HEAD `93f8fd46` tree · Scope: `infinity-mega-skill/src/core/` (the RUNNING
orchestrator; `orchestrator/` folder is declared legacy by root README) + drivers in `scripts/`.
No source modified. Evidence: E1 line refs + E2 fresh driver runs this session.

## 5.1 Master Agent implementation (inspect first) — PASS

`createAgent({vfs, llm, genome, memory, onEvent, sandbox, signal}).run({goal, task})` —
`agent.js:263` · offline path `llm=null → runReflex` (`agent.js:437`) · event stream
`start→phase→generate→candidate→selection→verify→reflect→done|error`. Supervisor overlay:
`supervisor.js` (watchdog loop, see 5.8/5.11).

## 5.2 Task planning & strict plan validation — PASS (narrow, disclosed)

- `validateGenome()` enforces hard LIMITS: `maxSteps [2,24]`, `retryOnFail [0,3]`, `contextBudget
  [4000,200000]`, `maxTokens [256,8000]`, `temperature [0,1.2]` (`genome.js:15-24`) — out-of-range
  params rejected, not clamped silently.
- `taskForPrompt(goal, TASKS)` → one of 10 benchmark families with public+hidden cases (`evals.js`).
- **Limitation (honest):** no arbitrary multi-goal DAG compiler; pipeline = goal → single family →
  triad → staged verify. General task-graph = blueprint-only (PR #146).

## 5.3 Allowed agent roles; arbitrary roles rejected — PARTIAL

- Allowlisted strategies: `minimal | defensive | structural` (`triad.js STRATEGY_ORDER`,
  `STRATEGY_META`) — no free-form role strings exist to inject.
- Skill registry: 3 000 skills / 15 000 triggers, SHA-verified load (psk 66/66 green).
- Agent bank (13 agents/7 slots): **missing** — only in unmerged PR #146.

## 5.4 Dependency validation / cycle prevention — N/A-by-absence (disclosed)

Local runs execute one task per process; there is no dependency graph to cycle. Cloud claim/ledger
protocol (the place cycles would matter) is **absent** (CF-2/BLK-3). Not claimed as verified.

## 5.5 Concurrency limits & scheduling — PARTIAL

- In-process: candidates measured sequentially; `retryDelay` backoff; supervisor `maxMs`/`maxTokens`
  budgets bound total work.
- Cross-process: **no per-run lock exists locally** (single-runner by construction; nothing prevents
  two shells running two drivers concurrently — separate state files would not collide because each
  run owns its in-memory VFS, but journal writes are process-local). Cloud per-run lock: **missing**
  with the claim protocol.

## 5.6 Checkpoints & atomic state — PASS (local), cloud N/A

- `memory.js`: append-only journal (cap 300), laws/notes export — "every run leaves one entry".
- E2E durable checkpoint: `artifacts/verification/e2e-state.json` written by driver, read by the
  independent verifier (E2: consumed successfully in fresh process this session).
- VFS is in-memory per run → no half-written repo state by design.

## 5.7 Per-run locking / duplicate execution — PARTIAL

No lockfile/mutex in core (E1 grep). Protection today = process-per-run design + distinct state paths.
Duplicate *delivery* idempotency lives in the absent cloud ledger → unverified, not claimed.

## 5.8 Pause / resume / stop / emergency stop — PASS

- In-run cancel: `state.cancelled || state.signal?.aborted` → `AbortError`, clean exit
  (`agent.js:326-328`); providers rethrow `AbortError` **without retry** (`providers.js:506`).
- Supervisor external stop: `createController().abort()` + stopReason taxonomy
  `converged | time-budget | max-generations | token-budget | error-budget | aborted`
  (`supervisor.js:13-46`) — a Stop button that the loop cannot ignore.
- Resume-after-kill = restart recovery (5.10 evidence below), not in-place resume.

## 5.9 Interrupted dispatch reconciliation — PARTIAL

Process interrupt leaves no orphaned side effects (in-memory VFS dies with process; journal entry is
written only on completion paths exercised by drivers). There is no persistent queue to reconcile
because there is no persistent dispatcher — reconciled by *re-running*, proven in 5.10.

## 5.10 No blind replay after uncertain provider response — PASS (code semantics + run)

`providers.js:445-517` (E1):
- Retry ONLY on `429`/`≥500`, bounded `retries` (default 1), linear backoff `retryDelay*(attempt+1)`.
- **Uncertain outcome (no HTTP status = never reached provider): fail fast, explicitly NOT retried**
  — comment: *"Retrying cannot fix that and only delays the explanation"* → `offline:true` explained
  error (`providers.js:507-512`).
- `AbortError` never retried; non-retryable 4xx breaks the loop.
Run-level proof (E2, fresh this session): kill-and-restart e2e — session1 exit 0, verifier in a
**fresh process (pid 18768)** re-reads the checkpoint and reaches `DONE_VERIFIED` (R7/R8) — recovery
without replaying irreversible steps.

## 5.11 Bounded recovery attempts — PASS

- Repair loop: `while (!applied.ok && repairs < G.genes.retryOnFail)` with LIMIT `[0,3]`
  (`agent.js:500`, `genome.js:19`) — hard cap 3.
- Supervisor: `patience: 3` consecutive non-improvements, `maxErrors: 2` consecutive throwing
  generations, `maxMs` wall-clock (`supervisor.js:23-30`) — "infinite" loops are budgeted.
- Providers: bounded retries (5.10). Audit policy: max 3 repair passes per defect (this run honored it).

## 5.12 Independent review in a separate execution session — PASS (process-level)

`scripts/ims-e2e-verifier.mjs` runs as its own node process with fresh sandbox/vfs — R7 asserts it
(fresh pid this run). It consumes the checkpoint and re-derives verdicts from artifacts, not from the
worker's stdout.

## 5.13 Auditor/provider disclosure — MANDATORY LIMITATION

The auditor of this audit, the worker, and the verifier's *author* are the **same model/provider in a
same session**; only the verifier's *execution* is a separate process running deterministic code.
Therefore local "independent acceptance" = **E2 process-independence, NOT E5 model-independence**.
E5 (separate verifier identity) requires the owner-side second reviewer (blueprint phase) — BLOCKED
with CF-1.

## 5.14 Model output cannot authorize shell or repo permissions — PASS

- The agent has **no shell tool**; only vfs writes inside its run.
- Sandbox: `fetch/XHR/WebSocket/importScripts` killed; CSP has no `unsafe-eval` for host code; host
  kills the worker on timeout (`sandbox.js:3-28`).
- Deterministic gates (`verify.mjs`, drivers) are invoked by the auditor, never from model text;
  evals `entry` is a code string, not a path (R6 regression guard, verified in e2e suite).
- `redact.js` strips key-shaped strings from anything printed (`E1`).

## 5.15 Reviewed ≠ done — PASS

- `DONE_VERIFIED` is set only by the independent verifier's assertions (R8, E2 fresh).
- Mission driver M2: *unknown goal is NOT reported as success* (12/12, E2 fresh).
- Selfcorrection driver B: *failure recorded with reason, not converted to success* (8/8, E2 fresh).
- Supervisor writes every decision to a ledger with monotonic champion — regressions cannot be
  reported as progress (`supervisor.js` header + ledger output, E2 evolve run 0.908).

## Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| No unbounded retries | PASS | retryOnFail≤3, provider retries=1, supervisor budgets (E1) |
| No duplicate concurrent execution of same run | PARTIAL | process-per-run design; no cross-process lock (disclosed) |
| Interrupted dispatches reconciled | PARTIAL | restart-recovery proven; no persistent queue exists (disclosed) |
| State survives restart in durable location | PASS | e2e-state.json re-read in fresh process (E2 R7) |
| Auditor identity & independence disclosed | PASS | §5.13 |
| Model output alone cannot establish completion | PASS | R8/M2/B checks (E2) |
