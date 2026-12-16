# TASK 02 — Environment Audit (V2.0)

Generated: 2026-12-16 (UTC) · All findings E2 (executed this session) unless marked E1.
Read-only task: **nothing was installed, no value of any secret was printed, no GitHub Actions used.**

## 2.1 Dev Container configuration (E1)

Present: `.devcontainer/devcontainer.json` + `.devcontainer/post-create.sh`.

| Declared | Purpose |
|---|---|
| image `javascript-node:1-22-bookworm` | Node 22 base |
| feature python **3.12** | orchestrator/python tests |
| feature github-cli, claude-code | `gh` + Claude Code CLI |
| postCreate `bash .devcontainer/post-create.sh` | npm ci ×4 (hermes, lithos, fjcod, bison), npm install psk, pip install pytest+pyyaml, Deno install from deno.land, `node scripts/doctor.mjs --list` |
| forwardPorts 5173/4173/8787/3000 | Vite / wrangler dev / psk |
| VS Code extensions (incl. `github.vscode-github-actions`) | editor-only; **no workflow is executed by this audit** |

**This session does NOT run inside that container** — it runs in an E2B sandbox (vars `E2B_SANDBOX*`
present). Declared-vs-actual differences are recorded in §2.2/§2.5 instead of being assumed equal.

## 2.2/2.3/2.4 Runtimes and tools — presence AND real executability (E2)

Each tool was invoked (`command -v` + `--version`), not just looked up in a manifest:

| Tool | Status | Version (executed) |
|---|---|---|
| git | ✅ executable | 2.39.5 |
| node / npm / npx | ✅ executable | v22.22.3 / 10.9.8 / 10.9.8 |
| python3 / pip3 | ✅ executable | **3.11.2** / pip 23.0.1 |
| gh | ✅ executable (authed, §2.7) | 2.23.0 |
| yarn | ✅ executable | 1.22.22 |
| curl / jq / make / gcc | ✅ executable | 7.88.1 / 1.6 / 4.3 / 12.2.0 |
| docker | ❌ MISSING | — (blocks BLK-6 open-design) |
| deno | ❌ MISSING | — (post-create would install it; deno.land unreachable from sandbox anyway) |
| pnpm / bun / go / rustc / java / ruby | ❌ MISSING | not required by repo scripts discovered |
| opencode / codex CLI | ❌ MISSING | no repo script references them as executables |
| tsc | ❌ MISSING | no repo typecheck step exists (SEC-L2 finding) |
| claude CLI | ❌ MISSING | declared devcontainer feature; absent here |

## 2.5 Missing vs available (no packages installed this task)

- **Available & proven in-session:** npm ci (39+43 pkg installs during earlier tasks), pytest venv
  (`/home/user/ims-venv`, 9.2.0), semgrep venv (`/home/user/semgrep-venv`, 1.189.0).
- **Missing but BLOCKED-by-policy/owner (not installed):** docker (needs owner approval/root),
  deno (needs network to deno.land + approval), gitleaks binary (asset host unreachable, 3 attempts).
- **Missing and not required:** pnpm, bun, go, rustc, java, ruby, tsc, opencode, codex.

## 2.6 Environment variables — names only, values never printed (E2)

Full name list (18): `E2B_EVENTS_ADDRESS, E2B_SANDBOX, E2B_SANDBOX_ID, E2B_TEMPLATE_ID, GH_TOKEN,
GITHUB_TOKEN, GIT_TERMINAL_PROMPT, HOME, LOGNAME, PATH, PS1, PWD, SHELL, SHLVL, USER, _`.

Absent (referenced by docs, required for BLK-6/7/8/10): `SUPABASE_URL, SUPABASE_KEY, OPENAI_API_KEY,
ANTHROPIC_API_KEY, CLOUDFLARE_*, VERCEL_*, HERMES_URL, HEALTH_KEY`.
**No `printenv`, `echo $VAR`, or secret file was read at any point in this task.**

## 2.7 Credential sources and secret handling (E2, structure only)

| Source | State |
|---|---|
| `GH_TOKEN` env | present; `gh auth status` → logged in as `salimipuria-blip`, token value **redacted, never printed** |
| `GITHUB_TOKEN` env | present (name only) |
| `git config credential.helper` | none |
| `~/.netrc` | absent |
| `~/.ssh` | absent |
| `~/.claude` | absent |
| Repo | `.env.example` (names only) + `.secrets.baseline` (gitleaks baseline); no `.env` committed |

## 2.8 Safe command execution model (established & used)

1. Explicit cwd per command (`/home/user/MegaSkillClaude` or a subproject) — every call this session.
2. Bounded timeouts on every command (bash `timeout` parameter; no unbounded loops — repair cap 3).
3. Controlled environment: only the 18 names above; no exported secrets; no `eval` of remote content.
4. No uncontrolled shell interpolation: commands written literally; no user-data embedded in shell strings.
5. No secret exposure: values never printed/committed/transmitted (rule 9 upheld; verified by the fact
   that only `cut -d= -f1` was used on `env`).
6. Network: allowlist proven live this session — `github.com 200`, `registry.npmjs.org 200`, `pypi.org 200`;
   `vercel.app 000`, `workers.dev 000`, `release-assets.githubusercontent.com 000` (blocked).

## 2.9 Reproducible dependency installation procedure (proven, E2)

```
npm ci --prefix <project> --no-audit --no-fund     # hermes/lithos/fjcod/bison/ims (lockfile projects)
npm install --prefix psk --no-audit --no-fund      # psk has no lockfile (finding CF-8)
python3 -m venv <venv> && <venv>/pip install pytest pyyaml   # used: /home/user/ims-venv
<venv>/pip install semgrep                          # used: /home/user/semgrep-venv
```
Proven end-to-end by the from-scratch wipe+reinstall rerun (23/23 green,
`artifacts/final/IMS-RERUN-RESULTS.json`). `.devcontainer/post-create.sh` is the equivalent
Codespace procedure (E1; its Deno step is unexecutable here).

## 2.10 Durable state requirements

- This sandbox is **disposable** (`E2B_SANDBOX_ID` present; disk 21G total/18G free). Nothing here may be
  treated as hosting: evidence is persisted by committing `reports/` + `artifacts/` to git, and live state
  lives only in GitHub + Vercel/Supabase (owner-side).
- Cross-run durability achieved via: git branch `arena/2859f4a6-megaskillclaude` (pushed historically) and
  committed artifacts. Anything not committed is lost with the sandbox.

## Acceptance criteria check

- Runtime versions recorded ✅ (§2.2, executed) · deps classified available/missing/blocked ✅ (§2.5)
- Secret values never exposed ✅ (names-only method, §2.6/2.7) · no paid resource enabled ✅ ·
  no GitHub Actions introduced or used ✅
