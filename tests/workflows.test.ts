import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectProject } from '../src/core/detect.js';
import {
  auditWorkflows,
  findCheckoutSteps,
  generateCiWorkflow,
  grantsWritePermission,
  permissionsBlockLines,
} from '../src/core/workflows.js';
import type { WorkflowFile } from '../src/core/types.js';
import { fixturePath } from './helpers.js';

const tmpDirs: string[] = [];
afterEach(() => {
  while (tmpDirs.length > 0) rmSync(tmpDirs.pop() as string, { recursive: true, force: true });
});

function makeTmpDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'oss-ready-wf-'));
  tmpDirs.push(dir);
  return dir;
}

function workflow(contents: string): WorkflowFile {
  return { path: '.github/workflows/test.yml', contents };
}

const SAFE_WORKFLOW = `name: CI
on:
  push:
  pull_request:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - run: npm test
`;

describe('auditWorkflows', () => {
  it('accepts a safe workflow', () => {
    const audit = auditWorkflows([workflow(SAFE_WORKFLOW)]);
    expect(audit.hasCi).toBe(true);
    expect(audit.hasExplicitPermissions).toBe(true);
    expect(audit.readOnlyPermissions).toBe(true);
    expect(audit.persistCredentialsDisabled).toBe(true);
    expect(audit.dangerous).toEqual([]);
  });

  it('detects pull_request_target', () => {
    const audit = auditWorkflows([workflow('on:\n  pull_request_target:\njobs: {}\n')]);
    expect(audit.dangerous.map((d) => d.pattern)).toContain('pull_request_target');
  });

  it('detects contents: write', () => {
    const audit = auditWorkflows([
      workflow('on:\n  push:\npermissions:\n  contents: write\njobs: {}\n'),
    ]);
    expect(audit.dangerous.map((d) => d.pattern)).toContain('contents: write');
    expect(audit.readOnlyPermissions).toBe(false);
  });

  it('detects id-token: write', () => {
    const audit = auditWorkflows([
      workflow('on:\n  push:\npermissions:\n  id-token: write\njobs: {}\n'),
    ]);
    expect(audit.dangerous.map((d) => d.pattern)).toContain('id-token: write');
  });

  it('detects direct git push', () => {
    const audit = auditWorkflows([
      workflow('on:\n  push:\njobs:\n  x:\n    steps:\n      - run: git push origin main\n'),
    ]);
    expect(audit.dangerous.map((d) => d.pattern)).toContain('git push');
  });

  it('detects custom secrets in pull request workflows', () => {
    const audit = auditWorkflows([
      workflow('on:\n  pull_request:\njobs:\n  x:\n    steps:\n      - run: echo ${{ secrets.NPM_TOKEN }}\n'),
    ]);
    expect(audit.dangerous.map((d) => d.pattern)).toContain('secrets in pull request workflow');
  });

  it('allows the default GITHUB_TOKEN in pull request workflows', () => {
    const audit = auditWorkflows([
      workflow('on:\n  pull_request:\njobs:\n  x:\n    steps:\n      - run: echo ${{ secrets.GITHUB_TOKEN }}\n'),
    ]);
    expect(audit.dangerous).toEqual([]);
  });

  it('flags missing permissions and persisted credentials', () => {
    const audit = auditWorkflows([
      workflow('on:\n  push:\njobs:\n  x:\n    steps:\n      - uses: actions/checkout@v4\n'),
    ]);
    expect(audit.hasExplicitPermissions).toBe(false);
    expect(audit.persistCredentialsDisabled).toBe(false);
  });

  it('treats an inline-map write permission as not read-only', () => {
    const audit = auditWorkflows([
      workflow('name: x\non:\n  push:\npermissions: { issues: write }\njobs: {}\n'),
    ]);
    expect(audit.hasExplicitPermissions).toBe(true);
    expect(audit.readOnlyPermissions).toBe(false);
  });

  it('treats a mixed inline map with one write entry as not read-only', () => {
    const audit = auditWorkflows([
      workflow('on:\n  push:\npermissions: { contents: read, pull-requests: write }\njobs: {}\n'),
    ]);
    expect(audit.readOnlyPermissions).toBe(false);
  });

  it('treats scalar write-all as not read-only', () => {
    const audit = auditWorkflows([
      workflow('on:\n  push:\npermissions: write-all\njobs: {}\n'),
    ]);
    expect(audit.readOnlyPermissions).toBe(false);
  });

  it('accepts a read-only inline permissions map', () => {
    const audit = auditWorkflows([
      workflow('on:\n  push:\npermissions: { contents: read }\njobs: {}\n'),
    ]);
    expect(audit.hasExplicitPermissions).toBe(true);
    expect(audit.readOnlyPermissions).toBe(true);
  });

  it('ignores `key: write` lines outside the permissions block (action inputs)', () => {
    const contents = `name: CI
on:
  push:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - name: Tool input
        uses: example/action@v1
        with:
          mode: write
`;
    const audit = auditWorkflows([workflow(contents)]);
    expect(audit.hasExplicitPermissions).toBe(true);
    expect(audit.readOnlyPermissions).toBe(true);
    expect(audit.dangerous).toEqual([]);
  });

  it('ignores write-like values in env blocks with read-only job-level permissions', () => {
    const contents = `name: CI
on:
  push:
jobs:
  test:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    env:
      ACCESS: write
    steps:
      - run: echo ok
`;
    const audit = auditWorkflows([workflow(contents)]);
    expect(audit.readOnlyPermissions).toBe(true);
  });

  it('detects a top-level block write permission', () => {
    const contents = `on:
  push:
permissions:
  pull-requests: write
jobs: {}
`;
    expect(auditWorkflows([workflow(contents)]).readOnlyPermissions).toBe(false);
  });

  it('detects a job-level block write permission', () => {
    const contents = `on:
  push:
jobs:
  release:
    runs-on: ubuntu-latest
    permissions:
      issues: write
    steps:
      - run: echo ok
`;
    expect(auditWorkflows([workflow(contents)]).readOnlyPermissions).toBe(false);
  });

  it('warns when only one of several checkout steps disables credential persistence', () => {
    // A whole-file regex would wrongly pass this: the first step has the
    // setting, the second does not.
    const contents = `on:
  push:
jobs:
  a:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: actions/checkout@v4
        with:
          ref: other-branch
      - run: echo done
`;
    const audit = auditWorkflows([workflow(contents)]);
    expect(audit.persistCredentialsDisabled).toBe(false);
  });

  it('passes when every checkout step disables credential persistence', () => {
    const contents = `on:
  push:
jobs:
  a:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - name: Checkout docs
        uses: actions/checkout@v4
        with:
          ref: docs
          persist-credentials: false
      - run: echo done
`;
    const audit = auditWorkflows([workflow(contents)]);
    expect(audit.persistCredentialsDisabled).toBe(true);
  });
});

describe('permissionsBlockLines', () => {
  it('collects only lines inside top-level and job-level permissions blocks', () => {
    const contents = `permissions:
  contents: read
jobs:
  a:
    permissions:
      issues: write
    with:
      mode: write
`;
    const lines = permissionsBlockLines(contents).map((line) => line.trim());
    expect(lines).toEqual(['contents: read', 'issues: write']);
  });

  it('ends a block at a sibling key', () => {
    const contents = `permissions:
  contents: read
env:
  ACCESS: write
`;
    const lines = permissionsBlockLines(contents).map((line) => line.trim());
    expect(lines).toEqual(['contents: read']);
  });
});

describe('grantsWritePermission', () => {
  it('is false for a read-only block followed by an unrelated write-valued mapping', () => {
    expect(
      grantsWritePermission('permissions:\n  contents: read\nsteps:\n  - with:\n      mode: write\n'),
    ).toBe(false);
  });

  it('is true for write inside the block', () => {
    expect(grantsWritePermission('permissions:\n  contents: write\n')).toBe(true);
  });
});

describe('findCheckoutSteps', () => {
  it('inspects each checkout step independently', () => {
    const contents = `steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - name: Second checkout
        uses: actions/checkout@v4
      - run: npm test
`;
    const steps = findCheckoutSteps(contents);
    expect(steps).toHaveLength(2);
    expect(steps[0].hasPersistCredentialsFalse).toBe(true);
    expect(steps[1].hasPersistCredentialsFalse).toBe(false);
  });

  it('does not attribute a later step setting to an earlier checkout', () => {
    const contents = `steps:
      - uses: actions/checkout@v4
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
`;
    const steps = findCheckoutSteps(contents);
    expect(steps[0].hasPersistCredentialsFalse).toBe(false);
    expect(steps[1].hasPersistCredentialsFalse).toBe(true);
  });
});

describe('generateCiWorkflow', () => {
  it('generates a safe npm workflow with detected commands', () => {
    const ci = generateCiWorkflow(detectProject(fixturePath('node-lib')));
    expect(ci).toContain('permissions:\n  contents: read');
    expect(ci).toContain('persist-credentials: false');
    expect(ci).toContain('node-version: ^22.24.0');
    expect(ci).toContain('cache: npm');
    expect(ci).toContain('run: npm ci');
    expect(ci).toContain('run: npm test');
    expect(ci).not.toContain('TODO');
  });

  it('uses pnpm setup for pnpm projects', () => {
    const ci = generateCiWorkflow(detectProject(fixturePath('node-cli')));
    expect(ci).toContain('pnpm/action-setup@v4');
    expect(ci).toContain('pnpm install --frozen-lockfile');
  });

  it('generates a cargo workflow for Rust crates', () => {
    const ci = generateCiWorkflow(detectProject(fixturePath('rust-crate')));
    expect(ci).toContain('dtolnay/rust-toolchain@stable');
    expect(ci).toContain('run: cargo test');
  });

  it('uses npm install (and no npm cache) when there is no package-lock.json', () => {
    const root = makeTmpDir();
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name: 'no-lock', version: '1.0.0', scripts: { test: 'node --test' } }),
    );
    const ci = generateCiWorkflow(detectProject(root));
    expect(ci).toContain('run: npm install');
    expect(ci).not.toContain('npm ci');
    expect(ci).not.toContain('cache: npm');
  });

  it('does not generate Node CI for an action.yml-only repository', () => {
    const root = makeTmpDir();
    writeFileSync(join(root, 'action.yml'), 'name: My Action\nruns:\n  using: composite\n  steps: []\n');
    const info = detectProject(root);
    expect(info.profile).toBe('github-action');
    const ci = generateCiWorkflow(info);
    expect(ci).toContain('# TODO');
    expect(ci).not.toContain('setup-node');
    expect(ci).not.toContain('npm');
  });

  it('does not invent a test command for generic repositories', () => {
    const ci = generateCiWorkflow(detectProject(fixturePath('generic')));
    expect(ci).toContain('# TODO');
    expect(ci).not.toContain('npm test');
  });

  it('the generated workflow passes its own audit', () => {
    const info = detectProject(fixturePath('node-lib'));
    const audit = auditWorkflows([workflow(generateCiWorkflow(info))]);
    expect(audit.hasCi).toBe(true);
    expect(audit.readOnlyPermissions).toBe(true);
    expect(audit.persistCredentialsDisabled).toBe(true);
    expect(audit.dangerous).toEqual([]);
  });
});
