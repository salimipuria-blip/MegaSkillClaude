# IMS — Vercel Deployment Health Check (BLK-8 evidence, 2026-12-16)

Method: Vercel **connected app** (Arena) `list_projects` / API — read-only. Direct HTTP from sandbox to
`*.vercel.app` still fails (fetch_page error, network deny), so states below come from the Vercel API, not
from an HTTP GET of the URLs. **No environment variable values were read or decrypted** (only project
metadata + deployment states; `get_env_var` never called).

## Deployment states (real API output)

| Project | Linked repo | Environment | Deployment | State | Commit |
|---|---|---|---|---|---|
| `viking-experience-command` | MegaSkillClaude | production | `dpl_8vn8piGa6NKMsBk1ZzNXmrcnM7Qy` | **READY / PROMOTED** | main `befe8d90` (our #188 squash) |
| `viking-experience-command` | MegaSkillClaude | preview | `dpl_7o2At4d6d7TFeSmTT1WFuwbBM5z9` | CANCELED (superseded) | branch `arena/2859f4a6…` `91574132` |
| `puria-salimi-cinematic` | MegaSkillClaude | production | `dpl_2b66WfqiAYa2Gut3FxsUz5PzDPDo` | **BLOCKED** | main `befe8d90` |
| `puria-salimi-cinematic` | MegaSkillClaude | production (older) | `dpl_FHyzGRyuhuhAzmEWZYyHTZey53fk` | READY / PROMOTED | `feat/ims-open-design-20261114` `f0914f8f` |
| `infinity-mega-skill-room` | Puria-Salimi-INFINITY-MEGA-SKILL- | production | `dpl_EVtiPCD4Ej7Mx3HHNemNHUjedA5s` | **ERROR** | its main `6c5eb69f` |
| `infinity-mega-skill-room` | Puria-Salimi-INFINITY-MEGA-SKILL- | preview | `dpl_J9wG3LPtJyV9c2N59J6D81Cw7D5B` | READY (STAGED) | `claude/p0-core-slice` `06b31e64` |

## Root cause of the persistent red CI check `Vercel – puria-salimi-cinematic`

The **project itself is paused by the owner**: `paused: true`, `gitProviderOptions.createDeployments:
"disabled"`, `disableRepositoryDispatchEvents: true`. Every new deployment (main and PR previews) returns
`readyState: BLOCKED`, which the GitHub check reports as failure. This is independent of any code change:
the last READY production deployment is from `f0914f8f` (2026-11 era), before pausing.
**Owner action to clear:** unpause the project (Vercel dashboard → Project Settings) or accept the red check
as expected while paused.

## Side observations (intelligence, not verification)

- `claude/p0-core-slice` (BLK-2) is **alive**: commit `06b31e64` "docs(audit): record periodic IMS review
  2026-12-15T231320Z" deployed as a READY preview 2026-12-15. Still unauditable from here (repo 403).
- `infinity-mega-skill-room` production is in ERROR state on its own repo's main — owner should inspect that
  repo's build (outside this checkout's scope).
- The IMS app URL from `infinity-mega-skill/README.md` (`infinity-mega-skill-ps88.vercel.app`) has **no
  matching project name** in the account listing (only `infinity-mega-skill-room` matches "infinity") —
  the URL may belong to a deleted/renamed project; HTTP check remains blocked from sandbox.

## Verdict impact

- BLK-8: **PARTIAL** — API-level deployment states obtained (one project proven LIVE with our commit;
  one red check root-caused to a paused project); HTTP-level health of the two IMS URLs and hermes
  `/status` still NOT VERIFIED from sandbox.
