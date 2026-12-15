# TASK 05 — Core Orchestrator & Agent Governance (real implementation)

- Date (UTC): 2026-12-15 · Branch: `arena/2859f4a6-megaskillclaude` @ `f0914f8f`
- Scope note: the prompt's `core/orchestrator` package does not exist as such; the **running orchestrator** in this repo is `infinity-mega-skill/src/core/` (+ `psk/engine` for skill routing, root `scripts/verify.mjs` as governance gate). `orchestrator/` (folder) is declared **legacy/migratory** by root README.

## 5.1 Orchestrator & entry points — PASS

| Layer | Entry | Evidence |
|---|---|---|
| App entry | `index.html` → `src/app/boot.js` | boots in jsdom harness (`src/tests/dom.test.mjs`) |
| Core entry | `createAgent({vfs, llm, genome, memory, onEvent, sandbox, signal})` → `run({goal, task})` | `src/core/agent.js:263` |
| Offline CI entry | same, `llm=null` → `runReflex` | `agent.js:437` |
| CLI gates | `npm run check/test/verify`, `tools/evolve.mjs`, `tools/serve.mjs` | `package.json` |
| Repo governance entry | `node scripts/verify.mjs` (reads `.github/workflows/ci.yml`, runs the same commands **locally**) | baseline run in TASK 04 (exit 1 — see B-1) |

## 5.2 Mission compiler (goal → task) — PASS (narrow)

- `taskForPrompt(goal, TASKS)` / `detectFamily(text)` map a natural-language goal to one of **10 benchmark families** (`evals.js` TASKS: sum, palindrome, chunk, once, groupBy, flatten, parsequery, digits, binarysearch, clamp-fix) with `file`, `entry`, public+hidden cases.
- Proof (executed): mission driver detected `sum` from `«یک تابع جمع بنویس که تست داشته باشد»` — `artifacts/verification/mission-run-1.log` → `detected_task.id = "sum"`.
- **Limitation (honest):** there is no general Task-Graph compiler with arbitrary dependencies; the pipeline is *goal → single family → 3 parallel candidates → sequential stages (plan→codebreak→apply→verify→reflect)*. Multi-goal DAG decomposition = **Missing** (would live in the inaccessible repo's blueprint).

## 5.3 Agent registry — PARTIAL

- **Skill registry:** `psk/data/skills-registry.json` — 3,000 skills, 15,000 triggers, 0 collisions, SHA-256 id verification in `loadRegistry()`; guarded by psk tests (66/66 PASS in baseline).
- **Agent bank (13 agents / 7 slots):** exists only in **unmerged PR #146** (`registry/agents.json`) → **Missing** on this branch.
- **In-IMS roles:** strategies `minimal | defensive | structural` (`triad.js STRATEGY_META`) + task families; no separate agent objects with permissions.

## 5.4 Standard agent contract — PARTIAL (mapped, gaps marked)

| Contract field | IMS reality | Where |
|---|---|---|
| ID | candidate id `A/B/C` + task id (`sum`…) + journal seq | `triad.js`, `evals.js`, `memory.js` |
| Role | strategy role (minimal/defensive/structural) + task family | `triad.js` |
| Capabilities | entry functions + cases the candidate must pass | `evals.js` TASKS |
| Inputs | goal + vfs listing + task cases | `agent.js systemPrompt` |
| Outputs | written file + verification results + score | `applyAndVerify` |
| Permissions | sandbox: **no fetch/XHR/WS/indexedDB/caches/importScripts**; 1.5 s cap | `sandbox.js`, `security.test.mjs` |
| Resource limits | contextBudget (`preflight` pressure flag), maxSteps (tool loop), retryOnFail ≤3, token accounting | `genome.js LIMITS`, `preflight` |
| Execution status | event stream `start→phase→generate→candidate→selection→verify→reflect→done` (+ `error`) | `agent.js emit` |
| Evidence | per-candidate public/hidden/probe runs, selection reason, revisions, memory journal, reflect record | mission-run log |
| **Permissions per agent ID / multi-agent allowlists** | **Missing** (single agent) | — |

Full mapping: `artifacts/implementation/agent-contracts.md`.

## 5.5 Model router & provider adapters — PASS

- **Skill router:** `psk/engine/router.mjs` (Persian/English normalization, stop words, stemming, romanization bridges, registry SHA verification) — golden snapshot 108 cases PASS, 66/66 tests PASS (baseline).
- **LLM adapters:** `infinity-mega-skill/src/core/providers.js` — 4 wire protocols (OpenAI-compatible, Anthropic, Gemini, SSE streaming), request build/parse/SSE; **zero network in tests** (offline by design).
- **Chooser skill:** `model-router-chooser` is documentation-level (C05).

## 5.6 Fallback & timeout — PASS

- Sandbox: worker timeout 1500 ms default → kill + honest `timeout after N ms`; node:vm fallback with per-case timeout (`sandbox.js:151-269`).
- Provider HTTP: timeout/abort handling incl. pre-status failures (offline/DNS/CORS) (`providers.js:407+`).
- Model-less fallback: `reflexTriad` deterministic candidates or **honest scaffold** (never fake-green) — proven by Mission 2 in the driver (`ok=false`, `reason=no-family`).
- Fallback chain worker→nodevm proven by `deploy/hardening` suites (PASS in baseline).

## 5.7 Retry policy (bounded, no infinite retry) — PASS

| Retry | Bound | Evidence |
|---|---|---|
| HTTP 429/5xx | `retries=1` default, linear delay `700·(n+1) ms`, non-retryable statuses break immediately | `providers.js:444-517` |
| Infra sandbox failure (timeout/killed, zero results) | **exactly one** re-measure with 3× budget | `agent.js:334-342` |
| Apply-verify repair loop | `repairs < genes.retryOnFail`, genome LIMITS `[0,3]` | `agent.js:500`, `genome.js:19` |
| Self-evolution | supervisor: budgeted generations, plateau detection, ε-gate; no unbounded self-modification | `supervisor.js` (audited in TASK 08) |

## 5.8 Task dependency resolution — PARTIAL / Missing

- Present: stage ordering (plan → generate → measure → select → apply → verify → reflect) and per-candidate fan-out; benchmark tasks are independent by construction.
- Missing: arbitrary DAG dependencies between tasks (no `dependsOn` anywhere). Marked **Missing** for the prompt's definition.

## 5.9 Concurrency control & duplicate-execution prevention — PARTIAL

- Present: `AbortSignal` cancellation + `assertLive()` before each stage; single in-process run per agent instance; UI-break isolation (`emit` try/catch); infra-retry prevents double-winners under load.
- Missing: cross-process claim/lease/heartbeat (that is the prompt's `ims-cloud` Task Ledger — **Missing**, see TASK 06).

## 5.10 Execution events & agent status — PASS

- 15-event stream captured in `artifacts/verification/mission-run-1.log`: `start, phase×3, generate×3, candidate×3, selection, verify, message, reflect, done` + persistent `memory.journal` + `agent.state.journal` (2 entries) + vfs revision history (`rev 1`).

## Acceptance test (executed, not claimed)

`node scripts/ims-mission-driver.mjs` → **12/12 checks PASS, exit 0**:
goal → family `sum` detected → 3 candidates (A minimal 0.823, B defensive 0.778, C structural 0.802; all public+hidden green) → winner A selected with written reason → applied to `src/sum.js` rev 1 → post-apply verification green → journaled; unknown goal honestly fails (`no-family` + scaffold).

## Decisions / risks / three predicted consequences

1. **Decision:** treat `infinity-mega-skill/src/core` as the orchestrator of record for TASK 05 (it is the only fully-tested execution loop).
   - C1: acceptance evidence is real and reproducible; C2: prompt's `core/*` layout remains marked Missing (no fake mapping); C3: if the other repo opens later, a delta-mapping is needed.
2. **Decision:** no code changes to fix B-1 inside TASK 05 (baseline/repair separation).
   - C1: branch still fails verify gate; C2: repair attempt budget (≤3) preserved for TASK 10; C3: no risk of breaking green suites.
