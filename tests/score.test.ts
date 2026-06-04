import { describe, expect, it } from 'vitest';
import { computeScore } from '../src/core/score.js';
import type { CheckResult } from '../src/core/types.js';

function makeCheck(category: CheckResult['category'], status: CheckResult['status']): CheckResult {
  return { id: 'x', title: 'x', message: 'x', fixable: false, category, status };
}

describe('computeScore', () => {
  it('awards 100 when every check passes', () => {
    const checks: CheckResult[] = (
      ['readme', 'license', 'community', 'automation', 'metadata', 'branding'] as const
    ).map((category) => makeCheck(category, 'pass'));
    expect(computeScore(checks).total).toBe(100);
  });

  it('awards 0 when every check fails', () => {
    const checks: CheckResult[] = (
      ['readme', 'license', 'community', 'automation', 'metadata', 'branding'] as const
    ).map((category) => makeCheck(category, 'fail'));
    expect(computeScore(checks).total).toBe(0);
  });

  it('gives half credit for warnings', () => {
    const breakdown = computeScore([makeCheck('license', 'warn')]);
    const license = breakdown.categories.find((c) => c.category === 'license');
    expect(license?.earned).toBe(5);
    expect(license?.max).toBe(10);
  });

  it('awards full credit for categories with no applicable checks', () => {
    const breakdown = computeScore([makeCheck('readme', 'pass')]);
    const metadata = breakdown.categories.find((c) => c.category === 'metadata');
    expect(metadata?.earned).toBe(15);
  });

  it('averages within a category', () => {
    const breakdown = computeScore([
      makeCheck('community', 'pass'),
      makeCheck('community', 'fail'),
    ]);
    const community = breakdown.categories.find((c) => c.category === 'community');
    expect(community?.earned).toBe(10);
  });
});
