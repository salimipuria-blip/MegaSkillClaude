# TASK 06 — Worker Security Audit (V2.0)

Generated: 2026-12-16 (UTC) · Evidence: E1 source + E2 tests run fresh this session (gateway 7/7,
verifier 7/7). No secret was read, printed, or transmitted.

## 1. Owner Gateway authorization (the real security control)

| Control | Implementation (E1) | Proven by (E2) |
|---|---|---|
| Fail-closed owner config | missing/malformed admin config → 503 before any API call | test 1 |
| No token misuse paths | missing auth, anon JWT, fabricated session → cannot reach GitHub token | test 2 |
| Forged-claims immunity | authenticated non-owner rejected **even if user metadata claims admin**; auth never from JWT claims/user_metadata/email/caller-id (`handler.mjs:42`) | test 3 |
| Outage behavior | auth service down → fail closed, **zero GitHub requests** | test 4 |
| Server-side allowlist | only server-verified allowlisted user may perform writes | test 5 |
| Method/payload hygiene | writes POST-only (405); malformed/oversized payloads rejected (≤8192 B header guard) | test 6 |
| Encoding safety | UTF-8 file updates use requested branch, safe path encoding (no traversal via `path.split('/')` re-encode) | test 7 |

**Residual:** all 7 are local fixture tests (mocked Supabase/GitHub) — live matrix = BLK-7 (E2-class
gap, disclosed, never upgraded).

## 2. Execution isolation (worker side)

- Local agent sandbox: `fetch/XMLHttpRequest/WebSocket/importScripts` killed; host CSP has no
  `unsafe-eval` for host code; worker killed on 1.5 s timeout; model code evaluated only inside the
  stripped context (`sandbox.js`). No shell tool exists at all (TASK 05 §5.14).
- Filesystem: run confined to in-memory VirtualFS — cannot reach repo, `~/.ssh` (absent), or env values.
- Hermes worker (separate product): owner-only `ALLOWED_USER_ID`, secrets as CF Workers Secrets,
  conversation store in Durable Objects (E1 `worker.mjs` header) — live unverified (BLK-8).

## 3. Network & credential permissions

- Sandbox egress allowlist (E2, TASK 02): github/npm/pypi reachable; vercel/workers/release-assets
  blocked. Worker code has **no** provider keys in this environment → zero outbound model calls
  possible (fail-fast offline path in providers.js).
- `check-supabase.mjs` contract: anon/publishable key only (never service_role), read-only probes
  (GET/empty-POST), never prints the key (reports length only), non-zero exit when SQL promises are
  missing — a deploy-gate, not a claim.
- Secrets hygiene: `.env.example` names-only; `.secrets.baseline` + gitleaks CI green; `redact.js`
  strips key shapes from printed text; Vercel env payloads observed earlier were ciphertext and were
  not persisted.

## 4. Duplicate delivery / idempotency (6.9)

- Gateway: no task delivery exists → N/A; repo writes are inherently idempotent-by-content (PUT with
  message; duplicate commit rejected by GitHub sha rules).
- Local: reruns are safe because VFS/journal are per-run; checkpoint overwrite is whole-file atomic
  (single JSON write by driver).
- Cloud idempotency keys/claim ledger: **missing** (CF-2) — cannot be claimed.

## 5. What would make this section PASS fully

1. Owner supplies Deno + `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`GITHUB_ADMIN_TOKEN` → run live
   401/403/503 matrix with `check-supabase.mjs` readiness first (BLK-7).
2. CF-1 repo access → build/verify ims-cloud worker claim + receipt rows (BLK-3).

**Security verdict:** controls that exist are proven fail-closed locally (7/7 + contract tests);
everything absent is marked BLOCKED — no security claim rests on unexecuted code.
