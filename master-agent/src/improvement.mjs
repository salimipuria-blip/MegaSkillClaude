import fs from 'node:fs/promises';
import path from 'node:path';
import { IMMUTABLE_AUTHORITY_KEYS, sha256Hex } from './policy.mjs';
import { atomicWriteJson, readJsonIfExists } from './state.mjs';

export function createInitialMetrics() {
  return {
    schemaVersion: 1,
    totalRuns: 0,
    successfulRuns: 0,
    totalRepairs: 0,
    totalBlockedUnauthorized: 0,
    specialists: {},
    patterns: [],
    updatedAt: new Date().toISOString(),
  };
}

export async function recordRunTelemetry(paths, runRecord) {
  const existing = (await readJsonIfExists(paths.metricsFile, null)) || createInitialMetrics();
  existing.totalRuns += 1;
  if (runRecord.status === 'DELIVERED') {
    existing.successfulRuns += 1;
  }
  existing.totalRepairs += Number(runRecord.repairCount || 0);
  existing.totalBlockedUnauthorized += Number(runRecord.blockedCount || 0);

  for (const taskOutcome of runRecord.taskOutcomes || []) {
    const role = taskOutcome.specialist || 'Unknown';
    if (!existing.specialists[role]) {
      existing.specialists[role] = {
        assigned: 0,
        succeededFirstPass: 0,
        repaired: 0,
        failed: 0,
        blocked: 0,
        averageQualityScore: 100,
      };
    }
    const bucket = existing.specialists[role];
    bucket.assigned += 1;
    if (taskOutcome.status === 'BLOCKED_UNAUTHORIZED') {
      bucket.blocked += 1;
    } else if (taskOutcome.status === 'COMPLETED' && (taskOutcome.repairAttempts || 0) === 0) {
      bucket.succeededFirstPass += 1;
    } else if (taskOutcome.status === 'COMPLETED' && (taskOutcome.repairAttempts || 0) > 0) {
      bucket.repaired += 1;
    } else {
      bucket.failed += 1;
    }

    const q = Number(taskOutcome.qualityScore ?? 85);
    bucket.averageQualityScore = Number(
      (((bucket.averageQualityScore * (bucket.assigned - 1)) + q) / bucket.assigned).toFixed(1),
    );
  }

  // Extract evidence-based operational patterns
  if ((runRecord.repairCount || 0) > 0) {
    existing.patterns.push({
      detectedAt: new Date().toISOString(),
      pattern: 'defect_caught_by_stage2_boundary_verification_and_repaired_by_debugging_specialist',
      runId: runRecord.runId,
    });
  }
  if ((runRecord.blockedCount || 0) > 0) {
    existing.patterns.push({
      detectedAt: new Date().toISOString(),
      pattern: 'unauthorized_task_isolated_without_halting_independent_dag_branches',
      runId: runRecord.runId,
    });
  }
  existing.patterns = existing.patterns.slice(-30);
  existing.updatedAt = new Date().toISOString();

  await atomicWriteJson(paths.metricsFile, existing);
  return existing;
}

export async function proposeAndApplyOperationalUpgrade({ paths, currentConfig, proposedChanges = {}, reason = 'telemetry_tuning' }) {
  // Enforce immutable owner/security/permission boundary
  const illegalTouches = [];
  if (proposedChanges.authority && typeof proposedChanges.authority === 'object') {
    for (const key of Object.keys(proposedChanges.authority)) {
      if (IMMUTABLE_AUTHORITY_KEYS.includes(key) || currentConfig.authority?.[key] !== proposedChanges.authority[key]) {
        illegalTouches.push(`authority.${key}`);
      }
    }
  }
  if (proposedChanges.identity) {
    illegalTouches.push('identity');
  }

  if (illegalTouches.length > 0) {
    return {
      applied: false,
      blockedByPolicy: true,
      illegalTouches,
      summary: `Blocked self-modification of immutable owner/security fields: ${illegalTouches.join(', ')}`,
    };
  }

  await fs.mkdir(paths.revisionsDir, { recursive: true });
  const files = (await fs.readdir(paths.revisionsDir)).filter((f) => f.endsWith('.json')).sort();
  const nextIndex = files.length + 1;

  const updatedOrchestration = {
    ...currentConfig.orchestration,
    ...(proposedChanges.orchestration || {}),
  };

  // Enforce safe operational bounds
  updatedOrchestration.maxRecursionDepth = Math.min(4, Math.max(1, Number(updatedOrchestration.maxRecursionDepth || 2)));
  updatedOrchestration.maxParallelSpecialists = Math.min(8, Math.max(1, Number(updatedOrchestration.maxParallelSpecialists || 4)));
  updatedOrchestration.minimumOutputQualityScore = Math.min(95, Math.max(60, Number(updatedOrchestration.minimumOutputQualityScore || 70)));

  const revisionId = `rev-${String(nextIndex).padStart(3, '0')}-${sha256Hex(`${reason}:${Date.now()}`).slice(0, 8)}`;
  const snapshot = {
    revisionId,
    createdAt: new Date().toISOString(),
    reason,
    previousOrchestration: currentConfig.orchestration,
    updatedOrchestration,
    immutableAuthorityVerified: true,
  };

  const revisionPath = path.join(paths.revisionsDir, `${revisionId}.json`);
  await atomicWriteJson(revisionPath, snapshot);

  return {
    applied: true,
    blockedByPolicy: false,
    revisionId,
    revisionPath,
    updatedOrchestration,
    summary: `Applied reversible operational revision ${revisionId} (${reason}).`,
  };
}

export async function rollbackOperationalRevision({ paths, targetRevisionId = 'latest' }) {
  await fs.mkdir(paths.revisionsDir, { recursive: true });
  const files = (await fs.readdir(paths.revisionsDir)).filter((f) => f.endsWith('.json')).sort();
  if (files.length === 0) {
    return { rolledBack: false, reason: 'no_revisions_recorded' };
  }
  const chosenFile =
    targetRevisionId === 'latest'
      ? files[files.length - 1]
      : files.find((f) => f.startsWith(targetRevisionId));

  if (!chosenFile) {
    return { rolledBack: false, reason: `revision_not_found:${targetRevisionId}` };
  }

  const fullPath = path.join(paths.revisionsDir, chosenFile);
  const rev = JSON.parse(await fs.readFile(fullPath, 'utf8'));
  return {
    rolledBack: true,
    rolledBackFrom: rev.revisionId,
    restoredOrchestration: rev.previousOrchestration,
    summary: `Rolled back operational parameters from ${rev.revisionId} to previous baseline.`,
  };
}
