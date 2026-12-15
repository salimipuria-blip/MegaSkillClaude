# IMS — Remaining Blockers (TASK 10)

Each blocker: root cause · required permission/resource · safe next action. Nothing here is claimed as working.

| ID | Blocker | Root cause | Required permission/resource | Safe next action | Priority |
|---|---|---|---|---|---|
| BLK-1 | Prompt-named repo `salimipuria-blip/Puria-Salimi-INFINITY-MEGA-SKILL-` unreachable | GitHub App/integration lacks access (`gh repo view` → *Resource not accessible by integration*; `git ls-remote` → 403); repo linked from this repo's README so it exists | Reconnect/grant GitHub access to that repository in Arena (owner action) | After access: re-run TASK 01/06/07 checklists (already written) as a delta-audit | P1 |
| BLK-2 | `claude/p0-core-slice` branch not auditable | lives in BLK-1's repo; absent from all 108 refs of this repo | same as BLK-1 | compare against merge-base once fetched; no merge without analysis+permission | P1 |
| BLK-3 | `apps/ims-cloud` (Owner→Worker + D1 ledger + claim/lease/heartbeat) does not exist here | component never ported to this repo (0 code hits for ledger/claim/lease/D1) | BLK-1 access, **or** explicit owner approval to *build* it here (construction ≠ verification) | re-audit with `owner-worker-flow.md` checklist | P1 |
| BLK-4 | `apps/ims-room` (agent↔agent messaging) does not exist here | same | same | re-audit with `ims-room-report.md` checklist | P1 |
| BLK-5 | hermes: 3 high vulnerabilities (`ws` ≤8.22.2 DoS, GHSA-37g9-w4hg-h9qr) via wrangler/miniflare dev chain | main has **open PR #181** (override `ws 8.23.1`) — not merged yet | owner merges PR #181 | `npm audit --prefix hermes` → expect 0 after merge; no `--force` in prod paths | P2 |
| BLK-6 | `integrations/open-design` runtime never executed | Docker absent in sandbox; launcher self-declares «runtime installation unverified» | owner-approved Docker installation (no root installs without approval) | `bash integrations/open-design/install.sh` → `docker compose ps` → authed `GET /api/health` → render one artifact | P2 |
| BLK-7 | Owner gateway protection live-unproven | tests are mocked Auth/GitHub by design; Deno + `SUPABASE_*` secrets absent; function not redeployed | secrets in env/secret-store (never git) + Deno runtime + redeploy permission | run live 401/403/503 matrix, then flip 6.4 from PARTIAL to PASS | P2 |
| BLK-8 | Live deployments (Vercel IMS, Cloudflare hermes, Netlify) not health-checked | sandbox outbound network limited to github/npm/pypi (`vercel.app`, `workers.dev` → 000/blocked) | network allowlist OR owner-side check | owner opens the two IMS URLs from README; hermes via `/status` or «Hermes live health» workflow (needs `HERMES_URL`+`HEALTH_KEY`) | P2 |
| BLK-9 | GitHub Actions CI not executed | prompt rule 7 forbids using Actions as the execution engine | owner decision to push and let CI run | push branch (after review) → treat CI as external confirmation of the local 13/0 gate | P3 |
| BLK-10 | `infinity-loop` live cross-model review unproven | no local OpenAI-compatible endpoint (Ollama/LM Studio) in sandbox | owner runs DeepSeek locally | `infinity-loop doctor` → `review --plan` on owner machine | P3 |
| BLK-11 | gitleaks/semgrep not run | binaries missing (configs + `.secrets.baseline` exist) | install binaries (small, free) or run via CI later | `gitleaks detect --baseline-path .secrets.baseline` when available | P3 |
| BLK-12 | orchestrator 3 materialization tests skip | historical external artifacts absent (documented strict gate exists) | materialize `skills/registry/BASELINE_ARTIFACTS.json` artifacts | `pytest --require-materialized-skills` once artifacts present | P3 |

**Rule honoured:** no blocker is reported as PASS; no fix was fabricated.
