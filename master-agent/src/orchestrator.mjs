import fs from 'node:fs/promises';
import path from 'node:path';
import { INDEPENDENT_AUDITOR_ID, runPeriodicThreeHourAudit, runThreeStageIndependentAudit } from './auditor.mjs';
import { buildDecisionForecast, compareOutcomeWithForecast, computeParallelBatches } from './decision.mjs';
import {
  proposeAndApplyOperationalUpgrade,
  recordRunTelemetry,
  rollbackOperationalRevision,
} from './improvement.mjs';
import {
  EXECUTION_STAGES,
  discoverEnvironment,
  evaluateTaskAuthority,
  loadConfig,
  sha256Hex,
} from './policy.mjs';
import {
  SpecialistPool,
  attemptAutomaticRepair,
  captureFileSnapshots,
  executeSpecialistTask,
  restoreFileSnapshots,
  selectSpecialistRole,
} from './specialists.mjs';
import {
  FileLockManager,
  appendLedgerEvent,
  atomicWriteJson,
  ensureStateDirectories,
  getControlSignal,
  loadCheckpointForRecovery,
  loadDirectorState,
  promoteToProvenFact,
  readLedgerTail,
  recordClaimedFact,
  resolveStatePaths,
  saveCheckpoint,
  saveDirectorState,
  setControlSignal,
} from './state.mjs';

export function buildDefaultAutonomousTasks(goal, reportsRelDir = 'master-agent/reports') {
  const goalSlug = sha256Hex(goal).slice(0, 8);
  return [
    {
      id: `task-research-${goalSlug}`,
      title: 'Scan monorepo architecture & project inventory',
      specialist: 'Research',
      kind: 'repo_inventory_scan',
      outputPath: `${reportsRelDir}/inventory-${goalSlug}.json`,
      targetFiles: [`${reportsRelDir}/inventory-${goalSlug}.json`],
      acceptanceCriteria: [
        { type: 'file_contains', file: `${reportsRelDir}/inventory-${goalSlug}.json`, substring: 'topLevelDirectories' },
      ],
    },
    {
      id: `task-security-${goalSlug}`,
      title: 'Run tracked secret & repository contract audit',
      specialist: 'Security',
      command: ['python3', 'scripts/scan_secrets.py'],
      outputPath: `${reportsRelDir}/security-check-${goalSlug}.json`,
      targetFiles: [`${reportsRelDir}/security-check-${goalSlug}.json`],
      acceptanceCriteria: [
        { type: 'file_contains', file: `${reportsRelDir}/security-check-${goalSlug}.json`, substring: '"exitCode": 0' },
      ],
    },
    {
      id: `task-integration-${goalSlug}`,
      title: 'Verify Master Agent package syntax integrity',
      specialist: 'Testing',
      dependsOn: [`task-research-${goalSlug}`, `task-security-${goalSlug}`],
      command: ['npm', '--prefix', 'master-agent', 'run', 'check'],
      outputPath: `${reportsRelDir}/syntax-check-${goalSlug}.json`,
      targetFiles: [`${reportsRelDir}/syntax-check-${goalSlug}.json`],
      acceptanceCriteria: [
        { type: 'file_contains', file: `${reportsRelDir}/syntax-check-${goalSlug}.json`, substring: '"exitCode": 0' },
      ],
    },
  ];
}

export class MasterAgentDirector {
  constructor(options = {}) {
    this.repoRoot = path.resolve(options.repoRoot || process.cwd());
    this.customConfigPath = options.configPath || null;
    this.paths = resolveStatePaths(this.repoRoot, options.stateDir || null, options.reportsDir || null);
    this.lockManager = new FileLockManager(this.paths.locksDir);
    this.ownerApprovedTaskIds = options.ownerApprovedTaskIds || [];
  }

  async initialize() {
    await ensureStateDirectories(this.paths);
    const { configPath, config } = await loadConfig(this.repoRoot, this.customConfigPath);
    const state = await loadDirectorState(this.paths, this.repoRoot);
    const env = await discoverEnvironment(this.repoRoot);
    await appendLedgerEvent(this.paths, {
      type: 'DIRECTOR_INITIALIZED',
      activeEngine: env.activeEngine,
      codexCliAvailable: env.codexCliAvailable,
    });
    return { configPath, config, state, environment: env, paths: this.paths };
  }

  async doctor() {
    const { config, state, environment } = await this.initialize();
    const control = await getControlSignal(this.paths);
    return {
      ok: Boolean(environment.runtimes.node.available && environment.runtimes.git.available),
      identity: config.identity,
      control,
      stateStatus: state.status,
      lastCheckpointId: state.lastCheckpointId,
      environment,
    };
  }

  async status() {
    await ensureStateDirectories(this.paths);
    const state = await loadDirectorState(this.paths, this.repoRoot);
    const control = await getControlSignal(this.paths);
    const recentLedger = await readLedgerTail(this.paths, 10);
    return {
      identity: state.identity,
      status: state.status,
      control,
      activeRunId: state.activeRunId,
      currentGoal: state.currentGoal,
      currentStage: state.currentStage,
      policyRevision: state.policyRevision,
      lastCheckpointId: state.lastCheckpointId,
      lastReportPath: state.lastReportPath,
      counts: {
        tasks: state.tasks.length,
        completedTasks: state.tasks.filter((t) => t.status === 'COMPLETED').length,
        blockedTasks: state.blockedTasks.length,
        provenFacts: state.provenFacts.length,
        claimedFacts: state.claimedFacts.length,
      },
      recentLedger,
    };
  }

  async pause(reason = 'Paused by owner') {
    const state = await loadDirectorState(this.paths, this.repoRoot);
    state.status = 'PAUSED';
    await saveDirectorState(this.paths, state);
    return setControlSignal(this.paths, 'PAUSED', reason);
  }

  async stop(reason = 'Emergency stop triggered by owner') {
    const state = await loadDirectorState(this.paths, this.repoRoot);
    state.status = 'STOPPED';
    await saveDirectorState(this.paths, state);
    return setControlSignal(this.paths, 'STOPPED', reason);
  }

  async clearControlForResume() {
    return setControlSignal(this.paths, 'RUNNING', 'Resumed execution');
  }

  async createPlan(goal, customTasks = null) {
    const { config, state, environment } = await this.initialize();
    const relReportsDir = path.relative(this.repoRoot, this.paths.reportsDir).split(path.sep).join('/');
    const rawTasks = customTasks || buildDefaultAutonomousTasks(goal, relReportsDir);
    const normalizedTasks = rawTasks.map((t) => ({
      ...t,
      specialist: selectSpecialistRole(t),
      status: t.status || 'PENDING',
      repairAttempts: t.repairAttempts || 0,
    }));
    const forecast = buildDecisionForecast({
      goal,
      tasks: normalizedTasks,
      environment,
      policyRevision: state.policyRevision,
    });
    const batches = computeParallelBatches(normalizedTasks).map((b) => b.map((t) => t.id));
    return {
      identity: config.identity,
      goal,
      environment: {
        activeEngine: environment.activeEngine,
        codexCliAvailable: environment.codexCliAvailable,
      },
      stages: EXECUTION_STAGES,
      forecast,
      parallelBatches: batches,
      tasks: normalizedTasks.map(({ workerFn, verifyFn, repairFn, ...serializable }) => serializable),
    };
  }

  async transitionStage(state, stageName, detail = '') {
    state.currentStage = stageName;
    state.stageHistory.push({
      stage: stageName,
      enteredAt: new Date().toISOString(),
      detail,
    });
    await saveDirectorState(this.paths, state);
    await appendLedgerEvent(this.paths, {
      type: 'STAGE_TRANSITION',
      runId: state.activeRunId,
      stage: stageName,
      detail,
    });
  }

  async checkInterruptionGate(state, options = {}) {
    const control = await getControlSignal(this.paths);
    if (control.mode === 'STOPPED') {
      state.status = 'STOPPED';
      await saveCheckpoint(this.paths, state, 'emergency-stop');
      return { interrupted: true, reason: control.reason || 'STOPPED', status: 'STOPPED' };
    }
    if (control.mode === 'PAUSED') {
      state.status = 'PAUSED';
      await saveCheckpoint(this.paths, state, 'paused-checkpoint');
      return { interrupted: true, reason: control.reason || 'PAUSED', status: 'PAUSED' };
    }
    if (options.interruptAfterStage && state.currentStage === options.interruptAfterStage) {
      state.status = 'INTERRUPTED';
      const ckpt = await saveCheckpoint(this.paths, state, `interrupted-after-${state.currentStage}`);
      return {
        interrupted: true,
        reason: `Simulated session interruption after ${state.currentStage}`,
        status: 'INTERRUPTED',
        checkpointId: ckpt.checkpointId,
      };
    }
    return { interrupted: false };
  }

  async runGoal({ goal, tasks = null, resumeFromCheckpoint = false, taskDefinitions = null, interruptAfterStage = null }) {
    const { config } = await loadConfig(this.repoRoot, this.customConfigPath);
    await ensureStateDirectories(this.paths);
    let state = await loadDirectorState(this.paths, this.repoRoot);

    // Check emergency stop/pause before starting unless explicitly resuming
    if (resumeFromCheckpoint) {
      await this.clearControlForResume();
    } else {
      const preControl = await getControlSignal(this.paths);
      if (preControl.mode === 'STOPPED' || preControl.mode === 'PAUSED') {
        return {
          ok: false,
          status: preControl.mode,
          reason: preControl.reason,
          runId: state.activeRunId,
        };
      }
    }

    const pool = new SpecialistPool({
      maxRecursionDepth: config.orchestration.maxRecursionDepth,
      minimumQualityScore: config.orchestration.minimumOutputQualityScore,
    });

    // Maps programmatic functions by task id (since JSON checkpoints serialize data only)
    const runtimeFnRegistry = new Map();
    for (const def of taskDefinitions || tasks || []) {
      runtimeFnRegistry.set(def.id, {
        workerFn: def.workerFn,
        verifyFn: def.verifyFn,
        repairFn: def.repairFn,
      });
    }

    let activeTasks = [];
    let recoveredFromCheckpointId = null;

    // 1. DISCOVER
    const environment = await discoverEnvironment(this.repoRoot);
    if (resumeFromCheckpoint) {
      const { checkpoint } = await loadCheckpointForRecovery(this.paths);
      if (!checkpoint) {
        throw new Error('NO_CHECKPOINT_FOUND_FOR_RESUME');
      }
      recoveredFromCheckpointId = checkpoint.checkpointId;
      goal = checkpoint.goal || goal;
      state.activeRunId = checkpoint.runId;
      state.currentGoal = goal;
      state.status = 'RUNNING';
      state.decisionForecast = checkpoint.decisionForecast;
      state.blockedTasks = checkpoint.blockedTasks || [];
      state.provenFacts = checkpoint.provenFacts || [];
      state.claimedFacts = checkpoint.claimedFacts || [];
      activeTasks = (checkpoint.tasks || []).map((savedTask) => ({
        ...savedTask,
        ...(runtimeFnRegistry.get(savedTask.id) || {}),
      }));
      state.tasks = activeTasks.map(({ workerFn, verifyFn, repairFn, ...s }) => s);
      await this.transitionStage(state, 'DISCOVER', `Recovered checkpoint ${recoveredFromCheckpointId} without history replay`);
    } else {
      const runId = `run-${Date.now()}-${sha256Hex(`${goal}:${Date.now()}`).slice(0, 8)}`;
      state.activeRunId = runId;
      state.currentGoal = goal;
      state.status = 'RUNNING';
      state.stageHistory = [];
      state.blockedTasks = [];
      state.activeSpecialists = [];
      state.terminatedSpecialists = [];
      const relReportsDir = path.relative(this.repoRoot, this.paths.reportsDir).split(path.sep).join('/');
      const rawTasks = tasks || buildDefaultAutonomousTasks(goal, relReportsDir);
      activeTasks = rawTasks.map((t) => ({
        ...t,
        specialist: selectSpecialistRole(t),
        status: 'PENDING',
        repairAttempts: 0,
      }));
      state.tasks = activeTasks.map(({ workerFn, verifyFn, repairFn, ...s }) => s);
      await this.transitionStage(state, 'DISCOVER', `Discovered active engine=${environment.activeEngine}`);
    }

    // 2. ANALYZE
    await this.transitionStage(state, 'ANALYZE', 'Evaluating authority boundaries & 3-scenario decision forecast');
    if (!state.decisionForecast) {
      state.decisionForecast = buildDecisionForecast({
        goal,
        tasks: activeTasks,
        environment,
        policyRevision: state.policyRevision,
      });
    }

    // Evaluate per-task authority; isolate unauthorized tasks without halting independent allowed tasks
    for (const task of activeTasks) {
      if (task.status === 'COMPLETED' || task.status === 'BLOCKED_UNAUTHORIZED') {
        continue;
      }
      const auth = evaluateTaskAuthority(task, this.repoRoot, {
        ownerApprovedTaskIds: this.ownerApprovedTaskIds,
      });
      if (!auth.allowed) {
        task.status = 'BLOCKED_UNAUTHORIZED';
        task.authorityReasons = auth.reasons;
        state.blockedTasks.push({
          taskId: task.id,
          title: task.title,
          reasons: auth.reasons,
          blockedAt: auth.evaluatedAt,
        });
        await appendLedgerEvent(this.paths, {
          type: 'TASK_BLOCKED_UNAUTHORIZED',
          runId: state.activeRunId,
          taskId: task.id,
          reasons: auth.reasons,
        });
      }
    }

    // 3. PLAN
    await this.transitionStage(state, 'PLAN', 'Constructing conflict-free parallel execution batches');
    const executableTasks = activeTasks.filter((t) => t.status === 'PENDING');
    const batches = computeParallelBatches(executableTasks);
    state.tasks = activeTasks.map(({ workerFn, verifyFn, repairFn, ...s }) => s);
    await saveCheckpoint(this.paths, state, 'post-plan');

    const postPlanInterrupt = await this.checkInterruptionGate(state, { interruptAfterStage });
    if (postPlanInterrupt.interrupted) {
      return {
        ok: false,
        interrupted: true,
        status: postPlanInterrupt.status,
        checkpointId: postPlanInterrupt.checkpointId || state.lastCheckpointId,
        runId: state.activeRunId,
      };
    }

    // 4. DELEGATE
    await this.transitionStage(state, 'DELEGATE', `Delegating ${executableTasks.length} authorized tasks across ${batches.length} batch(es)`);

    // 5..8 EXECUTE -> VERIFY -> CHALLENGE -> REPAIR across conflict-free parallel batches
    let totalRepairs = 0;
    let rolledBackCount = 0;
    const auditRecords = [];

    await this.transitionStage(state, 'EXECUTE', 'Executing specialist tasks with exclusive file locks');

    for (let batchIdx = 0; batchIdx < batches.length; batchIdx += 1) {
      const batch = batches[batchIdx];

      const batchOutcomes = await Promise.all(
        batch.map(async (task) => {
          const recursionDepth = Number(task.recursionDepth || 0);
          const agent = pool.spawnSpecialist(task.specialist, task.id, recursionDepth);
          state.activeSpecialists.push(agent);

          const lockFiles = [
            ...(Array.isArray(task.targetFiles) ? task.targetFiles : []),
            ...(task.outputPath ? [task.outputPath] : []),
          ];
          const lockAttempt = await this.lockManager.acquireLocks(task.id, this.repoRoot, lockFiles);
          if (!lockAttempt.ok) {
            pool.terminateSpecialist(agent.instanceId, 'lock_conflict');
            task.status = 'FAILED_LOCK_CONFLICT';
            return { task, ok: false, reason: lockAttempt.reason };
          }

          const preSnapshots = await captureFileSnapshots(this.repoRoot, lockFiles);

          try {
            let execResult = await executeSpecialistTask(task, {
              repoRoot: this.repoRoot,
              environment,
            });
            let quality = pool.evaluateOutputQuality(execResult);

            recordClaimedFact(state, {
              taskId: task.id,
              specialist: agent.role,
              statement: execResult.summary || `Executed ${task.id}`,
            });

            // 6. VERIFY & 7. CHALLENGE (Independent 3-stage Auditor)
            let audit = await runThreeStageIndependentAudit({
              task,
              executionResult: execResult,
              executorId: agent.executorId,
              auditorId: INDEPENDENT_AUDITOR_ID,
              repoRoot: this.repoRoot,
            });

            // 8. REPAIR loop if quality rejected or Independent Auditor failed
            const maxRepairs = config.orchestration.maxRepairAttemptsPerTask ?? 2;
            while ((!quality.accepted || !audit.passed) && task.repairAttempts < maxRepairs) {
              task.repairAttempts += 1;
              totalRepairs += 1;

              const debugAgent = pool.spawnSpecialist('Debugging', task.id, recursionDepth + 1);
              const repairRes = await attemptAutomaticRepair(task, { quality, audit }, { repoRoot: this.repoRoot });
              pool.terminateSpecialist(debugAgent.instanceId, 'repair_attempt_finished');

              if (!repairRes.repaired) {
                break;
              }

              // Re-verify after Debugging patch (if repair already mutated target file directly, avoid overwriting unless task re-runs a command)
              if (Array.isArray(task.command) && task.command.length > 0) {
                execResult = await executeSpecialistTask(task, { repoRoot: this.repoRoot, environment });
              } else {
                execResult = {
                  ...execResult,
                  ok: true,
                  summary: repairRes.summary,
                  evidence: [...(execResult.evidence || []), ...(repairRes.evidence || [])],
                };
              }
              quality = pool.evaluateOutputQuality(execResult);
              audit = await runThreeStageIndependentAudit({
                task,
                executionResult: execResult,
                executorId: agent.executorId,
                auditorId: INDEPENDENT_AUDITOR_ID,
                repoRoot: this.repoRoot,
              });
            }

            auditRecords.push(audit);

            if (quality.accepted && audit.passed) {
              task.status = 'COMPLETED';
              task.qualityScore = quality.score;
              task.auditId = audit.auditId;
              task.evidence = execResult.evidence;
              task.artifacts = execResult.artifacts;
              promoteToProvenFact(state, {
                taskId: task.id,
                verifiedBy: audit.auditorId,
                statement: execResult.summary,
                evidence: `${audit.auditId}:${(execResult.evidence || []).join(',')}`,
              });
              return { task, ok: true, audit, quality };
            }

            // Deterministic Rollback on unrecovered failure
            const restored = await restoreFileSnapshots(preSnapshots);
            rolledBackCount += 1;
            task.status = 'ROLLED_BACK_FAILED';
            task.rollbackActions = restored;
            task.failureSummary = audit.summary;
            return { task, ok: false, audit, quality, rolledBack: true };
          } finally {
            await this.lockManager.releaseLocks(task.id, lockAttempt.acquired);
            pool.terminateSpecialist(agent.instanceId, 'task_lifecycle_complete');
          }
        }),
      );

      // Persist checkpoint after each batch so mid-DAG interruptions never redo completed batches
      state.tasks = activeTasks.map(({ workerFn, verifyFn, repairFn, ...s }) => s);
      state.activeSpecialists = [...pool.activeAgents.values()];
      state.terminatedSpecialists = pool.terminatedAgents;
      await saveCheckpoint(this.paths, state, `batch-${batchIdx + 1}-complete`);

      if (interruptAfterStage === `BATCH_${batchIdx + 1}`) {
        state.status = 'INTERRUPTED';
        const ckpt = await saveCheckpoint(this.paths, state, `interrupted-after-batch-${batchIdx + 1}`);
        return {
          ok: false,
          interrupted: true,
          status: 'INTERRUPTED',
          checkpointId: ckpt.checkpointId,
          completedBeforeInterrupt: batchOutcomes.filter((b) => b.ok).map((b) => b.task.id),
          runId: state.activeRunId,
        };
      }

      const midControl = await this.checkInterruptionGate(state, {});
      if (midControl.interrupted) {
        return {
          ok: false,
          interrupted: true,
          status: midControl.status,
          checkpointId: state.lastCheckpointId,
          runId: state.activeRunId,
        };
      }
    }

    // Explicit stage ledger markers for VERIFY, CHALLENGE, REPAIR
    await this.transitionStage(state, 'VERIFY', `Verified ${activeTasks.filter((t) => t.status === 'COMPLETED').length} task outputs`);
    await this.transitionStage(state, 'CHALLENGE', `Independent Auditor (${INDEPENDENT_AUDITOR_ID}) completed ${auditRecords.length} 3-stage audits`);
    await this.transitionStage(state, 'REPAIR', `Completed ${totalRepairs} automated repair pass(es); ${rolledBackCount} rollback(s)`);

    // 9. INTEGRATE
    pool.terminateAllIdle('pre_integration_idle_sweep');
    state.activeSpecialists = [];
    state.terminatedSpecialists = pool.terminatedAgents;
    await this.transitionStage(state, 'INTEGRATE', 'Integrating verified outputs, updating telemetry & comparing decision forecast');

    const completedTasks = activeTasks.filter((t) => t.status === 'COMPLETED');
    const blockedTasks = activeTasks.filter((t) => t.status === 'BLOCKED_UNAUTHORIZED');
    const failedTasks = activeTasks.filter((t) => t.status !== 'COMPLETED' && t.status !== 'BLOCKED_UNAUTHORIZED');
    const allAuthorizedSucceeded = failedTasks.length === 0 && completedTasks.length > 0;

    const forecastComparison = compareOutcomeWithForecast(state.decisionForecast, {
      completedCount: completedTasks.length,
      blockedCount: blockedTasks.length,
      failedCount: failedTasks.length,
      repairCount: totalRepairs,
      rolledBackCount,
      auditPassed: allAuthorizedSucceeded,
    });

    await recordRunTelemetry(this.paths, {
      runId: state.activeRunId,
      status: allAuthorizedSucceeded ? 'DELIVERED' : 'PARTIAL_OR_FAILED',
      repairCount: totalRepairs,
      blockedCount: blockedTasks.length,
      taskOutcomes: activeTasks.map((t) => ({
        id: t.id,
        specialist: t.specialist,
        status: t.status,
        repairAttempts: t.repairAttempts,
        qualityScore: t.qualityScore ?? (t.status === 'COMPLETED' ? 100 : 0),
      })),
    });

    // 10. DELIVER
    state.status = allAuthorizedSucceeded ? 'DELIVERED' : 'FAILED_NEEDS_ATTENTION';
    await this.transitionStage(state, 'DELIVER', `Delivery status=${state.status}`);

    const deliveryReport = {
      runId: state.activeRunId,
      deliveredAt: new Date().toISOString(),
      identity: config.identity,
      goal,
      recoveredFromCheckpointId,
      environment: {
        activeEngine: environment.activeEngine,
        codexCliAvailable: environment.codexCliAvailable,
        simulationUsed: false,
      },
      stagesCompleted: state.stageHistory.map((s) => s.stage),
      summary: {
        status: state.status,
        totalTasks: activeTasks.length,
        completedCount: completedTasks.length,
        blockedUnauthorizedCount: blockedTasks.length,
        failedCount: failedTasks.length,
        repairCount: totalRepairs,
        rolledBackCount,
      },
      decisionForecastComparison: forecastComparison,
      completedTasks: completedTasks.map((t) => ({
        id: t.id,
        title: t.title,
        specialist: t.specialist,
        auditId: t.auditId,
        repairAttempts: t.repairAttempts,
        artifacts: t.artifacts || [],
        evidence: t.evidence || [],
      })),
      blockedTasks: blockedTasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        reasons: t.authorityReasons || [],
      })),
      failedTasks: failedTasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        failureSummary: t.failureSummary || null,
      })),
      audits: auditRecords,
      provenFactsCount: state.provenFacts.length,
    };

    const reportPath = path.join(this.paths.reportsDir, `delivery-${state.activeRunId}.json`);
    const latestReportPath = path.join(this.paths.reportsDir, 'latest-delivery.json');
    await atomicWriteJson(reportPath, deliveryReport);
    await atomicWriteJson(latestReportPath, deliveryReport);

    state.tasks = activeTasks.map(({ workerFn, verifyFn, repairFn, ...s }) => s);
    state.lastReportPath = path.relative(this.repoRoot, reportPath).split(path.sep).join('/');
    await saveCheckpoint(this.paths, state, 'delivered-final');

    return {
      ok: allAuthorizedSucceeded,
      status: state.status,
      runId: state.activeRunId,
      recoveredFromCheckpointId,
      reportPath: state.lastReportPath,
      deliveryReport,
    };
  }

  async runThreeHourAudit() {
    const state = await loadDirectorState(this.paths, this.repoRoot);
    const out = await runPeriodicThreeHourAudit({
      repoRoot: this.repoRoot,
      reportsDir: this.paths.reportsDir,
    });
    state.lastPeriodicAuditAt = out.report.generatedAt;
    await saveDirectorState(this.paths, state);
    await appendLedgerEvent(this.paths, {
      type: 'PERIODIC_3H_AUDIT_COMPLETED',
      allGatesGreen: out.report.allGatesGreen,
      proposalCount: out.report.improvementProposals.length,
    });
    return out;
  }

  async improveOperationalPolicy(proposedChanges = {}, reason = 'evidence_driven_tuning') {
    const { config } = await loadConfig(this.repoRoot, this.customConfigPath);
    const state = await loadDirectorState(this.paths, this.repoRoot);
    const result = await proposeAndApplyOperationalUpgrade({
      paths: this.paths,
      currentConfig: config,
      proposedChanges,
      reason,
    });
    if (result.applied) {
      state.policyRevision = result.revisionId;
      await saveDirectorState(this.paths, state);
      await appendLedgerEvent(this.paths, {
        type: 'POLICY_REVISION_APPLIED',
        revisionId: result.revisionId,
        reason,
      });
    } else {
      await appendLedgerEvent(this.paths, {
        type: 'POLICY_REVISION_BLOCKED',
        illegalTouches: result.illegalTouches,
      });
    }
    return result;
  }

  async rollbackPolicy(targetRevisionId = 'latest') {
    const state = await loadDirectorState(this.paths, this.repoRoot);
    const res = await rollbackOperationalRevision({
      paths: this.paths,
      targetRevisionId,
    });
    if (res.rolledBack) {
      state.policyRevision = 'rev-000-baseline';
      await saveDirectorState(this.paths, state);
      await appendLedgerEvent(this.paths, {
        type: 'POLICY_REVISION_ROLLED_BACK',
        rolledBackFrom: res.rolledBackFrom,
      });
    }
    return res;
  }
}
