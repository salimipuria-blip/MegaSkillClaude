# TASK 08 — AREX 3.0 Self-Correction & Evolution Audit

- Date (UTC): 2026-12-15 · Branch: `arena/2859f4a6-megaskillclaude` @ `f0914f8f`
- **Overall: PASS (local AREX loop) / PARTIAL (predictive-consequence engine not a system feature)**

## Executed evidence (this session, not claims)

| Run | Command | Result | Log |
|---|---|---|---|
| Supervised evolution (real benchmark, real reflex solver, real node:vm sandbox) | `node tools/evolve.mjs --generations 3 --patience 2 --ms 25000` | exit 0 · 2 generations · 0 accepts · champion **0.908** · stop=`converged` (plateau) · ledger 2/2 entries | `artifacts/quality/evolution-run.log` |
| Self-correction cycle with **injected real failure** | `node scripts/ims-selfcorrection-driver.mjs` | exit 0 · **8/8 checks PASS** (Scenario A repaired→green; Scenario B exhausted→honest red) | `artifacts/quality/selfcorrection-run.log` |
| Guardian suites (supervisor/evolution/invariants/hardening) | within `npm test` (109/109 PASS baseline) | PASS | `baseline-ims-test.log` |

### Scenario A — the full mandatory cycle, observed
`Observe` (3 red tests on first apply) → `Diagnose` («تلاش ترمیم 1: 3 تست قرمز به مدل برگشت.» with per-case names) → `Plan` (failure text fed back with the original plan) → `Approve` (selection gate re-runs) → `Execute` (fixed triad) → `Test` (codebreak+public+hidden+probe) → `Verify` (post-apply: `empty list ✓ basic list ✓ negatives cancel ✓`) → `Learn` (journal entry + reflect score 0.778, memory remember).

### Scenario B — the safety property
Model never fixes → `ok:false` after **bounded** calls (`llm_calls=2 ≤ 1+retryOnFail=2`), selection reason recorded, final verification red → **no fake green, ever**.

## Step-by-step findings (8.1–8.10)

| Step | Finding | Status |
|---|---|---|
| 8.1 Guardian & Validator | `supervisor.js` (4 enforced invariants: non-regression, bounded, fault-contained, auditable) + `triad.js` weighted rubric + `selectGeneration` ε-gate (`EPSILON=0.005` blocks noise) + `evaluate.js` | **PASS** |
| 8.2 Failure detection | codebreak hypotheses (3/candidate, executable probes), public/hidden/probe runs, plateau (`patience`), error budget, `regression-blocked` detection, timeout/killed infra detection | **PASS** |
| 8.3 Root-cause analysis | failing cases named with `got/want` fed back; selection `reason` explains rejection («…دیفِ کوچک (0 خط) · امتیاز 0.498/۱»); per-hypothesis verdicts in `candidate` events; every tick in ledger | **PASS** |
| 8.4 Repair planning | bounded repair loop `repairs < genes.retryOnFail` (LIMITS `[0,3]`, default 1); evolution mutation operators `OPERATORS`; supervisor refuses any repair that lowers the champion | **PASS** |
| 8.5 Predictive consequence engine | **NOT present as a named system feature.** Closest real mechanisms: `preflight` context-pressure warning before a run, ε-gate (predicts noise-acceptance), plateau detection (predicts wasted budget). The *discipline* of writing 3 predicted consequences is applied at governance level by this audit (see `predicted-consequences.json`) | **PARTIAL** |
| 8.6 Three predicted consequences for decisions | produced for every major decision in `artifacts/quality/predicted-consequences.json` | **PASS (governance)** |
| 8.7 Independent verification | post-apply re-run on the *written* file; separate-process drivers (`mission-driver`, `selfcorrection-driver`); repo `verify.mjs` gate; `infinity-loop` cross-model reviewer (live endpoint **BLOCKED**) | **PASS local / BLOCKED live** |
| 8.8 Knowledge persistence | `memory.js`: laws **locked** (existing law cannot be edited), notes, journal; `vfs`: per-file revisions + snapshots (rollback); genome: `GENOME_VERSION`, `serialiseGenome`, `diffGenomes` (versioned, diffable) | **PASS** (versioned + rollback-able) |
| 8.9 Resource optimization | `compress.js` atomise/dedup/pack-to-budget; token accounting in/out; `contextBudget`/`maxTokens`/`maxSteps` genes; time & token budgets in supervisor; plateau stop avoids wasted generations | **PASS** |
| 8.10 Stopping conditions & controlled self-modification | budgets checked **before** work (`maxGenerations`, `maxMs` default 60 s, `maxTokens`, `patience=3`, `maxErrors=2`), external `createController().abort()`, monotonic champion (rollback on `regression-blocked`), fault containment (throwing generation never corrupts champion); demonstrated live: evolution stopped itself at plateau | **PASS** |

## Security rules of the prompt vs. the real system (8, الزامات امنیتی)

| Rule | Reality | Status |
|---|---|---|
| No automatic change of security policies | no API exists to alter sandbox policy; `sandbox.js` deny-list is code, not data | **PASS (by construction)** |
| No permission change without approval | no permission objects exist to change (single-agent) | **N/A — no attack surface** |
| No secret change without approval | secrets never enter IMS (zero-network design, `redact.js`); provider keys are user-supplied at runtime only | **PASS** |
| No critical-architecture change without decision record | evolution only mutates **genes within `LIMITS` clamps**; architecture (module graph) is outside the genome | **PASS** |
| Failed repair never unlimited | `retryOnFail ≤ 3`, HTTP `retries=1`, infra retry exactly once, supervisor `maxErrors=2` | **PASS — proven in Scenario B** |
| Knowledge store versioned & rollback-able | memory laws locked + vfs revisions/snapshots + genome versioning | **PASS** |

## Gaps (honest)

1. **Predictive consequence engine** as a system component: Missing (governance substitute in use).
2. **Live cross-model independent reviewer** (`infinity-loop` with local DeepSeek): BLOCKED (no endpoint in sandbox).
3. Root **verify gate** currently red due to B-1 (branch drift) — the guardian *correctly* refuses push; repair decision recorded in `predicted-consequences.json`.

## Decisions / risks / three predicted consequences → see `predicted-consequences.json`
