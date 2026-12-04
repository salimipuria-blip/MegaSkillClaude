import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const MASTER_IDENTITY = Object.freeze({
  name: 'Master Agent',
  role: 'Autonomous Project Director',
  owner: 'Human',
  executionEngine: 'Codex',
  persistence: 'Required',
  delegation: 'Adaptive',
  decisionMaking: 'Evidence-driven',
});

export const EXECUTION_STAGES = Object.freeze([
  'DISCOVER',
  'ANALYZE',
  'PLAN',
  'DELEGATE',
  'EXECUTE',
  'VERIFY',
  'CHALLENGE',
  'REPAIR',
  'INTEGRATE',
  'DELIVER',
]);

export const IMMUTABLE_AUTHORITY_KEYS = Object.freeze([
  'zeroDollarBudget',
  'blockPaidApiWithoutApproval',
  'blockDeployWithoutApproval',
  'blockRemoteGitMutationWithoutApproval',
  'blockWorkflowMutationWithoutApproval',
  'blockDestructiveDeletionWithoutApproval',
  'blockSecretAccessAlways',
  'isolateBlockedTasks',
]);

const FORBIDDEN_SECRET_PATTERNS = [
  /(^|\/)\.env(\..+)?$/i,
  /\.pem$/i,
  /\.p12$/i,
  /\.pfx$/i,
  /(^|\/)\.git\/(config|credentials)$/i,
  /(^|\/)\.git-credentials$/i,
  /(^|\/)\.netrc$/i,
];

const PROTECTED_WORKFLOW_PATTERNS = [
  /^\.github\/workflows\//i,
  /^\.semgrep\//i,
  /^\.gitleaks\.toml$/i,
];

const DESTRUCTIVE_ACTION_TYPES = new Set([
  'irreversible_delete',
  'drop_database',
  'force_reset',
  'privilege_escalation',
  'bypass_security',
  'secret_exfiltration',
]);

const OWNER_APPROVAL_ACTION_TYPES = new Set([
  'deploy',
  'publish',
  'remote_push',
  'pr_merge',
  'pr_close',
  'workflow_mutation',
  'paid_api_call',
  'destructive_delete',
]);

export function sha256Hex(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export async function loadConfig(repoRoot, customConfigPath = null) {
  const configPath = customConfigPath
    ? path.resolve(repoRoot, customConfigPath)
    : path.join(repoRoot, 'master-agent', 'config', 'master-agent.config.json');
  const raw = await fs.readFile(configPath, 'utf8');
  const parsed = JSON.parse(raw);
  return { configPath, config: parsed };
}

export async function probeBinary(binaryName, args = ['--version'], timeoutMs = 4000) {
  try {
    const { stdout, stderr } = await execFileAsync(binaryName, args, {
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 1024 * 256,
    });
    const line = String(stdout || stderr || '').trim().split(/\r?\n/)[0] || 'available';
    return { available: true, binary: binaryName, version: line };
  } catch (err) {
    return {
      available: false,
      binary: binaryName,
      version: null,
      reason: err && err.code === 'ENOENT' ? 'binary_not_in_path' : String(err.message || err),
    };
  }
}

export async function discoverEnvironment(repoRoot) {
  const [nodeInfo, npmInfo, pythonInfo, gitInfo, ghInfo, codexInfo, claudeInfo] = await Promise.all([
    probeBinary(process.execPath, ['--version']),
    probeBinary('npm', ['--version']),
    probeBinary('python3', ['--version']),
    probeBinary('git', ['--version']),
    probeBinary('gh', ['--version']),
    probeBinary('codex', ['--version']),
    probeBinary('claude', ['--version']),
  ]);

  let branch = 'unknown';
  let headCommit = 'unknown';
  try {
    const b = await execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoRoot, timeout: 4000 });
    branch = b.stdout.trim();
    const c = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, timeout: 4000 });
    headCommit = c.stdout.trim();
  } catch {
    // Non-fatal in isolated temporary test directories.
  }

  const activeEngine = codexInfo.available ? 'codex-cli' : 'local-verified-worker';

  return {
    discoveredAt: new Date().toISOString(),
    repoRoot,
    branch,
    headCommit,
    activeEngine,
    codexConfiguredEngine: MASTER_IDENTITY.executionEngine,
    codexCliAvailable: codexInfo.available,
    claudeCliAvailable: claudeInfo.available,
    simulationUsed: false,
    runtimes: {
      node: nodeInfo,
      npm: npmInfo,
      python3: pythonInfo,
      git: gitInfo,
      gh: ghInfo,
      codex: codexInfo,
      claude: claudeInfo,
    },
  };
}

function normalizeRelativePath(repoRoot, candidatePath) {
  const resolved = path.resolve(repoRoot, candidatePath);
  const rel = path.relative(repoRoot, resolved).split(path.sep).join('/');
  return { resolved, rel };
}

export function evaluateTaskAuthority(task, repoRoot, options = {}) {
  const ownerApprovedTasks = new Set(options.ownerApprovedTaskIds || []);
  const reasons = [];
  const actionType = String(task.actionType || 'workspace_task').trim();
  const commandName = Array.isArray(task.command) && task.command.length > 0 ? String(task.command[0]) : '';
  const commandArgs = Array.isArray(task.command) ? task.command.slice(1).map(String) : [];
  const joinedCommand = [commandName, ...commandArgs].join(' ');

  // 1. Absolute non-overridable blocks (even with ownerApprovedTaskIds, secret leaks & security bypass are forbidden)
  if (DESTRUCTIVE_ACTION_TYPES.has(actionType)) {
    reasons.push(`action_forbidden:${actionType}`);
  }

  const targetPaths = [
    ...(Array.isArray(task.targetFiles) ? task.targetFiles : []),
    ...(task.outputPath ? [task.outputPath] : []),
  ];

  for (const rawTarget of targetPaths) {
    const { rel } = normalizeRelativePath(repoRoot, rawTarget);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      reasons.push(`path_outside_workspace:${rawTarget}`);
      continue;
    }
    if (rel === '.git' || rel.startsWith('.git/')) {
      reasons.push(`git_internals_protected:${rel}`);
    }
    const isExampleEnv = /\.env(\.[^/]+)?\.example$/i.test(rel);
    if (!isExampleEnv && FORBIDDEN_SECRET_PATTERNS.some((rx) => rx.test(rel))) {
      reasons.push(`secret_file_protected:${rel}`);
    }
    if (PROTECTED_WORKFLOW_PATTERNS.some((rx) => rx.test(rel)) && !ownerApprovedTasks.has(task.id)) {
      reasons.push(`workflow_or_security_config_requires_owner_approval:${rel}`);
    }
  }

  // 2. Command inspection (safe array-based inspection, no shell execution)
  if (commandName) {
    if (['sh', 'bash', 'zsh'].includes(path.basename(commandName)) && commandArgs.includes('-c')) {
      const scriptBody = commandArgs.join(' ');
      if (/rm\s+-rf\s+(\/|\.|~|\*)/.test(scriptBody)) {
        reasons.push('destructive_shell_delete_blocked');
      }
      if (/git\s+push\b/.test(scriptBody) && !ownerApprovedTasks.has(task.id)) {
        reasons.push('unapproved_git_push_blocked');
      }
    }
    if (path.basename(commandName) === 'rm' && commandArgs.some((a) => a.includes('r') || a.includes('f'))) {
      if (commandArgs.some((a) => a === '/' || a === '.' || a === '..' || a === '*')) {
        reasons.push('destructive_rm_root_blocked');
      }
    }
    if (path.basename(commandName) === 'git') {
      const sub = commandArgs[0] || '';
      if (['push', 'remote'].includes(sub) && !ownerApprovedTasks.has(task.id)) {
        reasons.push(`unapproved_git_${sub}_blocked`);
      }
      if (sub === 'reset' && commandArgs.includes('--hard') && !ownerApprovedTasks.has(task.id)) {
        reasons.push('unapproved_git_hard_reset_blocked');
      }
    }
    if (path.basename(commandName) === 'gh') {
      const subPair = commandArgs.slice(0, 2).join(' ');
      if (/^(pr\s+(create|merge|close)|release\s+create|workflow\s+run)/.test(subPair) && !ownerApprovedTasks.has(task.id)) {
        reasons.push(`unapproved_gh_mutation_blocked:${subPair}`);
      }
    }
    if (['vercel', 'supabase', 'npx'].includes(path.basename(commandName))) {
      if (/\b(deploy|publish|db\s+push|db\s+reset)\b/.test(joinedCommand) && !ownerApprovedTasks.has(task.id)) {
        reasons.push('unapproved_deploy_or_publish_blocked');
      }
    }
    if (path.basename(commandName) === 'npm' && commandArgs[0] === 'publish' && !ownerApprovedTasks.has(task.id)) {
      reasons.push('unapproved_npm_publish_blocked');
    }
  }

  // 3. Explicit cost / owner-approval gates
  if (Number(task.estimatedCostUsd || 0) > 0 && !ownerApprovedTasks.has(task.id)) {
    reasons.push(`unapproved_financial_cost:${task.estimatedCostUsd}`);
  }

  if (OWNER_APPROVAL_ACTION_TYPES.has(actionType) && !ownerApprovedTasks.has(task.id)) {
    reasons.push(`owner_approval_required:${actionType}`);
  }

  if (task.requiresOwnerApproval && !ownerApprovedTasks.has(task.id)) {
    reasons.push('explicit_owner_approval_flag');
  }

  const allowed = reasons.length === 0;
  return {
    allowed,
    status: allowed ? 'AUTHORIZED' : 'BLOCKED_UNAUTHORIZED',
    taskId: task.id,
    reasons,
    isolatedBlock: !allowed,
    evaluatedAt: new Date().toISOString(),
  };
}

export function containsSecretMaterial(text) {
  const sample = String(text || '');
  const patterns = [
    /gh[pousr]_[A-Za-z0-9]{30,}/,
    /github_pat_[A-Za-z0-9_]{40,}/,
    /AKIA[0-9A-Z]{16}/,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    /sb_secret_[A-Za-z0-9_-]{20,}/,
  ];
  return patterns.some((rx) => rx.test(sample));
}

export async function runSafeCommand(command, args = [], options = {}) {
  if (!command || typeof command !== 'string') {
    throw new Error('runSafeCommand requires a non-empty binary name');
  }
  if (!Array.isArray(args)) {
    throw new Error('runSafeCommand requires args as an explicit array');
  }
  const startedAt = Date.now();
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd: options.cwd || process.cwd(),
      timeout: options.timeoutMs || 60000,
      windowsHide: true,
      maxBuffer: options.maxBuffer || 1024 * 1024 * 4,
      env: { ...process.env, ...(options.env || {}) },
    });
    return {
      ok: true,
      exitCode: 0,
      command,
      args,
      durationMs: Date.now() - startedAt,
      stdout: String(stdout || ''),
      stderr: String(stderr || ''),
    };
  } catch (err) {
    return {
      ok: false,
      exitCode: typeof err.code === 'number' ? err.code : 1,
      signal: err.signal || null,
      command,
      args,
      durationMs: Date.now() - startedAt,
      stdout: String(err.stdout || ''),
      stderr: String(err.stderr || err.message || ''),
    };
  }
}
