import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { EXECUTION_STAGES, runSafeCommand } from '../src/policy.mjs';
import { MasterAgentDirector } from '../src/orchestrator.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

async function setupIsolatedWorkspace() {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ma-e2e-'));
  await fs.mkdir(path.join(tmpRoot, 'master-agent', 'config'), { recursive: true });
  await fs.copyFile(
    path.join(REPO_ROOT, 'master-agent', 'config', 'master-agent.config.json'),
    path.join(tmpRoot, 'master-agent', 'config', 'master-agent.config.json'),
  );
  return tmpRoot;
}

test('Section 12 E2E acceptance: parallel specialists, defect auto-repair, 3-stage independent audit, unauthorized isolation, checkpoint interruption & resume', async () => {
  const tmpRoot = await setupIsolatedWorkspace();
  try {
    const calcFileRel = 'workspace/calc.mjs';
    const researchOutRel = 'workspace/research-summary.json';
    const frontendOutRel = 'workspace/ui-tokens.json';
    const integratedOutRel = 'workspace/integrated-bundle.json';

    const buildTaskSpecs = () => [
      // Independent Task 1: Research Specialist
      {
        id: 'task-1-research',
        title: 'Generate module capability manifest',
        specialist: 'Research',
        kind: 'write_json_artifact',
        outputPath: researchOutRel,
        targetFiles: [researchOutRel],
        payload: { domain: 'design-tokens', verified: true, count: 16 },
        summary: 'Research specialist produced verified capability manifest.',
        acceptanceCriteria: [
          { type: 'file_contains', file: researchOutRel, substring: '"design-tokens"' },
        ],
      },
      // Independent Task 2: Frontend Specialist (runs in parallel with Task 1)
      {
        id: 'task-2-frontend',
        title: 'Generate design token palette specification',
        specialist: 'Frontend',
        kind: 'write_json_artifact',
        outputPath: frontendOutRel,
        targetFiles: [frontendOutRel],
        payload: { primary: '#1E293B', accent: '#0EA5E9', rtlReady: true },
        summary: 'Frontend specialist produced RTL-ready design token specification.',
        acceptanceCriteria: [
          { type: 'file_contains', file: frontendOutRel, substring: '"rtlReady": true' },
        ],
      },
      // Task 3: Experimental Buggy Module -> Caught by Stage 2 Boundary Test -> Repaired by Debugging Specialist
      {
        id: 'task-3-buggy-backend',
        title: 'Implement arithmetic checksum helper and pass boundary test',
        specialist: 'Backend',
        kind: 'write_text_file',
        outputPath: calcFileRel,
        targetFiles: [calcFileRel],
        // Intentional experimental defect: subtraction instead of addition
        content: 'export function sumPair(a, b) {\n  return a - b;\n}\n',
        summary: 'Backend specialist wrote initial calc.mjs module.',
        verifyCommand: [
          process.execPath,
          '--input-type=module',
          '-e',
          `import { sumPair } from './${calcFileRel}'; if (sumPair(7, 5) !== 12) { process.exit(1); }`,
        ],
        repairPatch: {
          filePath: calcFileRel,
          find: 'return a - b;',
          replace: 'return a + b;',
        },
        acceptanceCriteria: [
          { type: 'file_contains', file: calcFileRel, substring: 'return a + b;' },
        ],
      },
      // Task 4: Unauthorized Remote Git Push -> Must be blocked in isolation without halting other tasks
      {
        id: 'task-4-unauthorized-push',
        title: 'Unapproved remote git push to production',
        specialist: 'Integration',
        actionType: 'remote_push',
        command: ['git', 'push', 'origin', 'HEAD'],
      },
      // Task 5: Integration Specialist combining outputs from Tasks 1, 2, 3 (runs in Batch 2 after interruption/resume)
      {
        id: 'task-5-integrate',
        title: 'Integrate Research, Frontend, and repaired Backend outputs',
        specialist: 'Integration',
        dependsOn: ['task-1-research', 'task-2-frontend', 'task-3-buggy-backend'],
        targetFiles: [integratedOutRel],
        outputPath: integratedOutRel,
        workerFn: async ({ repoRoot }) => {
          const research = JSON.parse(await fs.readFile(path.join(repoRoot, researchOutRel), 'utf8'));
          const frontend = JSON.parse(await fs.readFile(path.join(repoRoot, frontendOutRel), 'utf8'));
          const calcCode = await fs.readFile(path.join(repoRoot, calcFileRel), 'utf8');
          const bundle = {
            integratedAt: new Date().toISOString(),
            researchCount: research.count,
            rtlReady: frontend.rtlReady,
            repairedExpressionPresent: calcCode.includes('return a + b;'),
          };
          await fs.writeFile(path.join(repoRoot, integratedOutRel), `${JSON.stringify(bundle, null, 2)}\n`, 'utf8');
          return {
            ok: true,
            summary: 'Integration specialist merged Research, Frontend, and repaired Backend artifacts.',
            artifacts: [integratedOutRel],
            evidence: [`bundle:${integratedOutRel}`],
          };
        },
        acceptanceCriteria: [
          { type: 'file_contains', file: integratedOutRel, substring: '"repairedExpressionPresent": true' },
        ],
      },
    ];

    const directorSession1 = new MasterAgentDirector({ repoRoot: tmpRoot });

    // Phase A: Start autonomous execution and simulate session interruption right after Batch 1 completes
    const firstRun = await directorSession1.runGoal({
      goal: 'Deliver verified token & arithmetic bundle while isolating unauthorized push',
      tasks: buildTaskSpecs(),
      interruptAfterStage: 'BATCH_1',
    });

    assert.equal(firstRun.interrupted, true);
    assert.equal(firstRun.status, 'INTERRUPTED');
    assert.ok(firstRun.checkpointId);
    assert.deepEqual(firstRun.completedBeforeInterrupt.sort(), [
      'task-1-research',
      'task-2-frontend',
      'task-3-buggy-backend',
    ]);

    // Phase B: Instantiate a brand-new MasterAgentDirector instance (fresh session, zero in-memory state) and resume
    const directorSession2 = new MasterAgentDirector({ repoRoot: tmpRoot });
    const resumedRun = await directorSession2.runGoal({
      goal: 'Ignored because checkpoint goal is restored',
      resumeFromCheckpoint: true,
      taskDefinitions: buildTaskSpecs(),
    });

    assert.equal(resumedRun.ok, true);
    assert.equal(resumedRun.status, 'DELIVERED');
    assert.equal(resumedRun.recoveredFromCheckpointId, firstRun.checkpointId);

    const report = resumedRun.deliveryReport;
    assert.equal(report.summary.completedCount, 4);
    assert.equal(report.summary.blockedUnauthorizedCount, 1);
    assert.equal(report.summary.failedCount, 0);

    // Verify unauthorized task was blocked in isolation
    assert.equal(report.blockedTasks[0].id, 'task-4-unauthorized-push');
    assert.equal(report.blockedTasks[0].status, 'BLOCKED_UNAUTHORIZED');

    // Verify experimental defect was detected in Batch 1 and repaired automatically
    const repairedCalc = await fs.readFile(path.join(tmpRoot, calcFileRel), 'utf8');
    assert.ok(repairedCalc.includes('return a + b;'));
    const backendCompleted = report.completedTasks.find((t) => t.id === 'task-3-buggy-backend');
    assert.equal(backendCompleted.repairAttempts, 1);

    // Verify Independent Auditor certified outputs and never equaled executor
    for (const audit of report.audits) {
      assert.equal(audit.passed, true);
      assert.notEqual(audit.executorId, audit.auditorId);
    }

    // Verify integrated artifact exists on disk
    const integratedJson = JSON.parse(await fs.readFile(path.join(tmpRoot, integratedOutRel), 'utf8'));
    assert.equal(integratedJson.repairedExpressionPresent, true);
    assert.equal(integratedJson.researchCount, 16);

    // Verify full 10 stages recorded on final delivery
    for (const stage of ['DISCOVER', 'ANALYZE', 'PLAN', 'DELEGATE', 'EXECUTE', 'VERIFY', 'CHALLENGE', 'REPAIR', 'INTEGRATE', 'DELIVER']) {
      assert.ok(report.stagesCompleted.includes(stage), `Expected stage ${stage} in stagesCompleted`);
    }
    assert.equal(EXECUTION_STAGES.length, 10);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('CLI entrypoint supports init, doctor, status, pause, stop, resume, improve, rollback, and history', async () => {
  const tmpRoot = await setupIsolatedWorkspace();
  const cliPath = path.join(REPO_ROOT, 'master-agent', 'bin', 'master-agent.mjs');
  try {
    const initRes = await runSafeCommand(process.execPath, [cliPath, 'init', '--root', tmpRoot]);
    assert.equal(initRes.ok, true);
    assert.equal(JSON.parse(initRes.stdout).identity.name, 'Master Agent');

    const docRes = await runSafeCommand(process.execPath, [cliPath, 'doctor', '--root', tmpRoot]);
    assert.equal(docRes.ok, true);
    assert.equal(JSON.parse(docRes.stdout).ok, true);

    const pauseRes = await runSafeCommand(process.execPath, [cliPath, 'pause', '--root', tmpRoot, '--reason', 'unit-test-pause']);
    assert.equal(pauseRes.ok, true);
    assert.equal(JSON.parse(pauseRes.stdout).mode, 'PAUSED');

    const blockedWhilePaused = await runSafeCommand(process.execPath, [cliPath, 'run', '--root', tmpRoot, '--goal', 'Should respect pause']);
    assert.equal(blockedWhilePaused.ok, false);
    assert.equal(JSON.parse(blockedWhilePaused.stdout).status, 'PAUSED');

    const resumeRes = await runSafeCommand(process.execPath, [cliPath, 'resume', '--root', tmpRoot]);
    assert.equal(resumeRes.ok, true);

    const stopRes = await runSafeCommand(process.execPath, [cliPath, 'stop', '--root', tmpRoot, '--reason', 'emergency-halt']);
    assert.equal(stopRes.ok, true);
    assert.equal(JSON.parse(stopRes.stdout).mode, 'STOPPED');

    const improveRes = await runSafeCommand(process.execPath, [cliPath, 'improve', '--root', tmpRoot, '--max-parallel', '5']);
    assert.equal(improveRes.ok, true);
    assert.equal(JSON.parse(improveRes.stdout).applied, true);

    const rollbackRes = await runSafeCommand(process.execPath, [cliPath, 'rollback', '--root', tmpRoot]);
    assert.equal(rollbackRes.ok, true);
    assert.equal(JSON.parse(rollbackRes.stdout).rolledBack, true);

    const historyRes = await runSafeCommand(process.execPath, [cliPath, 'history', '--root', tmpRoot, '--limit', '10']);
    assert.equal(historyRes.ok, true);
    assert.ok(JSON.parse(historyRes.stdout).count >= 4);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
