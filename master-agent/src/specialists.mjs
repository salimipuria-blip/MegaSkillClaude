import fs from 'node:fs/promises';
import path from 'node:path';
import { containsSecretMaterial, runSafeCommand, sha256Hex } from './policy.mjs';

export const SPECIALIST_ROSTER = Object.freeze({
  Architect: {
    id: 'specialist-architect',
    role: 'Architect',
    domains: ['architecture', 'boundaries', 'contracts', 'monorepo'],
  },
  Research: {
    id: 'specialist-research',
    role: 'Research',
    domains: ['inventory', 'discovery', 'documentation', 'skills'],
  },
  Planning: {
    id: 'specialist-planning',
    role: 'Planning',
    domains: ['dag', 'scheduling', 'risk', 'milestones'],
  },
  Frontend: {
    id: 'specialist-frontend',
    role: 'Frontend',
    domains: ['ui', 'pwa', 'mobile', 'html', 'css', 'design-system'],
  },
  Backend: {
    id: 'specialist-backend',
    role: 'Backend',
    domains: ['api', 'cli', 'node', 'python', 'worker', 'orchestration'],
  },
  Database: {
    id: 'specialist-database',
    role: 'Database',
    domains: ['state', 'schema', 'ledger', 'sql', 'storage'],
  },
  Debugging: {
    id: 'specialist-debugging',
    role: 'Debugging',
    domains: ['bugfix', 'repair', 'root-cause', 'regression'],
  },
  Security: {
    id: 'specialist-security',
    role: 'Security',
    domains: ['secrets', 'permissions', 'semgrep', 'hardening', 'audit-contract'],
  },
  Testing: {
    id: 'specialist-testing',
    role: 'Testing',
    domains: ['unit-test', 'integration-test', 'doctor', 'verification'],
  },
  Performance: {
    id: 'specialist-performance',
    role: 'Performance',
    domains: ['latency', 'bundle-budget', 'memory', 'parallelism'],
  },
  'Independent Auditor': {
    id: 'auditor-independent',
    role: 'Independent Auditor',
    domains: ['independent-audit', 'three-stage-gate', 'acceptance'],
  },
  Integration: {
    id: 'specialist-integration',
    role: 'Integration',
    domains: ['merge', 'handoff', 'packaging', 'report'],
  },
});

export function selectSpecialistRole(task) {
  if (task.specialist && SPECIALIST_ROSTER[task.specialist]) {
    return task.specialist;
  }
  const text = `${task.title || ''} ${task.description || ''} ${task.kind || ''}`.toLowerCase();
  if (/security|secret|semgrep|token|permission|audit-contract/.test(text)) return 'Security';
  if (/bug|fix|repair|broken|defect/.test(text)) return 'Debugging';
  if (/test|verify|doctor|unittest|assert/.test(text)) return 'Testing';
  if (/ui|mobile|pwa|css|frontend|html/.test(text)) return 'Frontend';
  if (/db|schema|ledger|sql|state|checkpoint/.test(text)) return 'Database';
  if (/perf|budget|latency|gzip|speed/.test(text)) return 'Performance';
  if (/integrat|merge|bundle|deliver|summary/.test(text)) return 'Integration';
  if (/plan|schedule|roadmap/.test(text)) return 'Planning';
  if (/architect|structure|boundary|contract/.test(text)) return 'Architect';
  if (/research|scan|inventory|discover|index/.test(text)) return 'Research';
  return 'Backend';
}

export class SpecialistPool {
  constructor(options = {}) {
    this.maxRecursionDepth = options.maxRecursionDepth ?? 2;
    this.minimumQualityScore = options.minimumQualityScore ?? 70;
    this.activeAgents = new Map();
    this.terminatedAgents = [];
  }

  spawnSpecialist(roleName, taskId, recursionDepth = 0) {
    if (recursionDepth > this.maxRecursionDepth) {
      throw new Error(
        `RECURSION_LIMIT_EXCEEDED: depth ${recursionDepth} exceeds maxRecursionDepth ${this.maxRecursionDepth}`,
      );
    }
    const spec = SPECIALIST_ROSTER[roleName];
    if (!spec) {
      throw new Error(`UNKNOWN_SPECIALIST_ROLE:${roleName}`);
    }
    const instanceId = `${spec.id}-${sha256Hex(`${taskId}:${Date.now()}:${Math.random()}`).slice(0, 8)}`;
    const record = {
      instanceId,
      executorId: spec.id,
      role: spec.role,
      taskId,
      recursionDepth,
      status: 'ACTIVE',
      spawnedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };
    this.activeAgents.set(instanceId, record);
    return record;
  }

  terminateSpecialist(instanceId, reason = 'task_completed_idle_cleanup') {
    const agent = this.activeAgents.get(instanceId);
    if (!agent) return null;
    this.activeAgents.delete(instanceId);
    const closed = {
      ...agent,
      status: 'TERMINATED',
      terminationReason: reason,
      terminatedAt: new Date().toISOString(),
    };
    this.terminatedAgents.push(closed);
    return closed;
  }

  terminateAllIdle(reason = 'stage_idle_sweep') {
    const closed = [];
    for (const id of [...this.activeAgents.keys()]) {
      const item = this.terminateSpecialist(id, reason);
      if (item) closed.push(item);
    }
    return closed;
  }

  evaluateOutputQuality(result) {
    const issues = [];
    let score = 100;

    if (!result || typeof result !== 'object') {
      return { accepted: false, score: 0, issues: ['missing_result_object'] };
    }
    if (!result.ok) {
      score -= 50;
      issues.push('execution_returned_non_ok');
    }
    if (!result.summary || String(result.summary).trim().length < 12) {
      score -= 35;
      issues.push('weak_or_empty_summary');
    }
    if (!Array.isArray(result.evidence) || result.evidence.length === 0) {
      score -= 35;
      issues.push('missing_verifiable_evidence');
    }
    if (containsSecretMaterial(JSON.stringify(result))) {
      score = 0;
      issues.push('secret_material_detected_in_output');
    }

    const boundedScore = Math.max(0, score);
    return {
      accepted: boundedScore >= this.minimumQualityScore && issues.length === 0,
      score: boundedScore,
      issues,
    };
  }
}

export async function captureFileSnapshots(repoRoot, relativeFiles = []) {
  const snapshots = new Map();
  for (const relPath of relativeFiles) {
    const fullPath = path.resolve(repoRoot, relPath);
    try {
      const content = await fs.readFile(fullPath);
      snapshots.set(fullPath, { existed: true, content, relPath });
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        snapshots.set(fullPath, { existed: false, content: null, relPath });
      } else {
        throw err;
      }
    }
  }
  return snapshots;
}

export async function restoreFileSnapshots(snapshots) {
  const restored = [];
  for (const [fullPath, entry] of snapshots.entries()) {
    if (entry.existed) {
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, entry.content);
      restored.push({ path: entry.relPath, action: 'restored_previous_bytes' });
    } else {
      await fs.unlink(fullPath).catch(() => {});
      restored.push({ path: entry.relPath, action: 'removed_unverified_new_file' });
    }
  }
  return restored;
}

export async function executeSpecialistTask(task, context) {
  const { repoRoot, environment } = context;
  const startedAt = Date.now();

  // Handler 1: Custom deterministic JS worker function (used in programmatic tasks & tests)
  if (typeof task.workerFn === 'function') {
    const out = await task.workerFn({ task, repoRoot, environment });
    return {
      ok: Boolean(out && out.ok !== false),
      engineUsed: environment.activeEngine || 'local-verified-worker',
      durationMs: Date.now() - startedAt,
      summary: out?.summary || `Executed worker function for ${task.id}`,
      artifacts: out?.artifacts || [],
      evidence: out?.evidence || [`workerFn:${task.id}`],
      metrics: out?.metrics || {},
      rawOutput: out?.rawOutput || '',
    };
  }

  // Handler 2: Built-in repository analysis / probe task kinds
  if (task.kind === 'repo_inventory_scan') {
    const entries = await fs.readdir(repoRoot, { withFileTypes: true });
    const directories = entries
      .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
      .map((d) => d.name)
      .sort();
    const payload = {
      scannedAt: new Date().toISOString(),
      taskId: task.id,
      topLevelDirectories: directories,
      directoryCount: directories.length,
    };
    const artifacts = [];
    if (task.outputPath) {
      const outAbs = path.resolve(repoRoot, task.outputPath);
      await fs.mkdir(path.dirname(outAbs), { recursive: true });
      await fs.writeFile(outAbs, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
      artifacts.push(task.outputPath);
    }
    return {
      ok: true,
      engineUsed: environment.activeEngine || 'local-verified-worker',
      durationMs: Date.now() - startedAt,
      summary: `Scanned repository root and verified ${directories.length} top-level project directories.`,
      artifacts,
      evidence: [`top_level_dirs=${directories.length}`, ...artifacts],
      metrics: { directoryCount: directories.length },
      data: payload,
    };
  }

  if (task.kind === 'write_json_artifact') {
    if (!task.outputPath) {
      return {
        ok: false,
        engineUsed: environment.activeEngine || 'local-verified-worker',
        durationMs: Date.now() - startedAt,
        summary: 'Missing outputPath for write_json_artifact',
        artifacts: [],
        evidence: [],
      };
    }
    const outAbs = path.resolve(repoRoot, task.outputPath);
    await fs.mkdir(path.dirname(outAbs), { recursive: true });
    const content = `${JSON.stringify(task.payload || {}, null, 2)}\n`;
    await fs.writeFile(outAbs, content, 'utf8');
    return {
      ok: true,
      engineUsed: environment.activeEngine || 'local-verified-worker',
      durationMs: Date.now() - startedAt,
      summary: task.summary || `Wrote verified JSON artifact to ${task.outputPath}`,
      artifacts: [task.outputPath],
      evidence: [`artifact:${task.outputPath}`, `sha256:${sha256Hex(content).slice(0, 16)}`],
    };
  }

  if (task.kind === 'write_text_file') {
    const outAbs = path.resolve(repoRoot, task.outputPath);
    await fs.mkdir(path.dirname(outAbs), { recursive: true });
    const text = String(task.content ?? '');
    await fs.writeFile(outAbs, text, 'utf8');
    return {
      ok: true,
      engineUsed: environment.activeEngine || 'local-verified-worker',
      durationMs: Date.now() - startedAt,
      summary: task.summary || `Wrote file ${task.outputPath} (${Buffer.byteLength(text)} bytes).`,
      artifacts: [task.outputPath],
      evidence: [`file:${task.outputPath}`, `sha256:${sha256Hex(text).slice(0, 16)}`],
    };
  }

  // Handler 3: Explicit safe command execution (execFile with shell:false)
  if (Array.isArray(task.command) && task.command.length > 0) {
    const [bin, ...args] = task.command;
    const cmdRes = await runSafeCommand(bin, args, {
      cwd: task.cwd ? path.resolve(repoRoot, task.cwd) : repoRoot,
      timeoutMs: task.timeoutMs || 60000,
    });
    const artifacts = [];
    if (task.outputPath && cmdRes.ok) {
      const outAbs = path.resolve(repoRoot, task.outputPath);
      await fs.mkdir(path.dirname(outAbs), { recursive: true });
      const record = {
        taskId: task.id,
        executedAt: new Date().toISOString(),
        command: task.command,
        exitCode: cmdRes.exitCode,
        durationMs: cmdRes.durationMs,
        stdoutPreview: cmdRes.stdout.slice(0, 4000),
      };
      await fs.writeFile(outAbs, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
      artifacts.push(task.outputPath);
    }
    return {
      ok: cmdRes.ok,
      engineUsed: environment.activeEngine || 'local-verified-worker',
      durationMs: cmdRes.durationMs,
      summary: cmdRes.ok
        ? `Command [${task.command.join(' ')}] exited 0 in ${cmdRes.durationMs}ms.`
        : `Command [${task.command.join(' ')}] failed with exit code ${cmdRes.exitCode}.`,
      artifacts,
      evidence: [
        `cmd:${task.command.join(' ')}`,
        `exit:${cmdRes.exitCode}`,
        ...artifacts,
      ],
      rawOutput: (cmdRes.stdout || cmdRes.stderr || '').slice(0, 4000),
    };
  }

  return {
    ok: false,
    engineUsed: environment.activeEngine || 'local-verified-worker',
    durationMs: Date.now() - startedAt,
    summary: `Unsupported task specification for ${task.id}`,
    artifacts: [],
    evidence: [],
  };
}

export async function attemptAutomaticRepair(task, failedVerification, context) {
  const { repoRoot } = context;

  // Custom programmatic repair handler (used for deterministic defect auto-repair or AST/text patching)
  if (typeof task.repairFn === 'function') {
    const repairResult = await task.repairFn({
      task,
      failedVerification,
      repoRoot,
    });
    return {
      repaired: Boolean(repairResult && repairResult.repaired !== false),
      reassignedTo: 'Debugging',
      summary: repairResult?.summary || `Debugging specialist repaired ${task.id}`,
      evidence: repairResult?.evidence || [`repair:${task.id}`],
    };
  }

  // Built-in declarative text replacement repair rule if task defines repairPatch
  if (task.repairPatch && task.repairPatch.filePath) {
    const targetAbs = path.resolve(repoRoot, task.repairPatch.filePath);
    const current = await fs.readFile(targetAbs, 'utf8');
    if (current.includes(task.repairPatch.find)) {
      const updated = current.replace(task.repairPatch.find, task.repairPatch.replace);
      await fs.writeFile(targetAbs, updated, 'utf8');
      return {
        repaired: true,
        reassignedTo: 'Debugging',
        summary: `Debugging specialist patched defect in ${task.repairPatch.filePath}.`,
        evidence: [
          `patched:${task.repairPatch.filePath}`,
          `sha256:${sha256Hex(updated).slice(0, 16)}`,
        ],
      };
    }
  }

  return {
    repaired: false,
    reassignedTo: 'Debugging',
    summary: `No automated repair patch succeeded for ${task.id}.`,
    evidence: [],
  };
}
