import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectProject } from '../src/core/detect.js';
import { buildInitPlan } from '../src/core/plan.js';
import { applyPlan } from '../src/core/write.js';
import { makeTmpCopy } from './helpers.js';

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function tmpFixture(name: string): string {
  const { root, cleanup } = makeTmpCopy(name);
  cleanups.push(cleanup);
  return root;
}

function runInitOn(root: string, options: { dryRun: boolean; force: boolean }) {
  const info = detectProject(root);
  const plan = buildInitPlan(info, { force: options.force });
  return { plan, result: applyPlan(plan, { root, ...options }) };
}

describe('oss-ready init', () => {
  it('generates the missing OSS files', () => {
    const root = tmpFixture('generic');
    const { result } = runInitOn(root, { dryRun: false, force: false });

    for (const path of [
      'CONTRIBUTING.md',
      'SECURITY.md',
      'CODE_OF_CONDUCT.md',
      '.github/PULL_REQUEST_TEMPLATE.md',
      '.github/ISSUE_TEMPLATE/bug_report.yml',
      '.github/ISSUE_TEMPLATE/feature_request.yml',
      '.github/ISSUE_TEMPLATE/config.yml',
      '.github/dependabot.yml',
      '.github/workflows/ci.yml',
    ]) {
      expect(existsSync(join(root, path)), `${path} should exist`).toBe(true);
      expect(result.created).toContain(path);
    }
  });

  it('writes a suggested README when sections are missing, without touching README.md', () => {
    const root = tmpFixture('generic');
    const before = readFileSync(join(root, 'README.md'), 'utf8');
    runInitOn(root, { dryRun: false, force: false });

    expect(readFileSync(join(root, 'README.md'), 'utf8')).toBe(before);
    expect(existsSync(join(root, '.oss-ready/README.suggested.md'))).toBe(true);
  });

  it('tailors generated CI to the detected project', () => {
    const root = tmpFixture('python-pkg');
    runInitOn(root, { dryRun: false, force: false });
    const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
    expect(ci).toContain('actions/setup-python@v5');
    expect(ci).toContain('uv sync');
    expect(ci).toContain('uv run pytest');
    expect(ci).toContain('persist-credentials: false');
    expect(ci).toContain('contents: read');
  });

  it('tailors dependabot ecosystems to the project type', () => {
    const root = tmpFixture('rust-crate');
    runInitOn(root, { dryRun: false, force: false });
    const dependabot = readFileSync(join(root, '.github/dependabot.yml'), 'utf8');
    expect(dependabot).toContain('package-ecosystem: "github-actions"');
    expect(dependabot).toContain('package-ecosystem: "cargo"');
    expect(dependabot).not.toContain('package-ecosystem: "npm"');
  });

  it('includes pip in dependabot for requirements.txt-only Python projects', () => {
    const root = tmpFixture('python-req');
    runInitOn(root, { dryRun: false, force: false });
    const dependabot = readFileSync(join(root, '.github/dependabot.yml'), 'utf8');
    expect(dependabot).toContain('package-ecosystem: "pip"');
    expect(dependabot).not.toContain('package-ecosystem: "npm"');
  });

  it('--dry-run writes nothing', () => {
    const root = tmpFixture('generic');
    const { result } = runInitOn(root, { dryRun: true, force: false });

    expect(result.created.length).toBeGreaterThan(0);
    for (const path of result.created) {
      expect(existsSync(join(root, path)), `${path} should not exist after dry run`).toBe(false);
    }
  });

  it('never overwrites existing files by default', () => {
    const root = tmpFixture('existing-files');
    const { plan, result } = runInitOn(root, { dryRun: false, force: false });

    // Only oss-ready's own suggestion file may be created; no user file is touched.
    expect(result.created).toEqual(['.oss-ready/README.suggested.md']);
    expect(plan.some((c) => c.kind === 'skip' && c.path === 'CONTRIBUTING.md')).toBe(true);
    expect(readFileSync(join(root, 'CONTRIBUTING.md'), 'utf8')).toContain('Do not overwrite');
    expect(readFileSync(join(root, '.github/dependabot.yml'), 'utf8')).toContain('Do not overwrite');
  });

  it('--force overwrites existing files', () => {
    const root = tmpFixture('existing-files');
    const { result } = runInitOn(root, { dryRun: false, force: true });

    expect(result.created).toContain('CONTRIBUTING.md');
    const contributing = readFileSync(join(root, 'CONTRIBUTING.md'), 'utf8');
    expect(contributing).not.toContain('Do not overwrite');
    expect(contributing).toContain('# Contributing to fixture-existing');
  });

  it('does not add a CI workflow next to existing workflows', () => {
    const root = tmpFixture('node-cli');
    const { plan } = runInitOn(root, { dryRun: false, force: false });
    const skip = plan.find((c) => c.kind === 'skip' && c.path === '.github/workflows/ci.yml');
    expect(skip).toBeDefined();
  });
});
