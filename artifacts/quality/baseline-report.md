# TASK 04 — Baseline Doctor & Quality Gates (BEFORE any repair)

- Date (UTC): 2026-12-15 · Branch: `arena/2859f4a6-megaskillclaude` @ `f0914f8f`
- Rule honored: **no code changed before baseline**; all commands below ran as-is.
- Raw logs: `artifacts/quality/baseline-*.log`

## 4.1 Official commands (discovered from `scripts/doctor.mjs --list`, `CLAUDE.md`, package.json)

| Scope | Command |
|---|---|
| root gates | `bash scripts/repo_health_check.sh`, `python3 -m unittest discover -s tests -p 'test_*.py'`, `node scripts/verify.mjs` (pre-push aggregator, runs CI commands **locally**) |
| infinity-mega-skill | `npm run check` · `npm test` · `npm run verify` (= check+test+zip) |
| psk | `npm run check` · `npm test` · `npm run routing:golden` |
| orchestrator | `python -m pytest -q -ra` (venv) · `python scripts/audit/check_repository_contract.py` |
| hermes | `npm ci --ignore-scripts` · `npm run check` · `npm test` |
| infinity-loop | `node --test test/*.test.mjs` |
| typecheck | none — JS monorepo; syntax gate is `node --check` (passed everywhere) |

## 4.2–4.3 Results (exit codes are real)

| # | Suite | Exit | Outcome |
|---|---|---|---|
| 1 | root `unittest discover -s tests` | **1** | 206 tests · **5 FAILED** (all `test_skill_quality_report.RealLibraryReportTests`) |
| 2 | infinity-mega-skill `npm run check` | 0 | 65 files, static contract clean, 758.5 KB deployable |
| 3 | infinity-mega-skill `npm test` | 0 | **109/109 pass, 0 fail, 0 skip** (32.7 s) |
| 4 | psk `npm run check` | 0 | all `node --check` pass |
| 5 | psk `npm test` | 0 | **66/66 pass** |
| 6 | psk `routing:golden --check` | 0 | snapshot matches (108 cases) |
| 7 | orchestrator `pytest -q -ra` | 0 | **21 passed, 3 skipped** (materialization skips are by design, see `BASELINE_ARTIFACTS.json`) |
| 8 | infinity-loop `node --test` | 0 | **12/12 pass** |
| 9 | hermes `npm run check` | 0 | 41 files `node --check` pass |
| 10 | hermes `npm test` | 0 | **271/271 pass** |
| 11 | supabase gateway `node --test …github-admin-gateway/*.test.mjs` | 0 | **7/7 pass** (mocked Auth/GitHub by design) |
| 12 | viking-team python unittest | 0 | 15/15 pass |
| 13 | lithos `node --check api/buffer-sync.js` | 0 | syntax OK (full suite needs node_modules — skipped by design) |
| 14 | **`node scripts/verify.mjs` (official gate)** | **1** | `10 passed · 3 failed · 1 skipped locally · 105 s` → **"do not push"** |
| 15 | `npm audit --prefix infinity-mega-skill` | 0 | 0 vulnerabilities (info/low/mod/high/critical) |
| 16 | `npm audit --prefix hermes` | 0 | **3 high** — `ws 8.0.0–8.22.2` DoS (GHSA-37g9-w4hg-h9qr) via `miniflare`→`wrangler ≤4.170.0` (dev-dep chain; open fix PR #181 on main) |

## 4.4–4.9 Findings detail

### The single root cause behind ALL 3 verify-gate failures
1. `python3 scripts/report_skill_quality.py --check` → `DRIFT: library/QUALITY_REPORT.md is not what a fresh run produces (2,980 skills)`
2. `unittest discover` → 5 failures: `scanned 2980 != 2964`, `curated 34 != 18`, `unclosed_fence 17 != 16`, committed report ≠ fresh render (×2)
3. `node --test tests/doctor.test.mjs` → subtest "repo doctor executes the root Python suite…" fails **because** the root suite above fails (cascade, not an independent defect)

**Root cause (verified by diff):** `library/` tree now contains 34 curated + 2,946 imported = 2,980 skills, but this branch's `tests/test_skill_quality_report.py` and `library/QUALITY_REPORT.md` still encode the old numbers (18 / 2,964 / 16). **`origin/main` already fixed exactly this** in `bb2de156 fix(router): index 16 ds-* skills and sync every count` + `a4daf3a8` (PR #180): main's test expects `2980`/`34`. Our branch is 3 commits behind main (merge-base `43394a14`, zero file overlap, `merge-tree` clean).

- Dependency vulnerabilities: IMS 0 · hermes 3 high (dev chain, tracked by open PR #181).
- Type errors: N/A (no TypeScript in scope; `node --check` everywhere → 0 syntax errors).
- Runtime exceptions: none observed in any passing suite.
- Broken imports/missing modules: none — every suite imported cleanly after the two sanctioned installs (jsdom, pytest/venv).
- Config/env validation: only `GH_TOKEN`/`GITHUB_TOKEN` present; all service vars absent → live Supabase/LLM/Cloudflare paths **blocked** (documented, not counted as code defects).
- Error handling quality: IMS hardening (11) + security (4) + supervisor (10) tests all pass; no swallowed-error patterns surfaced.

## 4.10 Prioritized problem list

| ID | P | Problem | Evidence | Safe next action |
|---|---|---|---|---|
| B-1 | **P1** | Official verify gate red on this branch (count drift: 2980/34/17 vs 2964/18/16) — blocks any honest push | `baseline-verify-gate.log` | Merge/cherry-pick main's count sync (needs owner permission per rules) OR regenerate `library/QUALITY_REPORT.md` + update 5 assertions (repair attempt ≤3) |
| B-2 | P1 | Cascading `tests/doctor.test.mjs` failure (symptom of B-1) | `baseline-verify-gate.log` | fixed for free once B-1 is fixed; re-run gate |
| B-3 | P2 | hermes: 3 high vulns in `ws` via wrangler/miniflare dev chain | `npm audit` output | main already has fix PR #181 (`overrides ws 8.23.1`); lands when branch syncs with main |
| B-4 | P2 | `integrations/open-design` runtime unverifiable — Docker absent; self-declared "runtime installation unverified" | `integration.json` | BLOCKED: needs Docker (owner-approved install) |
| B-5 | P2 | Supabase gateway live path unproven — mocked tests only; Deno absent; no credentials | gateway README + env | BLOCKED: needs secrets + Deno; never claim live |
| B-6 | P3 | orchestrator: 3 materialization tests permanently skip in this checkout | `baseline-orchestrator-pytest.log` | acceptable (documented strict gate `--require-materialized-skills`) |
| B-7 | P3 | No typecheck (JS monorepo) | command discovery | optional: add `tsc --noEmit` later; `node --check` covers syntax |
| B-8 | P3 | lithos/fjcod/bison/viking-node suites not run (deps not installed by deliberate scope choice) | environment.json | install only if those projects enter scope |

**P0 (security-critical / catastrophic): none found in baseline.**
**Overall baseline verdict: PARTIAL — 13/16 gates green; 3 red gates share one root cause (B-1);2 BLOCKED areas are environment, not code.**
