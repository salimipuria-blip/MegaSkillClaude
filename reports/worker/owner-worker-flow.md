# TASK 06 — Owner→Worker Flow (V2.0)

Generated: 2026-12-16 (UTC) · Fresh E2 this session: gateway tests **7/7**, free-LLM verifier tests
**7/7**, mission driver **12/12 PASS**, e2e verifier **R1–R8 DONE_VERIFIED** (pid 18768, TASK 05 run).
No source modified.

## What the "Owner Gateway" actually is (6.1)

`orchestrator/supabase/functions/github-admin-gateway/` is a **GitHub-admin gateway**, not a task
gateway. Action surface (E1 `handler.mjs`):

| Kind | Actions | Method rule |
|---|---|---|
| Read | `health`, `whoami`, `list_repos`, `get_repo` | GET allowed |
| Write | `create_repo`, `update_repo`, `create_branch`, `put_file`, `delete_file` | **POST required** (405 otherwise) |

Auth chain (E1 `handler.mjs:26-43`): owner configuration missing → **503 fail-closed**; Bearer missing/
malformed/oversized → 401; token validated server-side against Supabase `/auth/v1/user`; authorization
**never** derived from decoded JWT claims, `user_metadata`, email, or caller-supplied id; non-allowlisted
user → 401 even with forged admin metadata (test proven). There are **no task/claim/worker endpoints**.

## Acceptance contract — 8 steps, honest mapping

| # | Required step | Local reality (E2) | Cloud reality |
|---|---|---|---|
| 1 | Authenticated owner request | Operator-invoked drivers; gateway auth = 7/7 mocked-fixture tests (fail-closed proven) | Gateway live matrix **BLOCKED** (BLK-7: no Deno/secrets) |
| 2 | Persisted task record | `e2e-state.json` task record re-read after restart (R2); mission journal ≥1 (M1) | D1 `task_executions` **schema exists** (log-shaped: objective_hash, started/finished, success, error_class, cost, quality — **no claim/lease/owner/worker columns**) but **no writer in this checkout** |
| 3 | Worker registration | **Absent as a concept locally** — substitute: fresh-process worker identity (R7 pid) | **MISSING** (CF-2, BLK-3) |
| 4 | Task claim | **Absent** — substitute: single-runner-by-construction (no concurrent claim possible) | **MISSING** (no claim/lease/heartbeat code anywhere; grep 0) |
| 5 | Authorized execution | Sandbox limits (no shell/net, 1.5 s cap) + deterministic evals | n/a (no worker) |
| 6 | Result submission | `applyAndVerify` record + applied file inside run state | **MISSING** |
| 7 | Persisted receipt | Memory journal (append-only) + mission evidence JSON + `e2e-state.json` | schema-only |
| 8 | Independent confirmation | Verifier in **fresh process** re-derives R1–R8 from persisted state (not from worker stdout) — DONE_VERIFIED | **MISSING** |

**Verdict:** the LOCAL analog covers all 8 steps with substitutes for 3–4 (honestly labelled
by-construction, not implemented claim logic). The REAL acceptance contract (authenticated cloud owner
request → D1 row → registered worker → claim → receipt row → independent read-back) is **BLOCKED on
CF-1/CF-2** — not passed, not partially passed: the components do not exist in this checkout.

## 6.10 Timeout / cancellation / crash / recovery (E1+E2)

- Sandbox kill-on-timeout (1.5 s) + `AbortError` path (agent.js:326) — no orphaned side effects
  (in-memory VFS dies with process).
- Crash recovery: kill after session1 → fresh process reloads checkpoint → R1 (files), R2 (task),
  R3 (journal/reflect) all pass → DONE_VERIFIED without replaying irreversible steps.
- Gateway: auth outage → fail-closed with **no GitHub request made** (test 4, E2).

## 6.11 Controlled local integration test (executed)

1. `node --test github-admin-gateway/handler.test.mjs` → **7/7** (owner-config fail-closed, anon/forged
   session rejection, non-owner with forged metadata rejection, auth-outage fail-closed, allowlist
   enforcement, POST-only + payload bounds, UTF-8 branch-safe file update).
2. `node scripts/ims-mission-driver.mjs` → **12/12** (goal → task → triad → sandbox measure → winner →
   apply+verify → journal receipt).
3. `node scripts/ims-e2e-verifier.mjs` → R1–R8 (fresh process confirms persisted result).

## 6.12 Remote path

**Not executed — BLOCKED, not skipped silently:** gateway is a Supabase edge function requiring Deno +
`SUPABASE_*`/`GITHUB_ADMIN_TOKEN` (absent; names only). `scripts/check-supabase.mjs` exists as the
read-only readiness probe (anon key only, never prints key, no writes) and is ready to run the moment
the owner supplies credentials. Vercel-side project states were checked in TASK/round earlier
(`IMS-VERCEL-DEPLOYMENT-CHECK.md`).
