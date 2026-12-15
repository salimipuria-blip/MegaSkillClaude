# IMS — Next Roadmap (TASK 10)

Ordered by priority. Each item: why · what · done-when.

## P0 — none

## P1 — unblock the audit's missing half
1. **Restore access to `Puria-Salimi-INFINITY-MEGA-SKILL-`** (owner, Arena GitHub reconnect).
   - Why: BLK-1/2/3/4 all collapse into it; `claude/p0-core-slice`, blueprint, ims-cloud, ims-room live there.
   - Done when: `gh repo view` succeeds → run the prepared checklists (`owner-worker-flow.md`, `ims-room-report.md`) as delta-audit.
2. ~~Decide the merge of `origin/main` into the working branch~~ **✅ DONE 2026-12-15** — merged twice (after #187 squash and after #181), clean `ort` merges, verify gate green (24/0/1sk) after the second.

## P2 — close the open risks
3. ~~Merge PR #181 (`ws` 8.23.1 override)~~ **✅ DONE 2026-12-15** — squashed as `5b105d22`; `Dependencies (hermes)` green on main. Follow-up **PR #188** (motion `cross-spawn` 7.0.6→7.1.2) squashed as `befe8d90`; `Dependencies (viking-team/motion)` green on main. Both `npm audit --audit-level=high` locally exit 0; only moderate `semver` remains (breaking fix deliberately not taken).
4. **Live-prove the owner gateway**: install Deno, set `SUPABASE_URL/SUPABASE_ANON_KEY/GITHUB_ADMIN_USER_IDS/GITHUB_ADMIN_TOKEN` in secret store, redeploy function, run the real 401/403/503 matrix; then TASK 06.4 flips PARTIAL→PASS.
5. **Open Design runtime** (only with approval): install Docker → `integrations/open-design/install.sh` → `docker compose ps` + authed `/api/health` → render one real design artifact (the file's own proof requirements).
6. **Live deployment health** (owner side): **PARTIAL evidence 2026-12-16** — Vercel API via connected app proves `viking-experience-command` production READY/PROMOTED at main `befe8d90` and root-causes the red `Vercel – puria-salimi-cinematic` check to the owner-paused project (`paused:true`); `infinity-mega-skill-room` production is in ERROR. Still owner: open the two IMS URLs from `infinity-mega-skill/README.md` (HTTP blocked from sandbox); hermes via Telegram `/status` (`HERMES_URL`, `HEALTH_KEY`); unpause puria project to clear its check.

## P3 — hygiene
7. ~~Push branch after review → let GitHub Actions run~~ **✅ DONE** — branch pushed; PR #187 (our audit, squash `c9e22aa3`), #181, #188 all merged after their checks were observed (31 pass/1 known Vercel fail on #188); main head `befe8d90` green on Dependencies/SBOM/Secrets/router.
8. ~~Run gitleaks (and semgrep) once binaries available~~ **PARTIAL** — semgrep DONE locally (`artifacts/quality/local-semgrep-scan.json`: 843 files, 0 findings, canary-validated); gitleaks local BLOCKED after 3 attempts (`release-assets.githubusercontent.com` unreachable from sandbox, no Go toolchain) — CI `Secrets (gitleaks, full history)` green as compensating control.
9. `infinity-loop doctor` against a local DeepSeek endpoint → live cross-model review of a real plan/diff.
10. Optional: add `tsc --noEmit` for the JS monorepo; materialize orchestrator baseline artifacts for the strict pytest gate.
11. Keep using the two drivers as smoke tests: `node scripts/ims-mission-driver.mjs && node scripts/ims-selfcorrection-driver.mjs && node scripts/ims-e2e-driver.mjs && node scripts/ims-e2e-verifier.mjs`.

## Explicit non-goals (until owner decides)
- No new paid services, no cloud resources, no CI triggering, no merges/rebases/force-pushes without permission.
- No stand-in `ims-cloud`/`ims-room` built here (would be construction, not verification — see D8).
