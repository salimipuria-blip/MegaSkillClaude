---
name: master-agent
description: Invoke Master Agent (Autonomous Project Director) to plan, delegate across specialist agents, audit in 3 independent stages, persist/resume state, and deliver verified repository outcomes.
---

# Master Agent — Autonomous Project Director

Use this skill whenever the owner gives a high-level goal and expects end-to-end autonomous execution, multi-agent specialist delegation, independent 3-stage auditing, state persistence/recovery, or periodic 3-hour project audits.

## Direct CLI Commands

Run from repository root (`/home/user/MegaSkillClaude`):

```bash
# Inspect environment, Codex/local engine readiness, and current state
node master-agent/bin/master-agent.mjs doctor
node master-agent/bin/master-agent.mjs status

# Initialize or execute a full 10-stage autonomous goal
node master-agent/bin/master-agent.mjs init
node master-agent/bin/master-agent.mjs run --goal "<high-level owner goal>"

# Build a 3-scenario decision plan without mutating target files
node master-agent/bin/master-agent.mjs plan --goal "<high-level owner goal>"

# Run independent 3-stage audit or 3-hour strategic audit (3 improvement proposals)
node master-agent/bin/master-agent.mjs audit
node master-agent/bin/master-agent.mjs audit-3h

# Operational lifecycle & emergency controls
node master-agent/bin/master-agent.mjs pause --reason "owner pause"
node master-agent/bin/master-agent.mjs resume
node master-agent/bin/master-agent.mjs stop --reason "emergency stop"
node master-agent/bin/master-agent.mjs rollback --revision latest
```

## Workflow Contract

1. Always verify state via `status` before starting or resuming interrupted runs.
2. Enforce `DISCOVER -> ANALYZE -> PLAN -> DELEGATE -> EXECUTE -> VERIFY -> CHALLENGE -> REPAIR -> INTEGRATE -> DELIVER`.
3. Never allow an executor specialist to audit its own output (`Independent Auditor` is mandatory).
4. Block unauthorized actions (`BLOCKED_UNAUTHORIZED`) per task while completing allowed independent tasks.
5. Report to the owner in concise Persian backed by real exit codes and artifact paths under `master-agent/reports/` and `master-agent/state/`.
