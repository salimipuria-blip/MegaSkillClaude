# IMS — Next Roadmap (TASK 10)

Ordered by priority. Each item: why · what · done-when.

## P0 — none

## P1 — unblock the audit's missing half
1. **Restore access to `Puria-Salimi-INFINITY-MEGA-SKILL-`** (owner, Arena GitHub reconnect).
   - Why: BLK-1/2/3/4 all collapse into it; `claude/p0-core-slice`, blueprint, ims-cloud, ims-room live there.
   - Done when: `gh repo view` succeeds → run the prepared checklists (`owner-worker-flow.md`, `ims-room-report.md`) as delta-audit.
2. **Decide the merge of `origin/main` into the working branch** (owner permission; analysis already done: merge-base `43394a14`, zero overlap, `merge-tree` clean, tree already content-synced so the merge will be trivial).
   - Why: branch is still 3 commits behind main in history even though content now matches; PR workflow (one branch = one PR) expects an up-to-date base.
   - Done when: merge or rebase performed with permission + verify gate re-run green.

## P2 — close the open risks
3. **Merge PR #181** (`ws` 8.23.1 override) → re-run `npm audit --prefix hermes` expecting 0.
4. **Live-prove the owner gateway**: install Deno, set `SUPABASE_URL/SUPABASE_ANON_KEY/GITHUB_ADMIN_USER_IDS/GITHUB_ADMIN_TOKEN` in secret store, redeploy function, run the real 401/403/503 matrix; then TASK 06.4 flips PARTIAL→PASS.
5. **Open Design runtime** (only with approval): install Docker → `integrations/open-design/install.sh` → `docker compose ps` + authed `/api/health` → render one real design artifact (the file's own proof requirements).
6. **Live deployment health** (owner side): open the two IMS URLs from `infinity-mega-skill/README.md`; hermes via Telegram `/status` or the «Hermes live health» workflow (`HERMES_URL`, `HEALTH_KEY`).

## P3 — hygiene
7. Push branch after review → let GitHub Actions run (external confirmation of local 13/0 gate).
8. Run `gitleaks detect --baseline-path .secrets.baseline` (and semgrep) once binaries available.
9. `infinity-loop doctor` against a local DeepSeek endpoint → live cross-model review of a real plan/diff.
10. Optional: add `tsc --noEmit` for the JS monorepo; materialize orchestrator baseline artifacts for the strict pytest gate.
11. Keep using the two drivers as smoke tests: `node scripts/ims-mission-driver.mjs && node scripts/ims-selfcorrection-driver.mjs && node scripts/ims-e2e-driver.mjs && node scripts/ims-e2e-verifier.mjs`.

## Explicit non-goals (until owner decides)
- No new paid services, no cloud resources, no CI triggering, no merges/rebases/force-pushes without permission.
- No stand-in `ims-cloud`/`ims-room` built here (would be construction, not verification — see D8).
