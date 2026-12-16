# TASK 08 — Skill Contract Verification (V2.0)

Generated: 2026-12-16 (UTC) · All numbers below are **fresh runs this session** (E2). No source modified.

## Verdict: PASS_LOCAL (skill-side contracts verified; two agent-side fields remain ❌ by absence)

## 1. Skill library contracts (executed)

| Contract | Fresh result | Meaning |
|---|---|---|
| Canonical-source drift guard `python3 scripts/sync_skill_library.py --check` | **exit 0 · 0 differing files** | library skills are byte-identical to canonical source — the install contract's precondition holds |
| psk skill/routing suite `npm test` | **66/66 PASS** | skill index/router/trigger behavior contract |
| psk golden routing `npm run routing:golden` | **snapshot matches (108 cases), exit 0** | routing behavior is pinned — no silent contract drift |
| Skill library integrity (TASK 02/04, this session) | 15/15 hashes verified; library/skills SHA-checked in gate | install-time hash contract |

## 2. Agent↔skill surface contracts (executed)

- **Event-stream contract** (field 8 of the agent contract): live capture this session —
  `start -> phase -> generate -> candidate -> selection -> … -> done`, 12 typed events, terminal
  state always emitted (reflex/null-llm degraded path emitted one `error` event then `done` — typed,
  ordered, no silent death).
- **Task-family contract** (`evals.js`): goal → exactly one of 10 families with public+hidden cases;
  mission driver fresh **12/12** proves route/honesty/selection/apply/journal behavior (TASK 06 run,
  same session).
- **Selection contract** (triad): winner chosen by measured score with a human-readable reason —
  `selection.reason` never a bare claim (TASK 04 evolution run ledger: champion monotonic).

## 3. Cloud skill pipeline contracts (source audit only — no Deno runtime here)

`skill-router`, `prompt-compiler`, `skill-installer` edge functions (E1 read):
- `task-orchestrator` (their caller) documents the enforced chain: **preinstalled-only** skills
  (health: `skill_install_mode: preinstalled-only`), on-demand install **disabled** (503 fail-closed
  when no match), auth header forwarded to every hop, `max_skill_chars` bound (60 000 default) on
  compilation.
- Honest limit: these three have **no local test files** (only gateway + llm-verifier do); contract
  verification for them = source semantics + the fail-closed caller behavior. **No test = no PASS
  claimed** for the edge functions themselves (disclosed as source-audit, E1).

## 4. What is NOT verified (never upgraded)

1. Skill install flow end-to-end against a live Supabase (needs BLK-7 credentials).
2. On-demand skill installation — disabled by design (verified as *disabled*, not as working).
3. Agent bank/role registry (PR #146 OPEN, unmerged — registry/ absent from tree).

## Fresh receipts (all this session)
`psk 66/66` · `golden 108/108` · `sync-check 0 diffs` · `repository-contract pytest 4/4` ·
`IMS core 109/109` · `event-stream capture OK` — see `contract-test-results.json`.
