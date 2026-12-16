# TASK 04 — Baseline Report (V2.0)

Generated: 2026-12-16 (UTC) · HEAD `0ef785f31a5e0739a4b7f8099b7e3981f587e4d3` · branch
`arena/2859f4a6-megaskillclaude` · **no source code modified in this task** (E2 only).

## 4.1 Discovered test commands (E1+E2)

Aggregate gate: `node scripts/verify.mjs` (jobs parsed from `.github/workflows/ci.yml`; `--plan --json`
lists them machine-readably). Job map (14 jobs): repo-health(6 steps) · psk(3) · lithos(4) · router(5) ·
infinity(4) · fjcod(2) · bison-brand-book(3) · viking-team(4) · viking-motion(3) · fjcod-e2e(4) ·
orchestrator(6) · hermes(7) · commit-identity(3). Selector: repo-wide jobs always; folder jobs when that
folder changed; `--all` forces all; `--full` adds browser-heavy e2e; `--strict` turns local skips red.

Also: `node scripts/doctor.mjs --list` (project-scoped check registry), per-package npm scripts
(`test/check/build/lint:shell/typecheck`), `orchestrator/pytest.ini`, IMS `npm run verify` (check+test+zip).

## 4.2 Runs executed (E2)

| Run | Command | Result |
|---|---|---|
| Baseline attempt 1 | `node scripts/verify.mjs` | **13 passed · 4 failed · 1 skipped** — failures classified below |
| Environment repair | `git fetch --unshallow origin` (see §Failures) | range `origin/main...HEAD` 303→**17**, identity **clean: 17** |
| Baseline attempt 2 (default gate) | `node scripts/verify.mjs` | **17 passed · 0 failed · 1 skipped · exit 0 · 130s** |
| Full gate | `node scripts/verify.mjs --all` | **44 passed · 2 failed · 5 skipped · 202s** — log: `reports/quality/baseline-verify-all.log` |
| Compensation (Python contracts) | `/home/user/ims-venv/bin/python -m pytest -q -ra tests` (orchestrator) | **21 passed · 3 skipped · exit 0** (skips = BLK-12 by design) |

## 4.3 Failures, skips, environment limits (preserved & classified)

**Failures in attempt 1 (4, one root cause — FIXED, not hidden):**
`check_commit_identity.py --range origin/main...HEAD`, `unittest test_commit_identity`, root
`unittest discover` (identity test inside), `tests/doctor.test.mjs` (runs the root suite → cascade).
Root cause: the re-provisioned clone was **shallow** (`.git/shallow` = {befe8d90, f0914f8f}); the later
deepened fetch left `origin/main`'s walk truncated, so `origin/main..HEAD` evaluated to **303 commits**
(inherited history) instead of 17 → 187 pre-existing inherited `Co-Authored-By: Claude` trailers (the
checker's own docstring declares them out of scope) → red. Fix attempt 1 of max 3: `git fetch --unshallow`
→ counts corrected (17) → all four steps green. Deterministic, verified by re-run.

**Failures in --all (2) — ENVIRONMENT_LIMITATION, reproducible, NOT code defects:**
1. `python -m pip install --upgrade pip pytest` (ci.yml:298) → `error: externally-managed-environment`
   (PEP 668). This step targets the GitHub runner; local Debian forbids system pip. Compensation: venv
   pytest **21/3 green** (above).
2. Deno deployability check (ci.yml:302) → `deno: command not found` exit 127. deno absent (TASK 02
   matrix, BLK-7). Same limit CI's local-skip design acknowledges (`– deno check … is not installed here`
   was skipped, not failed).

**Skips (5):** `deno check` (missing tool, visible skip) + fjcod-e2e 4 steps (real-browser heavy;
`run with --full; CI runs it`) + … counted as 5 total by the gate. Default gate's 1 step skip =
PR-title check (only meaningful with `--pr-title`).

## 4.4 Flaky vs mock (E2)

- **Flaky: none observed.** Default gate green in ≥5 independent runs this session (pre-push gates ×3,
  from-scratch rerun battery, attempt 2) plus deterministic reproduction of the shallow failure twice.
- **Mock/fixture tests (not integration):** `github-admin-gateway/handler.test.mjs` and
  `github-llm-verifier` node tests = local fixtures (no Supabase network); hermes unit suite (mocked
  Telegram transport); gateway auth live matrix NOT among these.
- **Real local execution:** root suite, psk (incl. golden 108), IMS suite+zip, infinity-loop, motion,
  viking, security 4/4, hardening 11/11, proxy 3/3, IMS drivers (mission 12/12, selfcorrection 8/8,
  e2e 8/8), orchestrator pytest 21 — all E2.
- **Not run locally:** live Supabase/Telegram/Vercel/model routes (no credentials) — reported NOT VERIFIED,
  never as passed.

## 4.5 Test-type separation

| Type | Examples | Local status |
|---|---|---|
| Unit | root unittest, hermes, psk, IMS, motion, viking | green |
| Contract/guard | check_repository_contract, repo_health, identity, router sync, SBOM | green |
| Integration (local) | hermes `test:integration` (ran green in --all), IMS drivers | green |
| E2E | ims-e2e driver (fresh-process restart), fjcod-e2e (browser) | green / skipped-needs-`--full` |
| Security | secrets 4/4, hardening 11/11, proxy 3/3, semgrep local, gitleaks CI | green / local-gitleaks BLOCKED |
| Deployment | build+zip gates green; live deploys | build green / live NOT VERIFIED |

## 4.6 Typecheck / lint / format / build (E1)

- Typecheck: **only fjcod** (`tsc -b` inside `npm run check`, ran green in --all). No root tsconfig →
  monorepo-wide typecheck absent (SEC-L2, unchanged).
- Lint: hermes `lint:shell`; no root ESLint/Prettier configs found.
- Build: vite builds (lithos/fjcod/bison) all green in --all; IMS `make_zip` green (783 992 B).

## 4.7 Dependency vulnerabilities (E2, `npm audit --audit-level=high`, the CI gate level)

| Project | exit @high | Detail |
|---|---|---|
| hermes | 0 | below-high residue only (ws override present) |
| infinity-mega-skill | 0 | **0 vulnerabilities** |
| lithos | 0 | **0 vulnerabilities** |
| bison-brand-book | 0 | **0 vulnerabilities** |
| fjcod | 0 | below-high residue |
| viking-team/motion | 0 | 5 moderate (semver; breaking fix declined — CF-7) |
| psk | n/a | **no lockfile** → `npm audit` errors (CF-8) |

## 4.8 Critical paths without automated coverage (E1)

No coverage gate exists at repo root (psk has an optional `test:coverage` script only). Uncovered
critical paths: live Owner-Gateway auth matrix, Vercel/Netlify deploy verification, ims-cloud claim
protocol (absent), Supabase edge functions live, live model routes (no keys), Room collaboration (absent).

## 4.9 Baseline metrics (machine-readable twin: `test-results.json`)

Default gate **17/0/1sk** · full gate **44/2env/5sk** · orchestrator pytest **21/3** · audits @high **0
in all lockfile projects** · identity range **17 clean** · SBOM check green · no flakes · suite anchors:
root 206 · hermes 271 · psk 66+golden108 · IMS 109 · loop 12 · motion 6 · gateway 7 · security 18.

## 4.10 Doctor decision

**No `tools/doctor/` implemented** — `scripts/doctor.mjs` (project registry + `--list`) and
`scripts/verify.mjs` (CI-parity gate, exit codes, `--plan --json`) already are the reliable equivalent
and were executed. Creating a third mechanism would violate "smallest reliable approach".

## 4.11 Machine-readable results

`reports/quality/test-results.json` (this task) · `verify.mjs` exit codes + `--plan --json` ·
per-step logs committed under `reports/quality/` and `artifacts/quality/`.
