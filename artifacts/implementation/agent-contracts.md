# TASK 05 — Standard Agent Contract (mapped to the real implementation)

Status legend: ✅ implemented+verified · ⚠️ partial · ❌ missing

| # | Contract field | Status | Real mechanism | File:anchor | Evidence |
|---|---|---|---|---|---|
| 1 | **ID** | ✅ | candidate ids `A/B/C`; task ids (`sum`,`palindrome`,…); journal sequence numbers | `triad.js planTriad`, `evals.js TASKS`, `memory.js journal` | mission-run log: winner `A` |
| 2 | **Role** | ✅ | strategy role ∈ {minimal, defensive, structural} + task-family role | `triad.js STRATEGY_META` | candidates_scored[].strategy |
| 3 | **Capabilities** | ✅ | declared `entry` fn + public/hidden cases the candidate must satisfy | `evals.js` TASKS (`entry`, `cases`, `hidden`) | `public_pass:true, hidden_pass:true` |
| 4 | **Inputs** | ✅ | goal text + workspace listing (≤30 files) + genome prompt + task cases | `agent.js systemPrompt()` | preflight block in log |
| 5 | **Outputs** | ✅ | full written file (VFS rev) + per-case results + weighted score | `agent.js applyAndVerify`, `evaluate.js` | `applied.path=src/sum.js, rev=1` |
| 6 | **Permissions** | ✅ | sandbox denies `fetch/XMLHttpRequest/WebSocket/importScripts/indexedDB/caches`; no network ever | `sandbox.js`, `security.test.mjs` | baseline: security+hardening suites PASS (15 tests) |
| 7 | **Resource limits** | ✅ | `contextBudget` (preflight pressure), `maxSteps` tool-loop cap, `retryOnFail∈[0,3]`, 1500 ms sandbox, token in/out accounting | `genome.js LIMITS`, `preflight`, `sandbox.js` | preflight `{total:16,budget:24000,pressure:false}` |
| 8 | **Execution status** | ✅ | typed event stream: `start phase generate candidate selection verify message reflect done error usage compression tool tool-result` | `agent.js emit` | 15 events captured, ordered |
| 9 | **Evidence** | ✅ | per-candidate public+hidden+probe runs, selection reason text, vfs revisions, memory journal, reflect record | `evaluate.js`, `triad.js explainSelection`, `memory.js` | selection.reason = «همهٔ تست‌ها سبز · بدون فرضیهٔ تأییدشده · دیفِ کوچک (3 خط) · امتیاز 0.823/۱» |
| 10 | **Permissions per agent ID (multi-agent allowlist)** | ❌ | single-agent system; no per-agent permission objects | — | prompt's agent bank only in unmerged PR #146 |
| 11 | **Owner/worker identity on tasks** | ❌ | no task ledger / owner field / claim token | — | see TASK 06 BLOCKED |
| 12 | **Independent evidence channel (verifier ≠ author)** | ⚠️ | post-apply re-verification re-runs tests on the *written* file; `infinity-loop` offers cross-model review but needs a local LLM endpoint | `agent.js applyAndVerify`, `infinity-loop/` | verify step PASS in log; loop live path BLOCKED (no endpoint) |

## Governance wrapper (repo level)

| Mechanism | Contract role | Status | Evidence |
|---|---|---|---|
| `scripts/verify.mjs` + `tests/test_verify_gate.py` | pre-push gate, fail-closed | ✅ (currently RED due to B-1, correctly refusing push) | `baseline-verify-gate.log` → "do not push" |
| `scripts/doctor.mjs` | per-project health runner, visible skips (never fake pass) | ✅ | `--list` + doctor.test.mjs (2/3 pass; 1 cascade of B-1) |
| `check_commit_identity.py` | no AI-identity commits | ✅ | verify log: PASS |
| `sync_skill_library.py --check` | canonical-source drift guard | ✅ | verify log: PASS (4.3 s) |
| orchestrator `check_repository_contract.py` | repo contract assertions | ✅ | pytest 21 PASS |
