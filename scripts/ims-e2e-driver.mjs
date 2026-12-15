#!/usr/bin/env node
// E2E session 1 (TASK 09): Owner goal → orchestrator → candidate workers → applied output →
// storage. Persists the state to disk so a FRESH process can prove restart-recovery.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createAgent } from '../infinity-mega-skill/src/core/agent.js';
import { VirtualFS } from '../infinity-mega-skill/src/core/vfs.js';
import { defaultGenome } from '../infinity-mega-skill/src/core/genome.js';
import { createMemory } from '../infinity-mega-skill/src/core/memory.js';
import { taskForPrompt } from '../infinity-mega-skill/src/core/reflex.js';
import { TASKS } from '../infinity-mega-skill/src/core/evals.js';

const OUT = path.resolve('artifacts/verification/e2e-state.json');
const GOAL = 'یک تابع جمع بنویس که تست داشته باشد';

const vfs = new VirtualFS();
const memory = createMemory();
const events = [];
const genome = defaultGenome({ seed: 11 });
const agent = createAgent({ vfs, genome, memory, onEvent: (e) => events.push(e) });

const task = taskForPrompt(GOAL, TASKS);            // 2. orchestrator analyzes the mission
const result = await agent.run({ goal: GOAL, task }); // 3-4. workers compete, winner applied

const state = {
  generated_at: new Date().toISOString(),
  session: 1,
  owner_goal: GOAL,
  task: task ? { id: task.id, entry: task.entry, cases: task.cases, hidden: task.hidden } : null,
  ok: result.ok,
  mode: result.mode,
  selection: result.selection ? {
    winner: result.selection.winner?.id,
    strategy: result.selection.winner?.strategy,
    score: result.selection.winner?.total,
    reason: result.selection.reason,
  } : null,
  applied: result.applied ? {
    ok: result.applied.ok,
    path: result.applied.write?.path,
    rev: result.applied.write?.rev,
    verification_ok: result.applied.verification?.ok,
  } : null,
  reflect: result.reflect,
  event_types: events.map((e) => e.type),
  journal: memory.journal,
  agent_journal: agent.state.journal,
  files: vfs.exportFiles(),                          // 5. result persisted
  file_count: vfs.list().length,
};

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(state, null, 2));

const verdict = {
  session: 1,
  owner_task_registered: Boolean(task),
  task_id: task?.id || null,
  orchestrator_analyzed: Boolean(result.selection),
  worker_assigned: result.selection?.winner || null,
  output_produced: result.applied?.ok === true,
  result_in_storage: state.file_count >= 1 && JSON.stringify(state.files).length > 0,
  final_state: result.ok ? 'DONE_VERIFIED' : 'FAILED',
  state_file: OUT,
};
console.log(JSON.stringify({ verdict, selection: state.selection, applied: state.applied }, null, 2));
process.exit(result.ok && state.file_count >= 1 ? 0 : 1);
