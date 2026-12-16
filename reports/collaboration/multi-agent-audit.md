# TASK 07 — Multi-Agent Collaboration Audit (V2.0)

Generated: 2026-12-16 (UTC) · Fresh E2 this session. Complements `room-readiness.md`.

## Claim under audit
"IMS supports multi-agent collaboration" — **NOT SUPPORTED by any accessible code**. Evidence by
category:

### A. What looks multi-agent but is not
| Component | Reality | Evidence |
|---|---|---|
| Triad A/B/C | 3 **strategies** generated and measured by ONE agent process, winner selected (`selection` event) — no independent identities, no messaging between them | E1 `triad.js` (374 lines), `agent.js` selection event; E2 mission driver |
| `task-orchestrator` edge fn | A **sequential pipeline router**: classify → skill-router → prompt-compiler → global-free-llm-mesh, chained server-to-server with forwarded auth. One caller, three services, no peer channel | E1 full source (index.ts, 17 logical lines minified) |
| hermes worker | One bot; `who.role` gates tools (owner gets Google+GitHub tools, others null) — role *gating*, not agent *dialogue* | E1 `worker.mjs:444` |
| Supervisor | Watchdog over generations of ONE run | E1 `supervisor.js` |

### B. What would be required for the claim (all absent)
1. ≥2 independently identified agent runtimes with separate credentials/state
2. A message transport (mailbox/queue) with delivery semantics
3. Durable conversation state shared across those agents
4. Authn/authz on the channel (who may read/write which thread)
5. Executed evidence: agents A and B exchanging ≥1 authenticated message round-trip with persisted
   receipt + independent read-back

None of 1–5 exist in this checkout (grep + path probes this session). PR #146 adds an **agent bank
registry** (`registry/agents.json`, +75 lines, OPEN) — definitions of roles, still no runtime channel;
and it does not contain Room files (verified: 10/10 file list).

### C. The strongest honest analogue (executed fresh)
`hermes/workspaces` — **8/8 PASS this session**:
- owner vs member vs stranger role separation with server-checked join codes (one-use)
- per-workspace memory: "member … never the owner's memory", other workspaces private
- admin-only profile edits, quotas, pause
This is multi-*user* isolation around a single bot — real, tested, and explicitly **not** re-labelled
multi-agent.

## Ruling
- Multi-agent collaboration claim: **NOT MET → BLOCKED** (component positively absent).
- Analogue (role-isolated messaging infrastructure): **VERIFIED 8/8 fresh**.
- E-level stays local; no upgrade without CF-1 access.

## Recommended order (when authorized)
1. CF-1 repo access → delta-audit real ims-room against `room-readiness.md` table.
2. If instead authorized to build: minimal 2-agent mailbox in this repo first (construction track,
   separate from verification claims), reusing hermes workspace authz patterns.
