import type { ProjectInfo, WorkflowFile } from './types.js';

export interface DangerousFinding {
  path: string;
  pattern: string;
  detail: string;
}

export interface WorkflowAudit {
  hasCi: boolean;
  /** Every workflow declares an explicit `permissions:` block. */
  hasExplicitPermissions: boolean;
  /** No workflow grants any write permission. */
  readOnlyPermissions: boolean;
  /** Every checkout step disables credential persistence. */
  persistCredentialsDisabled: boolean;
  dangerous: DangerousFinding[];
}

/**
 * Collect the body lines of every `permissions:` block — top-level or
 * job-level. A block ends at the first non-blank, non-comment line whose
 * indentation is at or shallower than the `permissions:` key itself.
 *
 * Scoping the block-form check to these lines keeps unrelated mappings such
 * as `with: mode: write` or `env: ACCESS: write` from being mistaken for
 * GitHub Actions permissions.
 */
export function permissionsBlockLines(contents: string): string[] {
  const lines = contents.split(/\r?\n/);
  const collected: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const opener = /^(\s*)permissions\s*:\s*$/.exec(lines[i]);
    if (opener === null) continue;
    const blockIndent = opener[1].length;
    for (let j = i + 1; j < lines.length; j += 1) {
      const line = lines[j];
      const trimmed = line.trim();
      if (trimmed === '' || trimmed.startsWith('#')) continue;
      if (line.search(/\S/) <= blockIndent) break;
      collected.push(line);
    }
  }
  return collected;
}

/**
 * True when the workflow grants any write permission, covering all three
 * YAML forms GitHub accepts:
 *   - block:      `permissions:\n  issues: write` (top-level or job-level)
 *   - inline map: `permissions: { contents: read, pull-requests: write }`
 *   - scalar:     `permissions: write-all`
 */
export function grantsWritePermission(contents: string): boolean {
  for (const line of contents.split(/\r?\n/)) {
    // Scalar form.
    if (/^\s*permissions\s*:\s*["']?write-all["']?\s*$/.test(line)) return true;
    // Inline map form: check every entry inside the braces.
    const inline = /^\s*permissions\s*:\s*\{(.*)\}\s*$/.exec(line);
    if (inline !== null && /[a-z-]+\s*:\s*["']?write(-all)?["']?\s*(,|$)/.test(inline[1])) {
      return true;
    }
  }
  // Block form: only lines that actually live inside a permissions block.
  return permissionsBlockLines(contents).some((line) =>
    /^\s*[a-z-]+\s*:\s*["']?write(-all)?["']?\s*(#.*)?$/.test(line),
  );
}

export interface CheckoutStep {
  hasPersistCredentialsFalse: boolean;
}

/**
 * Locate every `actions/checkout` step and check each one individually for
 * `persist-credentials: false`. A workflow-wide regex would wrongly pass a
 * file where one checkout step disables persistence and another does not.
 */
export function findCheckoutSteps(contents: string): CheckoutStep[] {
  const lines = contents.split(/\r?\n/);
  const steps: CheckoutStep[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!/\buses:\s*["']?actions\/checkout/.test(lines[i])) continue;
    // Find the bullet that starts this step (may be the `uses:` line itself).
    let start = i;
    while (start > 0 && !/^\s*-\s/.test(lines[start])) start -= 1;
    const bulletIndent = lines[start].search(/\S/);
    // The step ends at the next sibling bullet or at any shallower line.
    let end = lines.length;
    for (let j = start + 1; j < lines.length; j += 1) {
      const line = lines[j];
      if (line.trim() === '') continue;
      const indent = line.search(/\S/);
      if (indent < bulletIndent || (indent === bulletIndent && /^\s*-\s/.test(line))) {
        end = j;
        break;
      }
    }
    const stepBody = lines.slice(start, end).join('\n');
    steps.push({
      hasPersistCredentialsFalse: /persist-credentials\s*:\s*false/.test(stepBody),
    });
  }
  return steps;
}

function findDangerousPatterns(workflow: WorkflowFile): DangerousFinding[] {
  const { path, contents } = workflow;
  const findings: DangerousFinding[] = [];

  if (/\bpull_request_target\b/.test(contents)) {
    findings.push({
      path,
      pattern: 'pull_request_target',
      detail: 'pull_request_target runs with secrets against untrusted code; review carefully.',
    });
  }
  if (/contents\s*:\s*write/.test(contents)) {
    findings.push({
      path,
      pattern: 'contents: write',
      detail: 'contents: write lets the workflow push to the repository.',
    });
  }
  if (/id-token\s*:\s*write/.test(contents)) {
    findings.push({
      path,
      pattern: 'id-token: write',
      detail: 'id-token: write enables OIDC cloud credentials; scope it to the job that needs it.',
    });
  }
  if (/\bgit\s+push\b/.test(contents)) {
    findings.push({
      path,
      pattern: 'git push',
      detail: 'The workflow pushes commits directly; prefer opening a pull request.',
    });
  }
  const triggeredByPullRequest = /\bpull_request(_target)?\b/.test(contents);
  const usesNonDefaultSecrets = /\$\{\{\s*secrets\.(?!GITHUB_TOKEN\b)/.test(contents);
  if (triggeredByPullRequest && usesNonDefaultSecrets) {
    findings.push({
      path,
      pattern: 'secrets in pull request workflow',
      detail: 'Custom secrets are referenced in a workflow triggered by pull requests.',
    });
  }
  return findings;
}

export function auditWorkflows(workflows: WorkflowFile[]): WorkflowAudit {
  const hasCi = workflows.some(
    (w) => /^on:/m.test(w.contents) && /\b(push|pull_request)\b/.test(w.contents),
  );

  const hasExplicitPermissions =
    workflows.length > 0 && workflows.every((w) => /^\s*permissions\s*:/m.test(w.contents));

  const readOnlyPermissions =
    hasExplicitPermissions && workflows.every((w) => !grantsWritePermission(w.contents));

  const checkoutSteps = workflows.flatMap((w) => findCheckoutSteps(w.contents));
  const persistCredentialsDisabled =
    checkoutSteps.length === 0 || checkoutSteps.every((s) => s.hasPersistCredentialsFalse);

  return {
    hasCi,
    hasExplicitPermissions,
    readOnlyPermissions,
    persistCredentialsDisabled,
    dangerous: workflows.flatMap(findDangerousPatterns),
  };
}

/** True when at least one workflow appears to exercise the detected toolchain. */
export function workflowsMatchProject(info: ProjectInfo): boolean {
  const contents = info.github.workflows.map((w) => w.contents).join('\n');
  if (contents === '') return false;
  switch (info.profile) {
    case 'library':
    case 'cli':
    case 'web-app':
    case 'node':
    case 'github-action':
      return /setup-node|npm |pnpm |yarn |bun /.test(contents);
    case 'python':
      return /setup-python|pip |pytest|uv |poetry /.test(contents);
    case 'rust':
      return /cargo /.test(contents);
    default:
      return true;
  }
}

function step(lines: string[]): string {
  return lines.map((line, index) => (index === 0 ? `      - ${line}` : `        ${line}`)).join('\n');
}

function runStep(name: string, command: string): string {
  return step([`name: ${name}`, `run: ${command}`]);
}

function nodeSteps(info: ProjectInfo): string[] {
  const pm = info.packageManager ?? 'npm';
  const nodeVersion = '  node-version: ^22.24.0';
  const steps: string[] = [];

  if (pm === 'pnpm') {
    steps.push(step(['uses: pnpm/action-setup@v4']));
    steps.push(step(['uses: actions/setup-node@v4', 'with:', nodeVersion, '  cache: pnpm']));
    steps.push(runStep('Install dependencies', 'pnpm install --frozen-lockfile'));
  } else if (pm === 'yarn') {
    steps.push(step(['uses: actions/setup-node@v4', 'with:', nodeVersion, '  cache: yarn']));
    steps.push(runStep('Install dependencies', 'yarn install --frozen-lockfile'));
  } else if (pm === 'bun') {
    steps.push(step(['uses: oven-sh/setup-bun@v2']));
    steps.push(runStep('Install dependencies', 'bun install'));
  } else if (info.manifests.packageLockJson) {
    // `npm ci` and setup-node's npm cache both require a lockfile.
    steps.push(step(['uses: actions/setup-node@v4', 'with:', nodeVersion, '  cache: npm']));
    steps.push(runStep('Install dependencies', 'npm ci'));
  } else {
    steps.push(step(['uses: actions/setup-node@v4', 'with:', nodeVersion]));
    steps.push(runStep('Install dependencies', 'npm install'));
  }

  const { lint, typecheck, build, test } = info.commands;
  if (lint) steps.push(runStep('Lint', lint));
  if (typecheck) steps.push(runStep('Typecheck', typecheck));
  if (build) steps.push(runStep('Build', build));
  if (test) steps.push(runStep('Test', test));
  else steps.push('      # TODO: add a test command (no test script was detected)');
  return steps;
}

function pythonSteps(info: ProjectInfo): string[] {
  const pm = info.packageManager;
  const steps: string[] = [
    step(['uses: actions/setup-python@v5', 'with:', "  python-version: '3.12'"]),
  ];
  if (pm === 'uv') {
    steps.push(step(['uses: astral-sh/setup-uv@v5']));
    steps.push(runStep('Install dependencies', 'uv sync'));
  } else if (pm === 'poetry') {
    steps.push(runStep('Install Poetry', 'pipx install poetry'));
    steps.push(runStep('Install dependencies', 'poetry install'));
  } else if (info.commands.install) {
    steps.push(runStep('Install dependencies', info.commands.install));
  }
  const { lint, typecheck, test } = info.commands;
  if (lint) steps.push(runStep('Lint', lint));
  if (typecheck) steps.push(runStep('Typecheck', typecheck));
  if (test) steps.push(runStep('Test', test));
  else steps.push('      # TODO: add a test command (no test runner was detected)');
  return steps;
}

function rustSteps(): string[] {
  return [
    step(['uses: dtolnay/rust-toolchain@stable']),
    runStep('Build', 'cargo build'),
    runStep('Test', 'cargo test'),
  ];
}

const TODO_STEPS = ['      # TODO: add build and test steps for this repository'];

/** Generate a minimal, safe CI workflow tailored to the detected project type. */
export function generateCiWorkflow(info: ProjectInfo): string {
  let steps: string[];
  switch (info.profile) {
    case 'library':
    case 'cli':
    case 'web-app':
    case 'node':
    case 'github-action':
      // A github-action repo (action.yml only) or a profile override without a
      // package.json must not get Node/npm steps that would fail immediately.
      steps = info.manifests.packageJson ? nodeSteps(info) : TODO_STEPS;
      break;
    case 'python':
      steps = pythonSteps(info);
      break;
    case 'rust':
      steps = rustSteps();
      break;
    default:
      steps = TODO_STEPS;
  }

  const checkout = step(['uses: actions/checkout@v4', 'with:', '  persist-credentials: false']);
  return `name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${[checkout, ...steps].join('\n')}
`;
}
