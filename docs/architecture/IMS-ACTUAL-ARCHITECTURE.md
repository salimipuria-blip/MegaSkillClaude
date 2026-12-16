# TASK 03 — IMS Actual Architecture (V2.0 discovery)

Generated: 2026-12-16 (UTC) · Method: map AREX 3.0 concepts → real code, then state what executes.
Evidence classes: E1 static · E2 local execution · E4 would require live deployment (absent here).

## 0. Headline finding

**AREX 3.0 has no implementation module in this repository.** A repo-wide grep for `arex` (excluding
audit output) returns only incidental substring hits inside third-party `library/` skill docs. AREX 3.0
is the *methodology defined by the audit prompts*; what exists is an IMS implementation that the audit
maps onto it (below). The canonical AREX blueprint (unit map, free-LLM bank, agent bank) exists only in
**PR #146 (OPEN, DRAFT)** — never merged (E2 `gh pr view 146`).

## 1. The two halves of IMS in this checkout

### A. Local active core — `infinity-mega-skill/` (VERIFIED_LOCAL)
| AREX concept | Real module | Runtime evidence |
|---|---|---|
| Mission intake | `src/core/reflex.js` (`taskForPrompt`) + `src/core/evals.js` (`TASKS`) | E2 `scripts/ims-mission-driver.mjs` 12/12 |
| Agent execution loop | `src/core/agent.js` (`createAgent().run`) | E2 same + e2e drivers |
| Sandboxed filesystem | `src/core/vfs.js` (VirtualFS, in-memory) | E2 mission driver writes only to VirtualFS |
| Genome/params | `src/core/genome.js` (`defaultGenome`) | E2 |
| Memory/knowledge | `src/core/memory.js` | E2 |
| Evolution/self-correction | `tools/evolve.mjs`, `tools/check.mjs` | E2 champion 0.908, ledger 2; selfcorrection driver 8/8 |
| E2E/recovery | `scripts/ims-{e2e,mission,selfcorrection}-driver.mjs`, `ims-e2e-verifier.mjs` | E2 e2e 8/8 DONE_VERIFIED, restart proven |
| Build/serve | `tools/{make_zip,serve,render}.mjs` | E2 zip 783 992 B; HTTP 200 local |

### B. Cloud half — `orchestrator/supabase/` (STATIC_ONLY; live NOT_VERIFIED)
Edge functions (E1): `prompt-compiler` (mission compiler), `task-orchestrator`, `skill-orchestrator`,
`skill-router`, `free-llm-router`, `global-free-llm-mesh`, `github-admin-gateway`,
`github-llm-scanner`, `github-llm-verifier`, `skill-installer`.
Persistence (E1): `supabase/migrations/20260912_live_snapshot.sql` → D1 tables incl.
**`task_executions`**, `skills`, `skill_executions`, `dynamic_llm_providers`, `github_*`.
**No claim/lease/heartbeat code exists** (grep: only "JWT *claims*" comments) → the cloud
claim protocol of the blueprint is **absent**, not merely unverified.

## 2. Subtask walkthrough (3.2–3.13)

- **3.2 Mission intake/compiler:** local reflex loop E2; cloud `prompt-compiler` E1 only.
- **3.3 Planning/decomposition/prioritization:** triad candidates + eval selection (local, E2);
  `task-orchestrator` E1. Dependency resolution inside drivers: task graph serialized in e2e state (E2).
- **3.4 Orchestration/delegation:** `agent.js` run loop (E2); cloud orchestrators E1; model delegation
  via psk providers (see 3.8).
- **3.5 Roles/permissions/model selection/boundaries:** gateway handler refuses auth derived from JWT
  claims/user_metadata and validates Bearer against Supabase `/auth/v1/user` (E1
  `github-admin-gateway/handler.mjs:26-43`); hermes owner-only `ALLOWED_USER_ID` (E1 `worker.mjs`);
  model policy = **free-only by configuration**, OpenRouter restricted to `:free` ids, no paid fallback
  (E1 `psk/engine/providers.mjs:2-19`). Local agent has no shell — output cannot authorize commands (E1).
- **3.6 OpenCode integration:** **NOT IMPLEMENTED** — mentions in README/docs only; `opencode` binary
  absent (E2 TASK 02); no integration code.
- **3.7 Codex integration:** **NOT IMPLEMENTED** — docs (`docs/CODEX_ARENA.md`) and an infinity-loop
  lifecycle-test mention only; `codex` binary absent (E2).
- **3.8 Arena Router:** `psk/engine` + `psk/api/_core.mjs` (E1); **configured routes** = groq, cerebras,
  gemini, openrouter(:free) — active only when server keys set (none in this env, E2 TASK 02);
  **working routes** proven only at algorithm level: golden 108/108 + accuracy suite (E2 rerun).
  Cloud `skill-router`/`free-llm-router` E1, undeployed-from-here.
- **3.9 OpenDesign:** `integrations/open-design/{README,install.sh,integration.json}` — pinned launcher,
  self-declares runtime unverified; Docker absent → **BLOCKED (BLK-6)**.
- **3.10 Owner Gateway / ledger / Worker / Room / persistence:**
  - Gateway: code + mocked tests 7/7 (E2), live auth matrix not run (BLK-7: no Deno/secrets).
  - Ledger: **schema only** (`task_executions` table) — no runtime writer for claim/lease found.
  - Worker: `hermes/worker.mjs` is a Telegram/Gemini assistant worker, **not** the IMS task worker.
  - Room: **absent** (`apps/ims-room` exists only in inaccessible repo; its Vercel prod is ERROR).
  - Persistence: D1 migrations E1; live DB not reachable (no `SUPABASE_*`).
- **3.11 Knowledge/checkpoint/recovery:** `library/` 2 980 SKILL.md + `.claude/skills/` + hermes
  `knowledge.mjs` (E1); checkpoint = `artifacts/verification/e2e-state.json` (E2); recovery = fresh-process
  restart test 8/8 (E2).
- **3.12 Self-correction/evolution:** `tools/evolve.mjs` bounded (generations/patience/wall-clock caps,
  prints decision ledger — E2 run); selfcorrection driver 8/8 (E2). Rollback plan required per change is
  an audit-process rule, enforced by audit practice, not by code.
- **3.13 Duplicated orchestrators / competing sources of truth:**
  1. **Three orchestration loci:** local `agent.js` (active), `orchestrator/` (README labels it
     «historical/migrated»), Supabase `task-orchestrator` (cloud, E1).
  2. **Five router truths:** `psk/engine`, `skill-router` fn, `plugins/mega-skills-router`,
     `.claude/skills/mega-skills-router`, `library/` index — historically drifted (fixed once by
     `b73e6e6a` router-index sync; installer comments on an embedded `route.py` copy drift).
  3. Nested historical CI: `orchestrator/.github/workflows/baseline-ci.yml` (inventory only — not used).

## 3. Acceptance-criteria compliance (TASK 03)

Every capability in `reports/architecture/capability-evidence-matrix.json` carries: source location ·
implementation status · runtime evidence when available · dependencies · failure conditions ·
verification method. Nothing was upgraded beyond its evidence class.
