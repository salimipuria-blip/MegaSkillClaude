#!/usr/bin/env node
// IMS Mission Driver (TASK 05/09 evidence) — AREX 3.0
// Real, offline, no-network run: goal -> task detection -> triad candidates -> sandboxed
// measurement -> winner selection -> apply+verify -> journal. Prints a JSON evidence block.
// Does not modify any existing project file (writes only inside the in-memory VirtualFS).
import { createAgent, preflight } from '../infinity-mega-skill/src/core/agent.js';
import { VirtualFS } from '../infinity-mega-skill/src/core/vfs.js';
import { defaultGenome } from '../infinity-mega-skill/src/core/genome.js';
import { createMemory } from '../infinity-mega-skill/src/core/memory.js';
import { taskForPrompt } from '../infinity-mega-skill/src/core/reflex.js';
import { TASKS } from '../infinity-mega-skill/src/core/evals.js';

const evidence = { runs: [], checks: [] };
const check = (name, ok, detail) => { evidence.checks.push({ name, ok: Boolean(ok), detail }); return ok; };

async function mission(goal) {
  const vfs = new VirtualFS();
  const memory = createMemory();
  const events = [];
  const genome = defaultGenome({ seed: 7 });
  const agent = createAgent({ vfs, genome, memory, onEvent: (e) => events.push(e) });

  // Mission compiler step: goal -> task (reflex family detection)
  const task = taskForPrompt(goal, TASKS);

  // Resource preflight (context budget pressure)
  const pf = preflight({ goal, vfs, budget: genome.genes.contextBudget });

  const result = await agent.run({ goal, task });
  const record = {
    goal,
    detected_task: task ? { id: task.id, title: task.title, entry: task.entry, file: task.file } : null,
    preflight: pf,
    mode: result.mode,
    ok: result.ok,
    reason: result.reason || null,
    scaffold: result.scaffold ? result.scaffold.path : null,
    event_types: events.map((e) => e.type),
    phases: events.filter((e) => e.type === 'phase').map((e) => e.phase),
    candidates_generated: events.filter((e) => e.type === 'generate').length,
    candidates_scored: events.filter((e) => e.type === 'candidate').map((e) => ({
      id: e.candidate?.id || e.candidate?.strategy,
      strategy: e.candidate?.strategy,
      score: e.score?.total ?? e.score,
      hypotheses: (e.hypotheses || []).map((h) => ({ name: h.name, verdict: h.verdict || h.confirmed || h.ok })),
      public_pass: e.publicRun?.ok, hidden_pass: e.hiddenRun?.ok,
    })),
    selection: result.selection ? {
      winner: result.selection.winner?.id,
      strategy: result.selection.winner?.strategy,
      score: result.selection.winner?.total,
      reason: result.selection.reason,
      explanation: result.selection.explanation || null,
    } : null,
    applied: result.applied ? {
      ok: result.applied.ok,
      path: result.applied.write?.path,
      revision: result.applied.write?.rev,
      verification_ok: result.applied.verification?.ok,
      verification_results: (result.applied.verification?.results || []).map((r) => ({ name: r.name, pass: r.pass })),
    } : null,
    reflect: result.reflect || null,
    journal: memory.journal?.length ?? null,
    agent_journal_entries: agent.state.journal.length,
    vfs_files: vfs.list().map((f) => ({ path: f.path, bytes: f.bytes })),
    vfs_revisions: vfs.list().map((f) => ({ path: f.path, rev: vfs.revisions?.get?.(f.path)?.length ?? null })),
    vfs_content_head: vfs.list()[0] ? String(vfs.read(vfs.list()[0].path)).slice(0, 200) : null,
  };
  evidence.runs.push(record);
  return { result, events, vfs, record };
}

// ── Mission 1: a real, safe, verifiable goal ───────────────────────────────────
const GOAL_1 = 'یک تابع جمع بنویس که تست داشته باشد';
const run1 = await mission(GOAL_1);
check('M1: task family detected', run1.record.detected_task?.id === 'sum', run1.record.detected_task);
check('M1: run succeeded', run1.result.ok === true, run1.result.selection?.reason);
check('M1: exactly 3 candidates generated', run1.record.candidates_generated === 3, run1.record.candidates_generated);
check('M1: 3 candidates scored', run1.record.candidates_scored.length === 3, run1.record.candidates_scored.length);
check('M1: selection has winner + score', Boolean(run1.record.selection?.winner && run1.record.selection?.score != null), run1.record.selection);
check('M1: winner applied with revision', run1.record.applied?.ok === true && run1.record.applied?.revision >= 1, run1.record.applied);
check('M1: post-apply verification green', run1.record.applied?.verification_ok === true, run1.record.applied?.verification_results);
check('M1: run journaled (traceability)', run1.record.journal >= 1 && run1.record.agent_journal_entries >= 1, { memory: run1.record.journal, agent: run1.record.agent_journal_entries });
check('M1: full event stream start→done', ['start', 'phase', 'generate', 'candidate', 'selection', 'verify', 'reflect', 'done'].every((t) => run1.record.event_types.includes(t)), run1.record.event_types);
check('M1: file written to workspace', run1.record.vfs_files.length >= 1, run1.record.vfs_files);

// ── Mission 2: unknown goal must fail HONESTLY (no fake green) ─────────────────
const GOAL_2 = 'یک نقاشی بکش';
const run2 = await mission(GOAL_2);
check('M2: unknown goal NOT reported as success', run2.result.ok === false, run2.result.reason);
check('M2: honest scaffold or reason present', Boolean(run2.result.scaffold || run2.result.reason), run2.result.scaffold?.path || run2.result.reason);

evidence.summary = {
  checks_total: evidence.checks.length,
  checks_passed: evidence.checks.filter((c) => c.ok).length,
  checks_failed: evidence.checks.filter((c) => !c.ok).length,
  verdict: evidence.checks.every((c) => c.ok) ? 'PASS' : 'FAIL',
};
console.log(JSON.stringify(evidence, null, 2));
process.exit(evidence.summary.verdict === 'PASS' ? 0 : 1);
