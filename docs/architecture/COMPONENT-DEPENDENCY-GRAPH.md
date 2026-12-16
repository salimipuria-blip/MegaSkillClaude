# TASK 03 — Component Dependency Graph (V2.0)

Generated: 2026-12-16 (UTC) · E1 = imports/config read from source; E2 edges marked where executed.

## Mermaid graph

```mermaid
flowchart TB
  subgraph LOCAL_ACTIVE["Local active core (VERIFIED_LOCAL E2)"]
    MD[ims-mission-driver.mjs] --> AGENT
    E2ED[ims-e2e-driver + verifier] --> AGENT
    SC[ims-selfcorrection-driver] --> EV[tools/evolve.mjs]
    AGENT["infinity-mega-skill/src/core/agent.js"] --> VFS[vfs.js VirtualFS]
    AGENT --> REF[reflex.js taskForPrompt]
    AGENT --> EVAL[evals.js TASKS]
    AGENT --> MEM[memory.js]
    AGENT --> GEN[genome.js]
    EV --> AGENT
    ZIP[tools/make_zip.mjs] --> APP[infinity-mega-skill app]
    SERVE[tools/serve.mjs] --> APP
  end

  subgraph PSK["psk routing engine (E2 golden 108)"]
    API[psk/api/_core.mjs] --> ENG[engine/providers.mjs free-only policy]
    ENG --> GROQ[groq] & CER[cerebras] & GEM[gemini] & OR[openrouter :free only]
    GOLD[routing-golden.mjs] --> ENG
  end

  subgraph CLOUD["Supabase edge (STATIC_ONLY E1, live NOT_VERIFIED)"]
    GW[github-admin-gateway handler] --> SUP[/auth/v1 user check/]
    TO[task-orchestrator] --> D1[(D1: task_executions etc.)]
    SO[skill-orchestrator] --> D1
    PC[prompt-compiler] --> TO
    SR[skill-router] --> D1
    FR[free-llm-router / global-free-llm-mesh] --> D1
    SCAN[github-llm-scanner/verifier] --> D1
  end

  subgraph HERMES["hermes (E2 271 tests)"]
    HW[worker.mjs Telegram+Gemini/CF AI] --> DO[(Durable Objects SQLite)]
    HW --> KV[(KV MEMORY)]
  end

  subgraph MISSING["Absent in this checkout (CF-2)"]
    IWW[ims-cloud Worker claim/lease]
    ROOM[ims-room collaboration]
  end

  subgraph BLOCKEDG["Blocked integrations"]
    OD[integrations/open-design] -. Docker missing .-> BLK6[BLK-6]
    DENO[deno gateway runtime] -. deno missing .-> BLK7[BLK-7]
  end

  AGENT -.->|delegates via HTTP if keys set| API
  GW -.->|deployed on Supabase| TO
  MD --> PSK
```

## Edge inventory (text)

| From → To | Kind | Evidence |
|---|---|---|
| drivers → `src/core/*` | import | E2 executed 12/12, 8/8, 8/8 |
| `agent.js` → vfs/reflex/evals/memory/genome | import | E1 + E2 execution |
| `evolve.mjs` → `agent.js`/evals | import | E2 run (0.908) |
| `psk/api` → `engine/providers` | import | E2 golden 108/108 |
| providers → groq/cerebras/gemini/openrouter | HTTPS (only if key set) | E1 config; E2: no keys → 0 live calls |
| gateway → Supabase `/auth/v1/user` | HTTPS | E1 code; E2: mocked tests only |
| task/skill-orchestrator → D1 tables | SQL (migrations) | E1 schema; live DB unreachable |
| hermes worker → DO/KV | CF runtime | E1 code; E2: 271 unit tests; deploy unverified |
| local core → psk (delegation) | would be HTTP | E2 drivers run offline (no keys) |
| ims-cloud/ims-room | **no edges — components absent** | E1 grep 0 hits (CF-2) |
| open-design → docker daemon | exec | E2 docker missing → blocked |

## Competing sources of truth (3.13 explicit)

| Domain | Candidates | Resolution status |
|---|---|---|
| Orchestration | local `agent.js` · `orchestrator/` (historical) · `task-orchestrator` (cloud) | local = active truth for audits; cloud unverified; historical labelled in README |
| Skill routing | psk engine · skill-router fn · plugins/mega-skills-router · .claude/skills router · library index | drift fixed once (`b73e6e6a`); no automated cross-check → residual risk |
| Task ledger | D1 `task_executions` schema vs (absent) runtime writer | schema-only; no live truth yet |
