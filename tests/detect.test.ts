import { describe, expect, it } from 'vitest';
import { detectProject, parseTomlSection } from '../src/core/detect.js';
import { fixturePath } from './helpers.js';

describe('detectProject', () => {
  it('detects a Node library with npm', () => {
    const info = detectProject(fixturePath('node-lib'));
    expect(info.profile).toBe('library');
    expect(info.name).toBe('fixture-node-lib');
    expect(info.description).toContain('utility library');
    expect(info.packageManager).toBe('npm');
    expect(info.languages).toEqual(['typescript', 'javascript']);
    expect(info.manifests.packageJson).toBe(true);
    expect(info.github.workflowsDirExists).toBe(true);
    expect(info.github.workflows).toHaveLength(1);
  });

  it('detects npm commands from package.json scripts', () => {
    const info = detectProject(fixturePath('node-lib'));
    expect(info.commands).toEqual({
      install: 'npm install',
      lint: 'npm run lint',
      test: 'npm test',
      build: 'npm run build',
      typecheck: 'npm run typecheck',
    });
  });

  it('detects a Node CLI with pnpm', () => {
    const info = detectProject(fixturePath('node-cli'));
    expect(info.profile).toBe('cli');
    expect(info.packageManager).toBe('pnpm');
    expect(info.commands.install).toBe('pnpm install');
    expect(info.commands.test).toBe('pnpm run test');
    expect(info.commands.lint).toBeUndefined();
  });

  it('detects a Python package with uv', () => {
    const info = detectProject(fixturePath('python-pkg'));
    expect(info.profile).toBe('python');
    expect(info.name).toBe('fixture-python-pkg');
    expect(info.packageManager).toBe('uv');
    expect(info.commands.install).toBe('uv sync');
    expect(info.commands.test).toBe('uv run pytest');
    expect(info.commands.lint).toBe('uv run ruff check .');
    expect(info.languages).toEqual(['python']);
  });

  it('detects a Rust crate', () => {
    const info = detectProject(fixturePath('rust-crate'));
    expect(info.profile).toBe('rust');
    expect(info.name).toBe('fixture-rust-crate');
    expect(info.packageManager).toBe('cargo');
    expect(info.commands.test).toBe('cargo test');
    expect(info.commands.build).toBe('cargo build');
  });

  it('detects a Python project from requirements.txt only', () => {
    const info = detectProject(fixturePath('python-req'));
    expect(info.profile).toBe('python');
    expect(info.manifests.requirementsTxt).toBe(true);
    expect(info.manifests.pyprojectToml).toBe(false);
    expect(info.commands.install).toBe('pip install -r requirements.txt');
    expect(info.commands.test).toBe('pytest');
  });

  it('records whether a package-lock.json is present', () => {
    expect(detectProject(fixturePath('node-lib')).manifests.packageLockJson).toBe(true);
    expect(detectProject(fixturePath('node-cli')).manifests.packageLockJson).toBe(false);
  });

  it('detects a generic repository and names it from the README title', () => {
    const info = detectProject(fixturePath('generic'));
    expect(info.profile).toBe('generic');
    expect(info.name).toBe('fixture-generic');
    expect(info.packageManager).toBeUndefined();
    expect(info.commands).toEqual({});
  });

  it('honors an explicit profile override', () => {
    const info = detectProject(fixturePath('generic'), 'cli');
    expect(info.profile).toBe('cli');
  });
});

describe('parseTomlSection', () => {
  it('reads string values from one section only', () => {
    const toml = `[package]\nname = "demo"\n\n[dependencies]\nname = "other"\n`;
    expect(parseTomlSection(toml, 'package')).toEqual({ name: 'demo' });
  });
});
