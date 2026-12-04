import fs from 'node:fs/promises';
import path from 'node:path';
import { MASTER_IDENTITY, sha256Hex } from './policy.mjs';

export function resolveStatePaths(repoRoot, customStateDir = null, customReportsDir = null) {
  const stateDir = customStateDir
    ? path.resolve(repoRoot, customStateDir)
    : path.join(repoRoot, 'master-agent', 'state');
  const reportsDir = customReportsDir
    ? path.resolve(repoRoot, customReportsDir)
    : path.join(repoRoot, 'master-agent', 'reports');
  const runtimeDir = path.join(stateDir, 'runtime');
  return {
    stateDir,
    reportsDir,
    runtimeDir,
    locksDir: path.join(runtimeDir, 'locks'),
    checkpointsDir: path.join(stateDir, 'checkpoints'),
    revisionsDir: path.join(stateDir, 'policy-revisions'),
    stateFile: path.join(stateDir, 'director-state.json'),
    controlFile: path.join(stateDir, 'control.json'),
    ledgerFile: path.join(stateDir, 'ledger.jsonl'),
    metricsFile: path.join(stateDir, 'agent-metrics.json'),
  };
}

export async function ensureStateDirectories(paths) {
  await Promise.all([
    fs.mkdir(paths.stateDir, { recursive: true }),
    fs.mkdir(paths.reportsDir, { recursive: true }),
    fs.mkdir(paths.runtimeDir, { recursive: true }),
    fs.mkdir(paths.locksDir, { recursive: true }),
    fs.mkdir(paths.checkpointsDir, { recursive: true }),
    fs.mkdir(paths.revisionsDir, { recursive: true }),
  ]);
}

export async function atomicWriteJson(filePath, payload) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const serialized = `${JSON.stringify(payload, null, 2)}\n`;
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  await fs.writeFile(tmpPath, serialized, 'utf8');
  await fs.rename(tmpPath, filePath);
  return sha256Hex(serialized);
}

export async function readJsonIfExists(filePath, fallback = null) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return fallback;
    }
    throw err;
  }
}

export function createInitialDirectorState(repoRoot) {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    identity: MASTER_IDENTITY,
    repoRoot,
    status: 'IDLE',
    activeRunId: null,
    currentGoal: null,
    currentStage: null,
    stageHistory: [],
    decisionForecast: null,
    tasks: [],
    blockedTasks: [],
    activeSpecialists: [],
    terminatedSpecialists: [],
    provenFacts: [],
    claimedFacts: [],
    openRisks: [],
    lastCheckpointId: null,
    lastReportPath: null,
    lastPeriodicAuditAt: null,
    policyRevision: 'rev-000-baseline',
    createdAt: now,
    updatedAt: now,
  };
}

export async function loadDirectorState(paths, repoRoot) {
  await ensureStateDirectories(paths);
  const existing = await readJsonIfExists(paths.stateFile, null);
  if (existing) {
    return existing;
  }
  const initial = createInitialDirectorState(repoRoot);
  await atomicWriteJson(paths.stateFile, initial);
  return initial;
}

export async function saveDirectorState(paths, state) {
  state.updatedAt = new Date().toISOString();
  const digest = await atomicWriteJson(paths.stateFile, state);
  return { stateFile: paths.stateFile, digest };
}

export async function appendLedgerEvent(paths, event) {
  await fs.mkdir(path.dirname(paths.ledgerFile), { recursive: true });
  const record = {
    timestamp: new Date().toISOString(),
    ...event,
  };
  await fs.appendFile(paths.ledgerFile, `${JSON.stringify(record)}\n`, 'utf8');
  return record;
}

export async function readLedgerTail(paths, limit = 50) {
  try {
    const raw = await fs.readFile(paths.ledgerFile, 'utf8');
    const lines = raw.trim().split(/\r?\n/).filter(Boolean);
    return lines.slice(-limit).map((line) => JSON.parse(line));
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return [];
    }
    throw err;
  }
}

export async function saveCheckpoint(paths, state, label = 'stage-checkpoint') {
  await ensureStateDirectories(paths);
  const checkpointId = `ckpt-${Date.now()}-${sha256Hex(`${state.activeRunId || 'idle'}:${label}:${state.updatedAt}`).slice(0, 10)}`;
  const snapshot = {
    checkpointId,
    label,
    createdAt: new Date().toISOString(),
    runId: state.activeRunId,
    goal: state.currentGoal,
    status: state.status,
    stage: state.currentStage,
    policyRevision: state.policyRevision,
    provenFacts: state.provenFacts,
    claimedFacts: state.claimedFacts,
    tasks: state.tasks,
    blockedTasks: state.blockedTasks,
    decisionForecast: state.decisionForecast,
    openRisks: state.openRisks,
  };
  const checkpointPath = path.join(paths.checkpointsDir, `${checkpointId}.json`);
  const digest = await atomicWriteJson(checkpointPath, snapshot);
  state.lastCheckpointId = checkpointId;
  await saveDirectorState(paths, state);
  await appendLedgerEvent(paths, {
    type: 'CHECKPOINT_SAVED',
    checkpointId,
    label,
    stage: state.currentStage,
    digest,
  });
  return { checkpointId, checkpointPath, digest };
}

export async function loadCheckpointForRecovery(paths, checkpointId = null) {
  const state = await readJsonIfExists(paths.stateFile, null);
  const targetId = checkpointId || (state && state.lastCheckpointId);
  if (!targetId) {
    return { state, checkpoint: null };
  }
  const checkpointPath = path.join(paths.checkpointsDir, `${targetId}.json`);
  const checkpoint = await readJsonIfExists(checkpointPath, null);
  return { state, checkpoint };
}

export async function getControlSignal(paths) {
  const control = await readJsonIfExists(paths.controlFile, null);
  return control || { mode: 'RUNNING', reason: null, updatedAt: null };
}

export async function setControlSignal(paths, mode, reason = null) {
  if (!['RUNNING', 'PAUSED', 'STOPPED'].includes(mode)) {
    throw new Error(`Invalid control mode: ${mode}`);
  }
  const payload = {
    mode,
    reason: reason || null,
    updatedAt: new Date().toISOString(),
  };
  await atomicWriteJson(paths.controlFile, payload);
  await appendLedgerEvent(paths, {
    type: 'CONTROL_SIGNAL',
    mode,
    reason: payload.reason,
  });
  return payload;
}

export class FileLockManager {
  constructor(locksDir) {
    this.locksDir = locksDir;
    this.inMemoryLocks = new Map();
  }

  normalizeTargets(repoRoot, files = []) {
    const unique = new Set();
    for (const file of files) {
      const resolved = path.resolve(repoRoot, file);
      unique.add(resolved);
    }
    return [...unique].sort();
  }

  async acquireLocks(ownerTaskId, repoRoot, files = []) {
    await fs.mkdir(this.locksDir, { recursive: true });
    const targets = this.normalizeTargets(repoRoot, files);
    const acquired = [];

    try {
      for (const target of targets) {
        if (this.inMemoryLocks.has(target) && this.inMemoryLocks.get(target) !== ownerTaskId) {
          throw new Error(`LOCK_CONFLICT:${target}:held_by_${this.inMemoryLocks.get(target)}`);
        }
        const lockKey = sha256Hex(target).slice(0, 24);
        const lockFile = path.join(this.locksDir, `${lockKey}.lock.json`);
        const handle = await fs.open(lockFile, 'wx');
        await handle.writeFile(
          `${JSON.stringify({ ownerTaskId, target, pid: process.pid, acquiredAt: new Date().toISOString() }, null, 2)}\n`,
          'utf8',
        );
        await handle.close();
        this.inMemoryLocks.set(target, ownerTaskId);
        acquired.push({ target, lockFile });
      }
      return { ok: true, acquired };
    } catch (err) {
      for (const item of acquired) {
        this.inMemoryLocks.delete(item.target);
        await fs.unlink(item.lockFile).catch(() => {});
      }
      return {
        ok: false,
        reason: String(err.message || err),
        acquired: [],
      };
    }
  }

  async releaseLocks(ownerTaskId, acquired = []) {
    for (const item of acquired) {
      if (this.inMemoryLocks.get(item.target) === ownerTaskId) {
        this.inMemoryLocks.delete(item.target);
      }
      await fs.unlink(item.lockFile).catch(() => {});
    }
  }
}

export function recordClaimedFact(state, claim) {
  const entry = {
    id: `claim-${sha256Hex(`${claim.taskId || 'global'}:${claim.statement}`).slice(0, 12)}`,
    taskId: claim.taskId || null,
    specialist: claim.specialist || null,
    statement: claim.statement,
    status: 'CLAIMED_UNVERIFIED',
    recordedAt: new Date().toISOString(),
  };
  state.claimedFacts.push(entry);
  return entry;
}

export function promoteToProvenFact(state, proof) {
  const entry = {
    id: `proof-${sha256Hex(`${proof.taskId || 'global'}:${proof.statement}:${proof.evidence}`).slice(0, 12)}`,
    taskId: proof.taskId || null,
    verifiedBy: proof.verifiedBy || 'Independent Auditor',
    statement: proof.statement,
    evidence: proof.evidence,
    status: 'PROVEN',
    verifiedAt: new Date().toISOString(),
  };
  state.provenFacts.push(entry);
  state.claimedFacts = state.claimedFacts.filter(
    (c) => !(c.taskId === entry.taskId && c.statement === entry.statement),
  );
  return entry;
}
