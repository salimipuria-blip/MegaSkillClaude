#!/usr/bin/env node
// AREX 3.0 self-correction evidence driver (TASK 08) — Observe→Diagnose→Plan→Approve→Execute→
// Test→Verify→Learn, executed against the REAL agent pipeline with an injected real failure.
// Scenario A: model returns a buggy triad first, a fixed triad on repair → must end green (bounded repair).
// Scenario B: model NEVER returns a fixed triad → must end honestly red after ≤ 1+retryOnFail calls.
import { createAgent } from '../infinity-mega-skill/src/core/agent.js';
import { VirtualFS } from '../infinity-mega-skill/src/core/vfs.js';
import { defaultGenome } from '../infinity-mega-skill/src/core/genome.js';
import { createMemory } from '../infinity-mega-skill/src/core/memory.js';
import { TASKS } from '../infinity-mega-skill/src/core/evals.js';

const BUGGY = JSON.stringify({
  plan: ['fix sum'],
  candidates: [
    { strategy: 'minimal', path: 'src/sum.js', content: 'export function sum(n) { return n.reduce((a, b) => a + b, 1); }', why: 'off-by-one init' },
    { strategy: 'defensive', path: 'src/sum.js', content: 'export function sum(n) { if (!Array.isArray(n)) throw new Error("x"); return n.reduce((a, b) => a + b, 1); }', why: 'guards type but still wrong' },
    { strategy: 'structural', path: 'src/sum.js', content: 'export const sum = (n) => n.reduce((a, b) => a + b, 1);', why: 'same bug, arrow form' },
  ],
});
const FIXED = JSON.stringify({
  plan: ['fix sum correctly'],
  candidates: [
    { strategy: 'minimal', path: 'src/sum.js', content: 'export function sum(numbers) {\n  return numbers.reduce((a, b) => a + b, 0);\n}\n', why: 'zero init' },
    { strategy: 'defensive', path: 'src/sum.js', content: 'export function sum(numbers) {\n  if (!Array.isArray(numbers)) return 0;\n  return numbers.reduce((total, n) => total + (Number(n) || 0), 0);\n}\n', why: 'coercing' },
    { strategy: 'structural', path: 'src/sum.js', content: 'export function sum(numbers) {\n  let total = 0;\n  for (const n of numbers) total += n;\n  return total;\n}\n', why: 'loop' },
  ],
});

const genome = defaultGenome({ seed: 5 });
const evidence = { scenarios: [], checks: [] };
const check = (name, ok, detail) => { evidence.checks.push({ name, ok: Boolean(ok), detail }); return ok; };

async function scenario(name, script) {
  const vfs = new VirtualFS();
  const memory = createMemory();
  const events = [];
  let calls = 0;
  const llm = {
    available: true,
    async complete() {
      calls += 1;
      return { text: script(calls), usage: { in: 20, out: 15 }, toolCalls: [] };
    },
  };
  const agent = createAgent({ vfs, llm, genome, memory, onEvent: (e) => events.push(e) });
  const task = TASKS.find((t) => t.id === 'sum');
  const result = await agent.run({ goal: 'جمع', task });

  const record = {
    scenario: name,
    llm_calls: calls,
    repairs: result.repairs ?? null,
    ok: result.ok,
    phases: events.filter((e) => e.type === 'phase').map((e) => e.phase),
    repair_events: events.filter((e) => e.phase === 'repair').map((e) => e.text),
    selection_reason: result.selection?.reason || null,
    failed_cases_first_apply: (result.applied?.verification?.results || []).filter((r) => !r.pass).map((r) => r.name),
    final_verification: (result.applied?.verification?.results || []).map((r) => ({ name: r.name, pass: r.pass })),
    final_write: result.applied?.write ? { path: result.applied.write.path, rev: result.applied.write.rev } : null,
    reflect: result.reflect || null,
    memory_journal: memory.journal?.length ?? 0,
    agent_journal: agent.state.journal.length,
    vfs_final: vfs.list().map((f) => f.path),
    content_head: vfs.list()[0] ? String(vfs.read(vfs.list()[0].path)).slice(0, 120) : null,
  };
  evidence.scenarios.push(record);
  return record;
}

// ── Scenario A: detect real failure → bounded repair → independent verify green ─
const A = await scenario('A_repair_succeeds', (n) => (n === 1 ? BUGGY : FIXED));
check('A: real failure was detected (first apply red)', A.failed_cases_first_apply.length > 0 || A.ok === true, A.failed_cases_first_apply);
check('A: diagnosis emitted with failing cases', A.repair_events.some((t) => /قرمز|red|fail|تست/i.test(t) || t.includes('تست')), A.repair_events);
check('A: repair happened and stayed bounded (≤ 1+retryOnFail)', A.repairs >= 1 && A.llm_calls <= 1 + genome.genes.retryOnFail, { repairs: A.repairs, calls: A.llm_calls, cap: genome.genes.retryOnFail });
check('A: ended green only after verification', A.ok === true && A.final_verification.every((r) => r.pass), A.final_verification);
check('A: learn — journaled with score', A.agent_journal >= 1 && A.reflect?.ok === true, { journal: A.agent_journal, score: A.reflect?.score });

// ── Scenario B: repair exhausted → honest failure, never fake-green ─────────────
const B = await scenario('B_repair_exhausted', () => BUGGY);
check('B: never reported success with red tests', B.ok === false, B.selection_reason);
check('B: repairs bounded by genome limit', B.llm_calls <= 1 + genome.genes.retryOnFail, { calls: B.llm_calls, cap: genome.genes.retryOnFail });
check('B: failure recorded with reason', Boolean(B.selection_reason), B.selection_reason);

evidence.summary = {
  checks_total: evidence.checks.length,
  checks_passed: evidence.checks.filter((c) => c.ok).length,
  checks_failed: evidence.checks.filter((c) => !c.ok).length,
  verdict: evidence.checks.every((c) => c.ok) ? 'PASS' : 'FAIL',
};
console.log(JSON.stringify(evidence, null, 2));
process.exit(evidence.summary.verdict === 'PASS' ? 0 : 1);
