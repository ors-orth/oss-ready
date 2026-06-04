import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import type {
  PackageManager,
  Profile,
  ProfileOption,
  ProjectCommands,
  ProjectInfo,
  WorkflowFile,
} from './types.js';

/** Read a file and return its contents, or undefined when it does not exist. */
export function readFileSafe(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

export interface PackageJson {
  name?: string;
  description?: string;
  version?: string;
  license?: string;
  private?: boolean;
  bin?: unknown;
  main?: string;
  exports?: unknown;
  types?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  repository?: unknown;
  bugs?: unknown;
  homepage?: string;
  keywords?: string[];
}

export function readPackageJson(root: string): PackageJson | undefined {
  const raw = readFileSafe(join(root, 'package.json'));
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw) as PackageJson;
  } catch {
    return undefined;
  }
}

/**
 * Parse a tiny TOML subset: `key = "value"` pairs inside one `[section]`.
 * Good enough to read names and descriptions out of pyproject.toml / Cargo.toml
 * without pulling in a TOML dependency.
 */
export function parseTomlSection(contents: string, section: string): Record<string, string> {
  const result: Record<string, string> = {};
  let inSection = false;
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[')) {
      inSection = trimmed === `[${section}]`;
      continue;
    }
    if (!inSection || trimmed === '' || trimmed.startsWith('#')) continue;
    const match = /^([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"/.exec(trimmed);
    if (match) result[match[1]] = match[2];
  }
  return result;
}

/** Extract the first `# Title` heading from README contents. */
export function extractReadmeTitle(contents: string | undefined): string | undefined {
  if (contents === undefined) return undefined;
  const match = /^#\s+(.+)$/m.exec(contents);
  return match ? match[1].trim() : undefined;
}

function readWorkflows(root: string): ProjectInfo['github'] {
  const dir = join(root, '.github', 'workflows');
  if (!existsSync(dir)) {
    return { workflowsDirExists: false, workflows: [] };
  }
  const workflows: WorkflowFile[] = [];
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.yml') && !file.endsWith('.yaml')) continue;
    const contents = readFileSafe(join(dir, file));
    if (contents === undefined) continue;
    const nameMatch = /^name:\s*["']?(.+?)["']?\s*$/m.exec(contents);
    workflows.push({
      path: `.github/workflows/${file}`,
      name: nameMatch ? nameMatch[1] : undefined,
      contents,
    });
  }
  return { workflowsDirExists: true, workflows };
}

const WEB_FRAMEWORKS = ['react', 'next', 'vue', 'nuxt', 'svelte', 'astro', 'remix', 'solid-js', '@angular/core'];

function resolveProfile(input: {
  root: string;
  pkg?: PackageJson;
  isPython: boolean;
  isRust: boolean;
  override: ProfileOption;
}): Profile {
  const { root, pkg, isPython, isRust, override } = input;
  if (override !== 'auto') return override;
  if (existsSync(join(root, 'action.yml')) || existsSync(join(root, 'action.yaml'))) {
    return 'github-action';
  }
  if (pkg) {
    if (pkg.bin) return 'cli';
    const runtimeDeps = pkg.dependencies ?? {};
    if (WEB_FRAMEWORKS.some((dep) => runtimeDeps[dep] !== undefined)) return 'web-app';
    if (pkg.private !== true && (pkg.main || pkg.exports || pkg.types)) return 'library';
    return 'node';
  }
  if (isPython) return 'python';
  if (isRust) return 'rust';
  return 'generic';
}

function detectNodePackageManager(root: string): PackageManager {
  if (existsSync(join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(join(root, 'yarn.lock'))) return 'yarn';
  if (existsSync(join(root, 'bun.lockb')) || existsSync(join(root, 'bun.lock'))) return 'bun';
  return 'npm';
}

function isUsableScript(scripts: Record<string, string>, name: string): boolean {
  const value = scripts[name];
  return typeof value === 'string' && value.trim() !== '' && !value.includes('no test specified');
}

function detectNodeCommands(pm: PackageManager, pkg: PackageJson): ProjectCommands {
  const scripts = pkg.scripts ?? {};
  const run = (script: string): string => {
    if (pm === 'npm') return script === 'test' ? 'npm test' : `npm run ${script}`;
    if (pm === 'yarn') return `yarn ${script}`;
    return `${pm} run ${script}`;
  };
  const commands: ProjectCommands = {
    install: pm === 'npm' ? 'npm install' : `${pm} install`,
  };
  for (const script of ['lint', 'test', 'build', 'typecheck'] as const) {
    if (isUsableScript(scripts, script)) commands[script] = run(script);
  }
  return commands;
}

function detectPythonCommands(input: {
  root: string;
  pm?: PackageManager;
  pyprojectRaw?: string;
  hasRequirements: boolean;
}): ProjectCommands {
  const { root, pm, pyprojectRaw, hasRequirements } = input;
  const prefix = pm === 'poetry' ? 'poetry run ' : pm === 'uv' ? 'uv run ' : '';
  const commands: ProjectCommands = {};
  if (pm === 'poetry') commands.install = 'poetry install';
  else if (pm === 'uv') commands.install = 'uv sync';
  else if (pyprojectRaw !== undefined) commands.install = 'pip install -e .';
  else if (hasRequirements) commands.install = 'pip install -r requirements.txt';

  const toolSources = [
    pyprojectRaw,
    readFileSafe(join(root, 'requirements.txt')),
    readFileSafe(join(root, 'tox.ini')),
    readFileSafe(join(root, 'noxfile.py')),
  ];
  const mentions = (tool: string): boolean =>
    toolSources.some((text) => text !== undefined && text.includes(tool));

  if (mentions('pytest')) commands.test = `${prefix}pytest`;
  else if (existsSync(join(root, 'tox.ini'))) commands.test = 'tox';
  if (mentions('ruff')) commands.lint = `${prefix}ruff check .`;
  if (mentions('mypy')) commands.typecheck = `${prefix}mypy .`;
  return commands;
}

const RUST_COMMANDS: ProjectCommands = {
  build: 'cargo build',
  test: 'cargo test',
  lint: 'cargo clippy',
};

/**
 * Inspect a repository and return a normalized description of it.
 * Detection is filesystem-only and deterministic.
 */
export function detectProject(cwd: string, profileOverride: ProfileOption = 'auto'): ProjectInfo {
  const root = resolve(cwd);
  const pkg = readPackageJson(root);
  const pyprojectRaw = readFileSafe(join(root, 'pyproject.toml'));
  const cargoRaw = readFileSafe(join(root, 'Cargo.toml'));
  const hasRequirements = existsSync(join(root, 'requirements.txt'));
  const hasSetupPy = existsSync(join(root, 'setup.py'));
  const isPython = pyprojectRaw !== undefined || hasRequirements || hasSetupPy;
  const isRust = cargoRaw !== undefined;

  const profile = resolveProfile({ root, pkg, isPython, isRust, override: profileOverride });

  let packageManager: PackageManager | undefined;
  let commands: ProjectCommands = {};
  if (pkg) {
    packageManager = detectNodePackageManager(root);
    commands = detectNodeCommands(packageManager, pkg);
  } else if (isPython) {
    if (existsSync(join(root, 'poetry.lock'))) packageManager = 'poetry';
    else if (existsSync(join(root, 'uv.lock'))) packageManager = 'uv';
    commands = detectPythonCommands({ root, pm: packageManager, pyprojectRaw, hasRequirements });
  } else if (isRust) {
    packageManager = 'cargo';
    commands = { ...RUST_COMMANDS };
  }

  const languages: string[] = [];
  if (pkg) {
    const usesTypescript =
      existsSync(join(root, 'tsconfig.json')) ||
      pkg.devDependencies?.typescript !== undefined ||
      pkg.dependencies?.typescript !== undefined;
    if (usesTypescript) languages.push('typescript');
    languages.push('javascript');
  }
  if (isPython) languages.push('python');
  if (isRust) languages.push('rust');

  const pyProject = pyprojectRaw !== undefined ? parseTomlSection(pyprojectRaw, 'project') : {};
  const cargoPackage = cargoRaw !== undefined ? parseTomlSection(cargoRaw, 'package') : {};
  const readmeTitle = extractReadmeTitle(readFileSafe(join(root, 'README.md')));

  const name = pkg?.name ?? pyProject.name ?? cargoPackage.name ?? readmeTitle ?? basename(root);
  const description = pkg?.description ?? pyProject.description ?? cargoPackage.description;

  return {
    root,
    name,
    description,
    profile,
    languages,
    packageManager,
    commands,
    manifests: {
      packageJson: pkg !== undefined,
      packageLockJson: existsSync(join(root, 'package-lock.json')),
      pyprojectToml: pyprojectRaw !== undefined,
      requirementsTxt: hasRequirements,
      setupPy: hasSetupPy,
      cargoToml: cargoRaw !== undefined,
    },
    github: readWorkflows(root),
  };
}
