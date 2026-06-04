import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyPlan } from '../src/core/write.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'oss-ready-write-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('applyPlan', () => {
  it('creates files, including nested directories', () => {
    const result = applyPlan(
      [{ kind: 'create', path: '.github/ISSUE_TEMPLATE/bug.yml', content: 'a: 1\n', reason: 'test' }],
      { root, dryRun: false, force: false },
    );
    expect(result.created).toEqual(['.github/ISSUE_TEMPLATE/bug.yml']);
    expect(readFileSync(join(root, '.github/ISSUE_TEMPLATE/bug.yml'), 'utf8')).toBe('a: 1\n');
  });

  it('refuses to overwrite an existing file even when the plan says create', () => {
    writeFileSync(join(root, 'a.txt'), 'original');
    const result = applyPlan(
      [{ kind: 'create', path: 'a.txt', content: 'replaced', reason: 'test' }],
      { root, dryRun: false, force: false },
    );
    expect(result.created).toEqual([]);
    expect(result.skipped[0]?.path).toBe('a.txt');
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('original');
  });

  it('overwrites with force', () => {
    writeFileSync(join(root, 'a.txt'), 'original');
    const result = applyPlan(
      [{ kind: 'create', path: 'a.txt', content: 'replaced', reason: 'test' }],
      { root, dryRun: false, force: true },
    );
    expect(result.created).toEqual(['a.txt']);
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('replaced');
  });

  it('writes nothing under dry run', () => {
    const result = applyPlan(
      [{ kind: 'create', path: 'a.txt', content: 'x', reason: 'test' }],
      { root, dryRun: true, force: false },
    );
    expect(result.created).toEqual(['a.txt']);
    expect(existsSync(join(root, 'a.txt'))).toBe(false);
  });

  it('passes skips and suggestions through', () => {
    const result = applyPlan(
      [
        { kind: 'skip', path: 'b.txt', reason: 'already exists' },
        { kind: 'suggest', title: 'Do a thing', detail: 'Because reasons' },
      ],
      { root, dryRun: false, force: false },
    );
    expect(result.skipped).toEqual([{ path: 'b.txt', reason: 'already exists' }]);
    expect(result.suggestions).toEqual([{ title: 'Do a thing', detail: 'Because reasons' }]);
  });
});
