# TASK 07 — IMS Room Readiness (V2.0)

Generated: 2026-12-16 (UTC) · HEAD tree · Fresh E2 this session. No source modified.

## Verdict: **BLOCKED** (positively identified missing component, not "not verified")

The acceptance criterion — *two independent agents must exchange messages with authentication,
durable storage, and access control* — **NOT MET**: no `ims-room` code exists in any accessible
location.

## Fresh evidence (this session)

| Probe | Result |
|---|---|
| Repo-wide grep `ims-room` across all code extensions | **0 hits** (only skill-doc text in `library/github-skills/` skill bundles, not the app) |
| `find -iname '*room*'` (excl. node_modules/.git) | only `artifacts/verification/ims-room-report.md` (report) + unrelated skill folders |
| PR search `room` (all states) | only PR #187 (router index sync — unrelated) |
| PR #146 (the "missing pieces" PR) | **OPEN, 10 files: registry/{agents,models,providers}.json + blueprint — NO Room files** (corrects an earlier session note that placed Room in #146; the agent bank is there, Room is not) |
| `registry/` in working tree | **absent** (confirms #146 unmerged) |

## Step-by-step (7.1–7.10)

| Step | Required | Fresh finding | Status |
|---|---|---|---|
| 7.1 | review `apps/ims-room` | path absent; 0 code hits | **BLOCKED** |
| 7.2 | runtime/Node compatibility | no room runtime; IMS suites run on Node v22.22.3 (proven repeatedly) | N/A |
| 7.3 | persistence/storage | no room storage. Existing primitives: VirtualFS revisions, memory journal, Supabase migrations, hermes KV/DO | analogues only |
| 7.4 | authn/authz | no room auth. Existing: hermes workspaces roles, gateway allowlist | analogues only |
| 7.5 | Owner/Worker/Verifier tiers in a room | no such roles anywhere | **BLOCKED** |
| 7.6 | send/receive message API | none for agents | **BLOCKED** |
| 7.7 | inter-agent communication | none — triad = 3 *strategies* of ONE agent, not 3 agents | **BLOCKED** |
| 7.8 | conversation state | hermes human↔bot memory + IMS `state.messages` (single session) | analogue |
| 7.9 | access limits / no leakage | hermes workspace isolation **fresh: 8/8 PASS** (`node --test hermes/workspaces.test.mjs`, this session) — owner/member/stranger separation, per-workspace memory, one-use join codes, quota/pause | **PASS (analogue, executed)** |
| 7.10 | executed exchange between ≥2 independent roles | **partial**: same 8/8 suite exercises owner vs member vs stranger against one bot with stubbed transport — human roles, not two independent agents | **PARTIAL** |

## What IS positively verified (never upgraded to "multi-agent")

1. **Role-isolated message handling with authz + quotas** — hermes workspaces, 8/8 fresh (E2).
2. **A three-service cloud pipeline exists** (`task-orchestrator` → `skill-router` → `prompt-compiler`
   → `global-free-llm-mesh`): POST-only, `authorization` header mandatory (401 without, checked
   BEFORE any routing), fail-closed 503 when no installed skill matches ("on-demand installation is
   disabled"), errors never swallowed (`ok:false` + message). This is **service composition, not
   agent-to-agent messaging** — no mailbox, no delivery receipts, no two-way channel.

## Root cause / required resource / safe next action

- **Root cause:** same as TASK 06 — the room (if it exists) lives behind CF-1 (inaccessible owner repo).
- **Required:** (a) GitHub access to the owner repo, **or** (b) explicit owner authorization to *build*
  a room here (construction ≠ verification).
- **Safe next step when access lands:** re-run this 7.1–7.10 table against the real app — it doubles
  as the delta-audit checklist.

## Three predicted consequences

1. Final verdict stays `PARTIALLY OPERATIONAL` with room capability listed as a top blocker.
2. No redundant room gets built that would diverge from the real IMS design.
3. On access grant, the audit is bounded and pre-specified (this file).
