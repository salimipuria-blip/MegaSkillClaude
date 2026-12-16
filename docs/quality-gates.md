# Quality Gates (V2.0 reference)

How this repository's gates work, what each returns, and how to consume them machine-readably.
Evidence of a full run: `reports/quality/BASELINE-REPORT.md` + `reports/quality/test-results.json`.

## 1. The aggregate gate — `scripts/verify.mjs`

```bash
node scripts/verify.mjs                 # default: repo-wide jobs + jobs whose folder changed
node scripts/verify.mjs --all           # all 14 jobs (what this baseline ran: 44/2/5)
node scripts/verify.mjs --full          # + heavy real-browser e2e (fjcod-e2e)
node scripts/verify.mjs --plan --json   # machine-readable plan: jobs, steps, skip reasons, changed files
node scripts/verify.mjs --strict        # a locally-skipped step counts as failure
node scripts/verify.mjs --pr-title "…"  # enables the PR-title check step (else it is a visible skip)
```

- **Exit codes:** 0 = all executed steps green (skips are reported, not hidden); non-zero = at least one
  failure — the gate prints `do not push`.
- **Job selection** is parsed from `.github/workflows/ci.yml`, so local runs track CI steps without
  executing GitHub Actions (rule 10): repo-wide jobs always run; folder jobs run when that folder has
  changes vs `--base` (default `main`).
- **Skips are explicit** (`–` lines with reasons: missing tool, heavy browser, PR-title) and are counted
  separately from passes — a skip is never a pass.

## 2. Project registries — `scripts/doctor.mjs`

`node scripts/doctor.mjs --list` prints the per-project check/test/build commands (repo, psk, lithos,
fjcod, bison, …). Each project's `npm run check` bundles typecheck/tests/build where defined.

## 3. Python

- Root suite: `python3 -m unittest discover -s tests -p "test_*.py"` (stdlib only; 206 tests).
- Orchestrator: **requires pytest** — system pip is PEP-668 blocked; use the venv procedure:
  `python3 -m venv ~/ims-venv && ~/ims-venv/bin/pip install pytest pyyaml`
  then `cd orchestrator && ~/ims-venv/bin/python -m pytest -q -ra tests` (21 pass / 3 designed skips).
- Identity guard: `python3 scripts/check_commit_identity.py --range "origin/main...HEAD"` — scope is the
  branch's own commits; inherited history carries pre-existing Claude trailers that the checker's
  docstring places out of scope. **The clone must be unshallowed** — a shallow boundary on `origin/main`
  inflates the range to the whole inherited history (incident + fix recorded in BASELINE-REPORT §4.3).

## 4. Dependency audit (security gate level)

`cd <project> && npm audit --audit-level=high` — same command CI's `Dependencies (*)` jobs run.
Baseline: all lockfile projects exit 0; psk has no lockfile (audit errors — known gap).

## 5. Semgrep / gitleaks

- Semgrep local: `semgrep scan --config .semgrep/ --json --metrics off` (offline rules; validate with a
  planted `eval()` canary — it must be caught).
- Gitleaks local: `gitleaks dir . --config .gitleaks.toml --baseline-path .secrets.baseline` once a
  binary is available; until then CI `Secrets (gitleaks, full history)` is the compensating control.

## 6. IMS app gate

`cd infinity-mega-skill && npm run verify` → check + tests + zip (size/entry assertions).

## 7. Before every push

Run the default `node scripts/verify.mjs`; green exit 0 required. For full-parity evidence run `--all`
and classify any failure as CODE or ENVIRONMENT_LIMITATION with a compensation (see test-results.json).
