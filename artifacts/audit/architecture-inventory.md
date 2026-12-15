# TASK 03 — Complete Architecture Discovery (actual implementation)

- Date (UTC): 2026-12-15 · Branch: `arena/2859f4a6-megaskillclaude` @ `f0914f8f`
- Status: **PASS (inventory of what exists) / BLOCKED (prompt's `core/*` + `apps/ims-*` layout does not exist here)**

## 1. What this repository actually is

`MegaSkillClaude` is a **monorepo of 12+ projects** (38,184 tracked files; `plugins/` 18.4k + `library/` 15.4k are skill content). It is NOT the `Puria-Salimi-INFINITY-MEGA-SKILL-` repo named in the prompt (that repo is referenced from `README.md` for `docs/ARENA-QUICKSTART.fa.md` on branch `claude/p0-core-slice`, but is inaccessible to this session: `gh repo view` → *Resource not accessible by integration*, `git ls-remote` → 403).

## 2. Prompt module map → real components

| Prompt module | Real counterpart in this repo | Evidence | Classification |
|---|---|---|---|
| `core/orchestrator` | A) `infinity-mega-skill/src/core/agent.js` (execution loop, events, tool loop) B) `orchestrator/` (python + Supabase) | `infinity-mega-skill/ARCHITECTURE.md`; root `README.md` says orchestrator = **"کد تاریخی/مهاجرتی، نه محصول فعال"** (legacy, not an active product) | A: Implemented+Tested (pending TASK 04 proof) · B: Documented/Legacy |
| `core/model-router` | `psk/engine/router.mjs` + `psk/engine/providers.mjs` (skill routing over 3000 skills, Persian/English normalization, SHA-256 verified registry); `infinity-mega-skill/src/core/providers.js` (4 LLM wire protocols); skill `model-router-chooser` | `psk/data/skills-registry.json` (3000 skills, 15000 triggers, 0 collisions) | Implemented+Tested (psk has `node --test` suite + golden/accuracy/bench scripts) |
| `core/agent-registry` | Skill registry `psk/data/skills-registry.json` + `library/` ↔ `plugins/` sync (`scripts/sync_skill_library.py`); **agent bank (13 agents) exists only in unmerged PR #146** (`registry/agents.json`) | `gh pr view 146` body; `registry/` absent on main and on this branch | Partially Implemented (skills yes, agent registry MISSING) |
| `core/execution` | `infinity-mega-skill/src/core/{evaluate,sandbox,triad,diff}.js` — 3 candidates × 3 failure hypotheses, real test execution in Blob-Worker sandbox (no fetch/XHR/WS), 1.5 s cap | `infinity-mega-skill/README.md`, `ARCHITECTURE.md` | Implemented, testable locally (node:vm in CI) |
| `core/store` | Browser-side `vfs.js` + `memory.js` + `state.js` (IMS); server-side `orchestrator/supabase/migrations`; `lithos/` Supabase table `lithos_owners` | `infinity-mega-skill/ARCHITECTURE.md`; `orchestrator/supabase/` | Implemented (local persistence) / server store needs credentials → BLOCKED |
| `quality/guardian` | `infinity-mega-skill/src/core/supervisor.js` (supervised evolution loop: non-immune, budgeted, plateau detection, decision ledger) + root contract suite `tests/*.py` + `scripts/verify.mjs` (pre-push gate) + `scripts/doctor.mjs` + `infinity-loop/` (independent DeepSeek reviewer: APPROVED/REVISE/BLOCKED, PASS/FAIL exits) | `infinity-mega-skill/ARCHITECTURE.md`; `CLAUDE.md`; `infinity-loop/README.md` | Implemented+Tested |
| `apps/ims-cloud` | **MISSING as named.** Closest cloud runtimes: `hermes/` (Cloudflare Worker, DO+KV, cron), `orchestrator/supabase/functions/` (Deno gateway with owner allowlist), `infinity-mega-skill` static deploy (Netlify/Vercel configs + `netlify/functions/llm.mjs`, `api/llm.js`) | `hermes/wrangler.toml`; `orchestrator/supabase/config.toml` | Missing (as specified) / Partially (analogues) |
| `apps/ims-room` | **MISSING as named.** No multi-agent chat room app exists. `lithos/` is a private single-owner dashboard, not an agent room. | repo-wide grep for `ims-room` → only skill docs | Missing |
| AREX self-correction (TASK 08) | `supervisor.js` + `evolution.js` + `evals.js` (10 tasks, public+hidden tests, ε-improvement gate) + `reflex.js` (honest scaffold, `not implemented` throws) + `infinity-loop` independent verifier | `ARCHITECTURE.md` module table | Implemented+Tested (locally) |

## 3. Components, entry points, I/O

| Component | Entry point | Inputs | Outputs | Runtime deps |
|---|---|---|---|---|
| infinity-mega-skill | `index.html` → `src/app/boot.js`; CLI `tools/{serve,check,evolve,live-check,render,make_zip}.mjs`; `verify = check+test+zip` | user goal text, workspace files (VFS), optional BYOK provider key | diffs, scores, decision ledger, zip export | Node ≥20, jsdom (tests only); **zero network** by design |
| psk | `scripts/dev-server.mjs`, Vercel `api/*.mjs`, pure `engine/router.mjs` | query text | ranked skills JSON | Node only (no runtime deps) |
| orchestrator | `pytest orchestrator/tests`, `scripts/audit/*.py`, Deno `supabase/functions/*` | repo files, env allowlists | contract assertions, gateway HTTP | pytest (venv), Deno (not installed → function tests limited) |
| hermes | Cloudflare Worker `entry.mjs`/`worker.mjs` via `wrangler` | Telegram updates | Telegram replies, KV memory | Cloudflare secrets (absent) → live path BLOCKED |
| root gates | `scripts/doctor.mjs`, `scripts/verify.mjs`, `python3 -m unittest discover -s tests` | repo state | pass/fail gates, `--plan` | Node, stdlib Python |
| infinity-loop | `bin/infinity-loop.mjs` (`doctor/review/inspect`) | PLAN.md, git diff | APPROVED/REVISE/BLOCKED, PASS/FAIL | local OpenAI-compatible endpoint (absent → BLOCKED) |
| integrations/open-design | `install.sh` (pinned `59e4f2a…`, random unprinted token, Docker Compose) | Docker host | isolated design daemon + `/api/health` | **Docker missing → runtime unverified (self-declared in `integration.json`: "launcher committed; runtime installation unverified")** |

## 4. Execution paths that actually run locally

1. `node scripts/doctor.mjs --list|<project>` — runs each project's gates (verified working in TASK 02).
2. `python3 -m unittest discover -s tests -p 'test_*.py'` — root contract suite (stdlib only).
3. `cd infinity-mega-skill && npm test` — 14 test files via `node --test`.
4. `cd psk && npm run check && npm test` — syntax + routing tests (no node_modules needed).
5. `pytest orchestrator/tests` — python contract tests (venv).
6. `node scripts/verify.mjs` — reads `.github/workflows/ci.yml` and runs the same gates (explicitly forbidden to *trigger* GitHub Actions; this runs commands locally — allowed).

## 5. Mocks, stubs, placeholders, TODOs

- `infinity-mega-skill/src/core/evals.js` — `// TODO` bodies are **intentional benchmark tasks** for the agent to solve (tests assert the TODO is *replaced* by real code). Not debt.
- `reflex.js` `not implemented` throw — deliberate honest scaffold (asserted by `selftest.js`).
- `orchestrator/supabase/functions/github-admin-gateway/*.test.mjs` — **mocked Auth/GitHub** by design ("Regression tests (mocked Auth/GitHub, no external writes)"), README demands live redeploy before claiming protection.
- `tests/check-supabase.test.mjs` — local checks, no live Supabase.
- `integrations/open-design/` — self-declared unverified runtime.
- No `TODO/FIXME` debt markers in shipped code paths beyond the above (25 grep hits, all accounted).

## 6. Interconnections & duplication

- `library/` (canonical skills) ↔ `.claude/skills/` ↔ `plugins/mega-skills-router/` kept in sync by `scripts/sync_skill_library.py` (drift caught by `tests/test_skill_router_sync.py`, `test_skill_library_sync.py`).
- Root `scripts/verify.mjs` is the single pre-push aggregator of CI commands (guard: `tests/test_verify_gate.py`).
- Overlap/duplication: `psk/engine/router.mjs` (skill routing) vs `model-router-chooser` SKILL.md (LLM chooser, doc-level) — different layers, no code duplication. `orchestrator/` vs `psk/` historical overlap is documented in `orchestrator/docs/MEGA_SKILLS_3000_UNIFICATION.md`.

## 7. Verdict

The IMS **as specified in the prompt** (core/* + apps/ims-cloud + apps/ims-room + AREX 3.0) does not exist as a single system in this repository. What exists is: (a) a fully self-testing self-improving agent app (`infinity-mega-skill`), (b) a 3000-skill routing engine (`psk`), (c) contract-test guardians (root tests + verify gate + infinity-loop), (d) legacy Supabase orchestration (`orchestrator`), (e) one cloud worker (`hermes`) — and the named IMS blueprint lives in **unmerged PR #146** and/or the **inaccessible repo** `Puria-Salimi-INFINITY-MEGA-SKILL-`.
