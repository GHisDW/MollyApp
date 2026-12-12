import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { WorkspaceInspection } from '@molly/shared';

const execFileAsync = promisify(execFile);

export function resolveSafeWorkspacePath(workspaceRoot: string, targetPath: string): string {
  const resolvedRoot = path.resolve(workspaceRoot);
  const resolvedTarget = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : path.resolve(resolvedRoot, targetPath);

  const normalizedRoot = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  const normalizedTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;

  if (normalizedTarget !== normalizedRoot && !normalizedTarget.startsWith(normalizedRoot + path.sep)) {
    throw new Error(`Security boundary violation: path "${targetPath}" escapes workspace root "${workspaceRoot}".`);
  }
  return resolvedTarget;
}

export async function listDirectoryEntries(
  dirPath: string,
  workspaceRoot?: string,
): Promise<Array<{ name: string; path: string; type: 'file' | 'directory' }>> {
  const safeDir = workspaceRoot ? resolveSafeWorkspacePath(workspaceRoot, dirPath) : path.resolve(dirPath);
  const entries = await fs.readdir(safeDir, { withFileTypes: true });
  return entries
    .filter((e) => e.name !== 'node_modules' && e.name !== '.git')
    .map((e) => ({
      name: e.name,
      path: path.join(safeDir, e.name),
      type: e.isDirectory() ? ('directory' as const) : ('file' as const),
    }))
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export async function readSafeFile(filePath: string, workspaceRoot: string): Promise<string> {
  const safePath = resolveSafeWorkspacePath(workspaceRoot, filePath);
  return fs.readFile(safePath, 'utf8');
}

export async function writeSafeFile(filePath: string, content: string, workspaceRoot: string): Promise<void> {
  const safePath = resolveSafeWorkspacePath(workspaceRoot, filePath);
  await fs.mkdir(path.dirname(safePath), { recursive: true });
  await fs.writeFile(safePath, content, 'utf8');
}

export async function searchWorkspaceFiles(
  workspaceRoot: string,
  query: string,
  maxResults = 50,
): Promise<Array<{ file: string; line: number; text: string }>> {
  const results: Array<{ file: string; line: number; text: string }> = [];
  const root = path.resolve(workspaceRoot);
  const lowerQuery = query.toLowerCase();

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 6 || results.length >= maxResults) return;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (results.length >= maxResults) break;
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist' || entry.name === 'out') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (entry.isFile()) {
        const stat = await fs.stat(full).catch(() => null);
        if (!stat || stat.size > 512 * 1024) continue;
        const content = await fs.readFile(full, 'utf8').catch(() => null);
        if (!content || content.includes('\u0000')) continue;
        const lines = content.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i]!.toLowerCase().includes(lowerQuery)) {
            results.push({
              file: path.relative(root, full),
              line: i + 1,
              text: lines[i]!.trim().slice(0, 200),
            });
            if (results.length >= maxResults) break;
          }
        }
      }
    }
  }

  await walk(root, 0);
  return results;
}

export async function inspectWorkspace(workspacePath: string): Promise<WorkspaceInspection> {
  const root = path.resolve(workspacePath);
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  const names = new Set(entries.map((e) => e.name));

  const languages = new Set<string>();
  const frameworks = new Set<string>();
  const configFiles: string[] = [];
  const testFiles: string[] = [];

  let packageManager: string | null = null;
  let testCommand: string | null = null;
  let buildCommand: string | null = null;
  let devCommand: string | null = null;

  if (names.has('pnpm-lock.yaml') || names.has('pnpm-workspace.yaml')) packageManager = 'pnpm';
  else if (names.has('yarn.lock')) packageManager = 'yarn';
  else if (names.has('package-lock.json')) packageManager = 'npm';
  else if (names.has('bun.lockb')) packageManager = 'bun';

  if (names.has('package.json')) {
    configFiles.push('package.json');
    languages.add('JavaScript');
    try {
      const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')) as {
        scripts?: Record<string, string>;
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
      if (allDeps.typescript || names.has('tsconfig.json')) languages.add('TypeScript');
      if (allDeps.react) frameworks.add('React');
      if (allDeps.electron) frameworks.add('Electron');
      if (allDeps.vite) frameworks.add('Vite');
      if (allDeps.next) frameworks.add('Next.js');
      if (allDeps.vitest) frameworks.add('Vitest');
      if (allDeps['@playwright/test'] || allDeps.playwright) frameworks.add('Playwright');

      const pm = packageManager || 'npm';
      if (pkg.scripts?.test) testCommand = `${pm} test`;
      if (pkg.scripts?.build) buildCommand = `${pm} run build`;
      if (pkg.scripts?.dev) devCommand = `${pm} run dev`;
    } catch {
      // ignore invalid package.json
    }
  }

  for (const cfg of ['tsconfig.json', 'vite.config.ts', 'vitest.config.ts', 'Cargo.toml', 'pyproject.toml', 'go.mod']) {
    if (names.has(cfg)) configFiles.push(cfg);
  }
  if (names.has('Cargo.toml')) {
    languages.add('Rust');
    packageManager ??= 'cargo';
    testCommand ??= 'cargo test';
    buildCommand ??= 'cargo build';
  }
  if (names.has('pyproject.toml') || names.has('requirements.txt')) {
    languages.add('Python');
    testCommand ??= 'pytest';
  }
  if (names.has('go.mod')) {
    languages.add('Go');
    testCommand ??= 'go test ./...';
    buildCommand ??= 'go build ./...';
  }

  let fileCount = 0;
  async function scanFiles(dir: string, depth: number): Promise<void> {
    if (depth > 4) return;
    const list = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const item of list) {
      if (item.name === 'node_modules' || item.name === '.git' || item.name === 'dist' || item.name === 'out') continue;
      const full = path.join(dir, item.name);
      if (item.isDirectory()) {
        await scanFiles(full, depth + 1);
      } else {
        fileCount += 1;
        if (/\.(test|spec)\.(ts|tsx|js|jsx|py)$/.test(item.name)) {
          testFiles.push(path.relative(root, full));
        }
        if (/\.ts$|\.tsx$/.test(item.name)) languages.add('TypeScript');
        if (/\.py$/.test(item.name)) languages.add('Python');
      }
    }
  }
  await scanFiles(root, 0);

  const hasGit = names.has('.git');
  let gitBranch: string | null = null;
  let gitDirtyCount = 0;
  if (hasGit) {
    try {
      const branchOut = await execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root });
      gitBranch = branchOut.stdout.trim() || null;
      const statusOut = await execFileAsync('git', ['status', '--porcelain'], { cwd: root });
      gitDirtyCount = statusOut.stdout.split(/\r?\n/).filter(Boolean).length;
    } catch {
      // git may have no commits yet
    }
  }

  return {
    path: root,
    name: path.basename(root),
    languages: Array.from(languages),
    frameworks: Array.from(frameworks),
    packageManager,
    configFiles,
    testFiles: testFiles.slice(0, 50),
    testCommand,
    buildCommand,
    devCommand,
    hasGit,
    gitBranch,
    gitDirtyCount,
    fileCount,
    topLevelEntries: entries
      .filter((e) => e.name !== 'node_modules' && e.name !== '.git')
      .map((e) => ({ name: e.name, type: e.isDirectory() ? ('directory' as const) : ('file' as const) })),
  };
}

export async function getGitStatus(workspacePath: string): Promise<{
  isRepo: boolean;
  branch: string | null;
  files: Array<{ path: string; status: string }>;
  diffSummary: string;
}> {
  const root = path.resolve(workspacePath);
  try {
    await fs.access(path.join(root, '.git'));
  } catch {
    return { isRepo: false, branch: null, files: [], diffSummary: 'Not a Git repository.' };
  }

  let branch: string | null = null;
  try {
    const b = await execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root });
    branch = b.stdout.trim() || null;
  } catch {
    branch = null;
  }

  const st = await execFileAsync('git', ['status', '--porcelain'], { cwd: root }).catch(() => ({ stdout: '' }));
  const files = st.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => ({
      status: line.slice(0, 2).trim(),
      path: line.slice(3).trim(),
    }));

  const diff = await execFileAsync('git', ['diff', '--stat'], { cwd: root }).catch(() => ({ stdout: '' }));
  return {
    isRepo: true,
    branch,
    files,
    diffSummary: diff.stdout.trim() || 'No unstaged diff.',
  };
}

export async function createGitCheckpoint(workspacePath: string, label: string): Promise<{ id: string; message: string }> {
  const root = path.resolve(workspacePath);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const id = `molly-checkpoint-${stamp}`;

  const status = await getGitStatus(root);
  if (!status.isRepo) {
    // Fallback: record file manifest in .molly/checkpoints/
    const cpDir = path.join(root, '.molly', 'checkpoints');
    await fs.mkdir(cpDir, { recursive: true });
    await fs.writeFile(
      path.join(cpDir, `${id}.json`),
      JSON.stringify({ id, label, createdAt: new Date().toISOString(), note: 'Non-git workspace checkpoint metadata' }, null, 2),
      'utf8',
    );
    return { id, message: `Created non-Git checkpoint metadata ${id}.` };
  }

  // Use git stash create so working tree is NEVER modified or committed!
  const stashRes = await execFileAsync('git', ['stash', 'create', `molly: ${label}`], { cwd: root }).catch(() => ({ stdout: '' }));
  const commitHash = stashRes.stdout.trim();
  if (commitHash) {
    await execFileAsync('git', ['update-ref', `refs/molly-checkpoints/${id}`, commitHash], { cwd: root }).catch(() => {});
    return { id, message: `Git checkpoint ${id} saved at ref ${commitHash.slice(0, 8)} (working tree untouched).` };
  }

  return { id, message: `Working tree clean; recorded checkpoint ${id} on branch ${status.branch ?? 'HEAD'}.` };
}
