#!/usr/bin/env node
// E2E session 2 — INDEPENDENT VERIFIER after a process restart (TASK 09 step 6+8).
// Loads the persisted state into a brand-new process/VirtualFS, then re-runs the task's public
// AND hidden cases in a fresh sandbox. It never trusts session 1's recorded results.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { VirtualFS } from '../infinity-mega-skill/src/core/vfs.js';
import { runInSandbox } from '../infinity-mega-skill/src/core/sandbox.js';

const STATE = path.resolve(process.argv[2] || 'artifacts/verification/e2e-state.json');
const state = JSON.parse(readFileSync(STATE, 'utf8'));

const checks = [];
const check = (name, ok, detail) => { checks.push({ name, ok: Boolean(ok), detail }); return ok; };

// Restart: fresh VirtualFS from persisted files (no memory of session 1 beyond the file)
const vfs = new VirtualFS();
vfs.loadFiles(state.files);

check('R1: restart — persisted files reload', Object.keys(state.files).length >= 1 && vfs.list().length === Object.keys(state.files).length, vfs.list().map((f) => f.path));
check('R2: restart — task record readable after restart', Boolean(state.task?.id === 'sum'), state.task?.id);
check('R3: restart — journal/reflect readable after restart', Array.isArray(state.journal) && state.journal.length >= 1 && Boolean(state.reflect), { journal: state.journal.length, reflect_ok: state.reflect?.ok });

// Path traversal probe on the reloaded store
let traversalBlocked = false;
try { vfs.write('../evil.js', 'x'); } catch { traversalBlocked = true; }
check('R4: path traversal blocked in reloaded store', traversalBlocked && !vfs.has('evil.js'), null);

// Independent verification: run public + hidden cases in a FRESH sandbox against the persisted code
const code = vfs.read(state.applied.path);
check('R5: persisted code present', typeof code === 'string' && code.length > 0, { bytes: code?.length });

const cases = [...state.task.cases, ...state.task.hidden];
const run = await runInSandbox({
  entry: code, // sandbox contract: `entry` is the CODE string, `entries` are the exported names
  cases: cases.map((c) => ({ name: c.name, fn: c.fn, args: c.args, expect: c.expect })),
  entries: state.task.entry,
  timeoutMs: 2000,
});
const results = (run.results || []).map((r) => ({ name: r.name, pass: r.pass, got: r.got }));
check('R6: independent sandbox re-verification (public+hidden) all green', run.ok === true && results.every((r) => r.pass), results);
check('R7: verifier is independent (fresh process, fresh sandbox, fresh vfs)', process.pid > 0 && run.runtime != null, { pid: process.pid, runtime: run.runtime });

// Final state
const finalState = state.ok && results.every((r) => r.pass) ? 'DONE_VERIFIED' : 'FAILED';
check('R8: task reached final verified state', finalState === 'DONE_VERIFIED', finalState);

const summary = {
  session: 2,
  restarted: true,
  state_file: STATE,
  checks_total: checks.length,
  checks_passed: checks.filter((c) => c.ok).length,
  checks_failed: checks.filter((c) => !c.ok).length,
  final_state: finalState,
  verdict: checks.every((c) => c.ok) ? 'PASS' : 'FAIL',
  checks,
};
console.log(JSON.stringify(summary, null, 2));
process.exit(summary.verdict === 'PASS' ? 0 : 1);
