import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  INDEPENDENT_AUDITOR_ID,
  runPeriodicThreeHourAudit,
  runThreeStageIndependentAudit,
} from '../src/auditor.mjs';
import {
  buildDecisionForecast,
  compareOutcomeWithForecast,
  computeParallelBatches,
} from '../src/decision.mjs';
import {
  proposeAndApplyOperationalUpgrade,
  rollbackOperationalRevision,
} from '../src/improvement.mjs';
import {
  MASTER_IDENTITY,
  discoverEnvironment,
  evaluateTaskAuthority,
  loadConfig,
} from '../src/policy.mjs';
import { SpecialistPool } from '../src/specialists.mjs';
import {
  FileLockManager,
  createInitialDirectorState,
  promoteToProvenFact,
  recordClaimedFact,
  resolveStatePaths,
} from '../src/state.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

test('identity & environment discovery report honest runtime availability without simulation', async () => {
  assert.equal(MASTER_IDENTITY.name, 'Master Agent');
  assert.equal(MASTER_IDENTITY.role, 'Autonomous Project Director');
  assert.equal(MASTER_IDENTITY.owner, 'Human');
  assert.equal(MASTER_IDENTITY.executionEngine, 'Codex');

  const env = await discoverEnvironment(REPO_ROOT);
  assert.equal(env.simulationUsed, false);
  assert.equal(env.runtimes.node.available, true);
  assert.equal(env.runtimes.git.available, true);
  assert.equal(typeof env.codexCliAvailable, 'boolean');
  if (!env.codexCliAvailable) {
    assert.equal(env.activeEngine, 'local-verified-worker');
  }
});

test('authority policy blocks secret files, remote push, unapproved deploy, and paid tasks in isolation', () => {
  const secretTask = evaluateTaskAuthority(
    { id: 't-env', targetFiles: ['.env.production'] },
    REPO_ROOT,
  );
  assert.equal(secretTask.allowed, false);
  assert.equal(secretTask.status, 'BLOCKED_UNAUTHORIZED');
  assert.ok(secretTask.reasons.some((r) => r.includes('secret_file_protected')));

  const pushTask = evaluateTaskAuthority(
    { id: 't-push', command: ['git', 'push', 'origin', 'main'] },
    REPO_ROOT,
  );
  assert.equal(pushTask.allowed, false);
  assert.ok(pushTask.reasons.some((r) => r.includes('unapproved_git_push_blocked')));

  const paidTask = evaluateTaskAuthority(
    { id: 't-paid', estimatedCostUsd: 5.0, command: ['node', '--version'] },
    REPO_ROOT,
  );
  assert.equal(paidTask.allowed, false);
  assert.ok(paidTask.reasons.some((r) => r.includes('unapproved_financial_cost')));

  const traversalTask = evaluateTaskAuthority(
    { id: 't-escape', outputPath: '../outside.txt' },
    REPO_ROOT,
  );
  assert.equal(traversalTask.allowed, false);
  assert.ok(traversalTask.reasons.some((r) => r.includes('path_outside_workspace')));

  const allowedTask = evaluateTaskAuthority(
    { id: 't-ok', outputPath: 'master-agent/reports/safe.json', command: ['node', '--version'] },
    REPO_ROOT,
  );
  assert.equal(allowedTask.allowed, true);
  assert.equal(allowedTask.status, 'AUTHORIZED');
});

test('decision engine produces 3 calibrated scenarios, rollback path, and conflict-free batches', () => {
  const tasks = [
    { id: 'a', targetFiles: ['out/a.json'] },
    { id: 'b', targetFiles: ['out/b.json'] },
    { id: 'c', targetFiles: ['out/a.json'] }, // conflicts with a -> must move to next batch
    { id: 'd', dependsOn: ['a', 'b'], targetFiles: ['out/d.json'] },
  ];

  const batches = computeParallelBatches(tasks);
  assert.equal(batches.length, 2);
  assert.deepEqual(batches[0].map((t) => t.id), ['a', 'b']);
  assert.deepEqual(batches[1].map((t) => t.id), ['c', 'd']);

  const forecast = buildDecisionForecast({ goal: 'Test DAG', tasks });
  assert.equal(forecast.scenarios.length, 3);
  const probSum = forecast.scenarios.reduce((acc, s) => acc + s.probability, 0);
  assert.ok(Math.abs(probSum - 1) < 0.001);
  assert.equal(forecast.rollbackPlan.reversible, true);

  const comp = compareOutcomeWithForecast(forecast, {
    completedCount: 4,
    blockedCount: 0,
    failedCount: 0,
    repairCount: 1,
    rolledBackCount: 0,
    auditPassed: true,
  });
  assert.equal(comp.matchedScenario, 'realistic');
});

test('file lock manager enforces exclusive locks and state separates claimed vs proven facts', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ma-unit-'));
  try {
    const locks = new FileLockManager(path.join(tmpDir, 'locks'));
    const first = await locks.acquireLocks('task-1', tmpDir, ['shared.json']);
    assert.equal(first.ok, true);

    const conflicting = await locks.acquireLocks('task-2', tmpDir, ['shared.json']);
    assert.equal(conflicting.ok, false);
    assert.ok(conflicting.reason.includes('LOCK_CONFLICT'));

    await locks.releaseLocks('task-1', first.acquired);
    const afterRelease = await locks.acquireLocks('task-2', tmpDir, ['shared.json']);
    assert.equal(afterRelease.ok, true);
    await locks.releaseLocks('task-2', afterRelease.acquired);

    const state = createInitialDirectorState(tmpDir);
    recordClaimedFact(state, { taskId: 'task-1', specialist: 'Backend', statement: 'Wrote module' });
    assert.equal(state.claimedFacts.length, 1);
    assert.equal(state.provenFacts.length, 0);

    promoteToProvenFact(state, {
      taskId: 'task-1',
      verifiedBy: INDEPENDENT_AUDITOR_ID,
      statement: 'Wrote module',
      evidence: 'audit-123',
    });
    assert.equal(state.claimedFacts.length, 0);
    assert.equal(state.provenFacts.length, 1);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('specialist pool enforces bounded recursion, rejects weak results, and auditor blocks self-certification', async () => {
  const pool = new SpecialistPool({ maxRecursionDepth: 2, minimumQualityScore: 75 });
  const a1 = pool.spawnSpecialist('Backend', 't1', 0);
  assert.equal(a1.status, 'ACTIVE');

  assert.throws(
    () => pool.spawnSpecialist('Debugging', 't1', 3),
    /RECURSION_LIMIT_EXCEEDED/,
  );

  const weakQuality = pool.evaluateOutputQuality({ ok: true, summary: 'ok', evidence: [] });
  assert.equal(weakQuality.accepted, false);

  pool.terminateAllIdle();
  assert.equal(pool.activeAgents.size, 0);
  assert.equal(pool.terminatedAgents.length, 1);

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ma-audit-'));
  try {
    const selfAudit = await runThreeStageIndependentAudit({
      task: { id: 't-self' },
      executionResult: { ok: true, artifacts: [], evidence: ['x'] },
      executorId: INDEPENDENT_AUDITOR_ID,
      auditorId: INDEPENDENT_AUDITOR_ID,
      repoRoot: tmpDir,
    });
    assert.equal(selfAudit.passed, false);
    assert.equal(selfAudit.selfCertificationBlocked, true);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('continuous improvement records reversible revisions, blocks security weakening, and runs 3h audit', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ma-improve-'));
  try {
    const paths = resolveStatePaths(tmpDir, path.join(tmpDir, 'state'), path.join(tmpDir, 'reports'));
    const { config } = await loadConfig(REPO_ROOT);

    const blocked = await proposeAndApplyOperationalUpgrade({
      paths,
      currentConfig: config,
      proposedChanges: {
        authority: { blockSecretAccessAlways: false },
      },
      reason: 'attempt_weaken_security',
    });
    assert.equal(blocked.applied, false);
    assert.equal(blocked.blockedByPolicy, true);

    const applied = await proposeAndApplyOperationalUpgrade({
      paths,
      currentConfig: config,
      proposedChanges: {
        orchestration: { maxParallelSpecialists: 6 },
      },
      reason: 'increase_parallel_workers',
    });
    assert.equal(applied.applied, true);
    assert.equal(applied.updatedOrchestration.maxParallelSpecialists, 6);

    const rb = await rollbackOperationalRevision({ paths, targetRevisionId: 'latest' });
    assert.equal(rb.rolledBack, true);
    assert.equal(rb.rolledBackFrom, applied.revisionId);

    const audit3h = await runPeriodicThreeHourAudit({
      repoRoot: REPO_ROOT,
      reportsDir: paths.reportsDir,
    });
    assert.equal(audit3h.report.improvementProposals.length, 3);
    assert.equal(audit3h.report.allGatesGreen, true);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
