#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MasterAgentDirector } from '../src/orchestrator.mjs';
import { readLedgerTail } from '../src/state.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_REPO_ROOT = path.resolve(__dirname, '..', '..');

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(token);
    }
  }
  return { subcommand: positional[0] || 'status', positional: positional.slice(1), flags };
}

function printUsage() {
  const usage = `
Master Agent — Autonomous Project Director CLI

Usage:
  node master-agent/bin/master-agent.mjs <subcommand> [options]

Subcommands:
  init                       Initialize persistent state & verify environment
  doctor                     Probe runtimes, Codex/local engine readiness & control state
  status                     Show current state, checkpoint, proven/claimed counts & ledger tail
  plan --goal "<goal>"       Build 3-scenario decision forecast & conflict-free specialist DAG
  run --goal "<goal>"        Execute full 10-stage autonomous loop [--tasks-file <json>]
  delegate --tasks-file <p>  Execute custom multi-specialist task manifest JSON
  pause [--reason "<text>"]  Persist PAUSED control flag & checkpoint active state
  resume [--tasks-file <p>]  Resume from latest checkpoint without history replay
  stop [--reason "<text>"]   Emergency STOP control flag & checkpoint
  audit                      Run Independent Auditor 3-hour & repository gate check
  audit-3h                   Execute 3-hour strategic audit & emit 3 improvement proposals
  improve [--max-parallel N] Propose & record reversible operational tuning revision
  rollback [--revision id]   Roll back operational policy revision (default: latest)
  history [--limit N]        Read persistent append-only ledger events
`.trim();
  process.stdout.write(`${usage}\n`);
}

async function loadTasksFile(repoRoot, tasksFilePath) {
  const abs = path.resolve(repoRoot, tasksFilePath);
  const raw = await fs.readFile(abs, 'utf8');
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : parsed.tasks;
}

async function main() {
  const { subcommand, flags } = parseArgs(process.argv.slice(2));
  if (subcommand === 'help' || flags.help) {
    printUsage();
    return;
  }

  const repoRoot = flags.root ? path.resolve(String(flags.root)) : DEFAULT_REPO_ROOT;
  const director = new MasterAgentDirector({
    repoRoot,
    stateDir: flags['state-dir'] ? String(flags['state-dir']) : null,
    reportsDir: flags['reports-dir'] ? String(flags['reports-dir']) : null,
  });

  switch (subcommand) {
    case 'init': {
      const res = await director.initialize();
      process.stdout.write(
        `${JSON.stringify(
          {
            ok: true,
            identity: res.config.identity,
            activeEngine: res.environment.activeEngine,
            codexCliAvailable: res.environment.codexCliAvailable,
            stateFile: path.relative(repoRoot, res.paths.stateFile),
          },
          null,
          2,
        )}\n`,
      );
      return;
    }

    case 'doctor': {
      const doc = await director.doctor();
      process.stdout.write(`${JSON.stringify(doc, null, 2)}\n`);
      process.exitCode = doc.ok ? 0 : 1;
      return;
    }

    case 'status': {
      const st = await director.status();
      process.stdout.write(`${JSON.stringify(st, null, 2)}\n`);
      return;
    }

    case 'plan': {
      const goal = String(flags.goal || 'Autonomous monorepo health & security verification');
      const customTasks = flags['tasks-file'] ? await loadTasksFile(repoRoot, String(flags['tasks-file'])) : null;
      const plan = await director.createPlan(goal, customTasks);
      process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
      return;
    }

    case 'run':
    case 'delegate': {
      const customTasks = flags['tasks-file'] ? await loadTasksFile(repoRoot, String(flags['tasks-file'])) : null;
      const goal = String(flags.goal || 'Autonomous monorepo verification and delivery');
      const out = await director.runGoal({
        goal,
        tasks: customTasks,
        interruptAfterStage: flags['interrupt-after'] ? String(flags['interrupt-after']) : null,
      });
      process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
      process.exitCode = out.ok ? 0 : 1;
      return;
    }

    case 'pause': {
      const res = await director.pause(String(flags.reason || 'Paused via CLI'));
      process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      return;
    }

    case 'stop': {
      const res = await director.stop(String(flags.reason || 'Emergency stop via CLI'));
      process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      return;
    }

    case 'resume': {
      const customTasks = flags['tasks-file'] ? await loadTasksFile(repoRoot, String(flags['tasks-file'])) : null;
      const stateSnapshot = await director.status();
      if (!stateSnapshot.lastCheckpointId) {
        const ctrl = await director.clearControlForResume();
        process.stdout.write(`${JSON.stringify({ ok: true, control: ctrl, note: 'Control set to RUNNING; no pending checkpoint.' }, null, 2)}\n`);
        return;
      }
      if (stateSnapshot.status === 'DELIVERED') {
        const ctrl = await director.clearControlForResume();
        process.stdout.write(`${JSON.stringify({ ok: true, control: ctrl, note: 'Previous run already DELIVERED; control cleared to RUNNING.' }, null, 2)}\n`);
        return;
      }
      const out = await director.runGoal({
        goal: stateSnapshot.currentGoal || 'Resumed autonomous goal',
        resumeFromCheckpoint: true,
        taskDefinitions: customTasks,
      });
      process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
      process.exitCode = out.ok ? 0 : 1;
      return;
    }

    case 'audit':
    case 'audit-3h': {
      const out = await director.runThreeHourAudit();
      process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
      process.exitCode = out.report.allGatesGreen ? 0 : 1;
      return;
    }

    case 'improve': {
      const proposed = { orchestration: {} };
      if (flags['max-parallel']) {
        proposed.orchestration.maxParallelSpecialists = Number(flags['max-parallel']);
      } else {
        proposed.orchestration.maxParallelSpecialists = 4;
      }
      if (flags['min-quality']) {
        proposed.orchestration.minimumOutputQualityScore = Number(flags['min-quality']);
      }
      const res = await director.improveOperationalPolicy(
        proposed,
        String(flags.reason || 'CLI operational tuning'),
      );
      process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      process.exitCode = res.applied ? 0 : 1;
      return;
    }

    case 'rollback': {
      const rev = String(flags.revision || 'latest');
      const res = await director.rollbackPolicy(rev);
      process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      process.exitCode = res.rolledBack ? 0 : 1;
      return;
    }

    case 'history': {
      const limit = Number(flags.limit || 25);
      const events = await readLedgerTail(director.paths, limit);
      process.stdout.write(`${JSON.stringify({ count: events.length, events }, null, 2)}\n`);
      return;
    }

    default: {
      process.stderr.write(`Unknown subcommand: ${subcommand}\n`);
      printUsage();
      process.exitCode = 2;
    }
  }
}

main().catch((err) => {
  process.stderr.write(`${JSON.stringify({ ok: false, error: String(err?.message || err) })}\n`);
  process.exitCode = 1;
});
