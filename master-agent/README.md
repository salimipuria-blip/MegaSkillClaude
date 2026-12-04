# Master Agent — Autonomous Project Director (`@psk/master-agent`)

Zero-dependency Node.js (ESM) autonomous project director for `MegaSkillClaude`, implementing persistent checkpointing, dynamic multi-specialist orchestration, 3-scenario probabilistic decision forecasting, independent 3-stage auditing, and per-task authority isolation.

## Identity

- **Name:** `Master Agent`
- **Role:** `Autonomous Project Director`
- **Owner:** `Human`
- **Execution Engine:** `Codex` (auto-probes `codex` CLI; executes natively via `local-verified-worker` when `codex` CLI is absent without simulating unavailable binaries)
- **Persistence:** `Required` (`master-agent/state/`)
- **Delegation:** `Adaptive` (12 specialist roles, conflict-free file locks, bounded recursion)
- **Decision Making:** `Evidence-driven`

## Direct Invocation

Run from the repository root (`/home/user/MegaSkillClaude`):

```bash
# Environment & state diagnostics
node master-agent/bin/master-agent.mjs doctor
node master-agent/bin/master-agent.mjs status

# Initialize state & run an autonomous goal through all 10 stages
node master-agent/bin/master-agent.mjs init
node master-agent/bin/master-agent.mjs run --goal "Verify monorepo inventory, secret safety, and syntax health"

# Run a custom multi-specialist task manifest
node master-agent/bin/master-agent.mjs delegate --goal "Custom goal" --tasks-file path/to/tasks.json

# Run 3-hour strategic audit (produces 3 documented improvement proposals)
node master-agent/bin/master-agent.mjs audit-3h

# Operational controls & emergency recovery
node master-agent/bin/master-agent.mjs pause --reason "Maintenance window"
node master-agent/bin/master-agent.mjs resume
node master-agent/bin/master-agent.mjs stop --reason "Emergency halt"
node master-agent/bin/master-agent.mjs rollback --revision latest
node master-agent/bin/master-agent.mjs history --limit 20
```

## Architecture & Modules

- `bin/master-agent.mjs` — Direct CLI entrypoint.
- `config/master-agent.config.json` — Identity, engine adapter, specialist roster, and immutable authority policy.
- `src/policy.mjs` — Runtime discovery (`execFile`, `shell: false`), `sha256` hashing, secret pattern guard, and per-task authority isolation (`BLOCKED_UNAUTHORIZED`).
- `src/state.mjs` — Atomic JSON persistence, checkpoint save/restore without full-history replay, exclusive file locks, and separation of `claimedFacts` vs `provenFacts`.
- `src/decision.mjs` — 3-scenario probabilistic forecast (`optimistic`, `realistic`, `failure_mode`), conflict-free parallel DAG batching, rollback plan, and actual-vs-predicted comparison.
- `src/specialists.mjs` — On-demand specialist pool (`Architect`, `Research`, `Planning`, `Frontend`, `Backend`, `Database`, `Debugging`, `Security`, `Testing`, `Performance`, `Independent Auditor`, `Integration`), weak-output rejection, automated Debugging repair, snapshot rollback, and idle termination.
- `src/auditor.mjs` — Enforces `executorId !== auditorId`, 3-stage audit gate (structural, real boundary/test execution, security/regression/acceptance), and periodic 3-hour audit.
- `src/improvement.mjs` — Specialist telemetry scoring, pattern extraction, and reversible policy revisions (`master-agent/state/policy-revisions/`) that strictly forbid touching owner/security rules.
- `src/orchestrator.mjs` — Full 10-stage loop (`DISCOVER -> ANALYZE -> PLAN -> DELEGATE -> EXECUTE -> VERIFY -> CHALLENGE -> REPAIR -> INTEGRATE -> DELIVER`).

## Tests

```bash
npm --prefix master-agent run check
npm --prefix master-agent test
```
