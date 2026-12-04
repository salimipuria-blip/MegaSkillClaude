import { sha256Hex } from './policy.mjs';

export function buildDecisionForecast({ goal, tasks = [], environment = {}, policyRevision = 'rev-000-baseline' }) {
  const totalTasks = tasks.length;
  const mutatingTasks = tasks.filter((t) => Array.isArray(t.targetFiles) && t.targetFiles.length > 0).length;
  const sensitiveTasks = tasks.filter((t) => Boolean(t.requiresOwnerApproval) || Number(t.estimatedCostUsd || 0) > 0).length;
  const parallelizableCount = computeParallelBatches(tasks).reduce(
    (acc, batch) => (batch.length > 1 ? acc + batch.length : acc),
    0,
  );

  // Calibrated scenario probabilities summing to 1.00
  const failureProb = Math.min(0.35, Number((0.05 + mutatingTasks * 0.04 + sensitiveTasks * 0.06).toFixed(2)));
  const optimisticProb = Math.max(0.20, Number((0.48 - mutatingTasks * 0.03 - sensitiveTasks * 0.04).toFixed(2)));
  const realisticProb = Number((1 - failureProb - optimisticProb).toFixed(2));

  const decisionId = `dec-${sha256Hex(`${goal}:${totalTasks}:${policyRevision}`).slice(0, 12)}`;

  const scenarios = [
    {
      id: 'optimistic',
      label: 'Optimistic Clean Pass',
      probability: optimisticProb,
      expectedOutcome: 'All authorized tasks succeed on first execution pass and clear the 3-stage Independent Auditor without repair.',
      estimatedRepairPasses: 0,
      riskLevel: 'LOW',
    },
    {
      id: 'realistic',
      label: 'Realistic Bounded Repair & Isolation',
      probability: realisticProb,
      expectedOutcome:
        sensitiveTasks > 0
          ? 'Authorized tasks complete (with <=1 repair pass if needed) while unauthorized/owner-gated tasks are cleanly isolated as BLOCKED_UNAUTHORIZED.'
          : 'Tasks complete with at most 1 automated Debugging/Repair pass and full 3-stage Independent Auditor verification.',
      estimatedRepairPasses: 1,
      riskLevel: mutatingTasks > 2 ? 'MEDIUM' : 'LOW',
    },
    {
      id: 'failure_mode',
      label: 'Regression or Lock/Verification Contention',
      probability: failureProb,
      expectedOutcome: 'A task fails boundary tests after max repair retries; pre-execution file backups and checkpoint state trigger deterministic rollback.',
      estimatedRepairPasses: 2,
      riskLevel: 'HIGH',
    },
  ];

  const selectedStrategy = {
    mode: parallelizableCount >= 2 ? 'PARALLEL_LOCKED_DAG' : 'SEQUENTIAL_VERIFIED_DAG',
    activeExecutionEngine: environment.activeEngine || 'local-verified-worker',
    rationale: [
      `Decomposed goal into ${totalTasks} bounded tasks (${mutatingTasks} file-mutating, ${sensitiveTasks} authority-sensitive).`,
      parallelizableCount >= 2
        ? `${parallelizableCount} independent tasks have disjoint file-lock scopes and will run concurrently.`
        : 'Tasks share ordering or lock scopes and will execute sequentially.',
      'Independent Auditor (3-stage gate) is mandatory before INTEGRATE/DELIVER.',
    ],
  };

  const rollbackPlan = {
    strategy: 'PRE_TASK_FILE_SNAPSHOT_AND_CHECKPOINT_RESTORE',
    steps: [
      'Capture exact UTF-8/byte snapshot of every declared target file prior to specialist mutation.',
      'If VERIFY or CHALLENGE fails after maxRepairAttemptsPerTask, restore original file bytes or remove newly created unverified artifacts.',
      'Restore last proven director checkpoint and record failure root cause in ledger.jsonl.',
    ],
    reversible: true,
  };

  return {
    decisionId,
    createdAt: new Date().toISOString(),
    goal,
    policyRevision,
    metrics: {
      totalTasks,
      mutatingTasks,
      sensitiveTasks,
      parallelizableCount,
    },
    scenarios,
    selectedStrategy,
    rollbackPlan,
    postExecutionComparison: null,
  };
}

export function compareOutcomeWithForecast(forecast, executionSummary) {
  if (!forecast) {
    return null;
  }
  const {
    completedCount = 0,
    blockedCount = 0,
    failedCount = 0,
    repairCount = 0,
    rolledBackCount = 0,
    auditPassed = false,
  } = executionSummary;

  let matchedScenario = 'realistic';
  if (failedCount > 0 || rolledBackCount > 0 || !auditPassed) {
    matchedScenario = 'failure_mode';
  } else if (repairCount === 0 && blockedCount === 0 && completedCount > 0) {
    matchedScenario = 'optimistic';
  }

  const comparison = {
    evaluatedAt: new Date().toISOString(),
    matchedScenario,
    predictedStrategy: forecast.selectedStrategy.mode,
    actualMetrics: {
      completedCount,
      blockedCount,
      failedCount,
      repairCount,
      rolledBackCount,
      auditPassed,
    },
    calibrationDelta: {
      repairDeltaFromOptimistic: repairCount,
      rollbackTriggered: rolledBackCount > 0,
      isolatedBlocksWorkedAsPredicted: blockedCount === forecast.metrics.sensitiveTasks,
    },
  };

  forecast.postExecutionComparison = comparison;
  return comparison;
}

export function computeParallelBatches(tasks = []) {
  const remaining = new Map(tasks.map((t) => [t.id, t]));
  const satisfied = new Set();
  const batches = [];

  while (remaining.size > 0) {
    const ready = [];
    const lockedInBatch = new Set();

    for (const task of remaining.values()) {
      const deps = Array.isArray(task.dependsOn) ? task.dependsOn : [];
      const depsMet = deps.every((depId) => satisfied.has(depId));
      if (!depsMet) {
        continue;
      }
      const files = [
        ...(Array.isArray(task.targetFiles) ? task.targetFiles : []),
        ...(task.outputPath ? [task.outputPath] : []),
      ];
      const hasConflict = files.some((f) => lockedInBatch.has(f));
      if (!hasConflict) {
        ready.push(task);
        for (const f of files) {
          lockedInBatch.add(f);
        }
      }
    }

    if (ready.length === 0) {
      // Break cyclic or conflicted deadlock deterministically one task at a time
      const [firstTask] = remaining.values();
      batches.push([firstTask]);
      remaining.delete(firstTask.id);
      satisfied.add(firstTask.id);
      continue;
    }

    batches.push(ready);
    for (const task of ready) {
      remaining.delete(task.id);
      satisfied.add(task.id);
    }
  }

  return batches;
}
