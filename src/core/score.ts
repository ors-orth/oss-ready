import type { Category, CheckResult, CheckStatus } from './types.js';

export const CATEGORY_WEIGHTS: Record<Category, number> = {
  readme: 25,
  license: 10,
  community: 20,
  automation: 20,
  metadata: 15,
  branding: 10,
};

export const CATEGORY_LABELS: Record<Category, string> = {
  readme: 'README',
  license: 'License',
  community: 'Community files',
  automation: 'Automation',
  metadata: 'Package metadata',
  branding: 'Branding & discoverability',
};

const STATUS_VALUE: Record<CheckStatus, number> = {
  pass: 1,
  warn: 0.5,
  fail: 0,
};

export interface CategoryScore {
  category: Category;
  label: string;
  earned: number;
  max: number;
  checks: number;
}

export interface ScoreBreakdown {
  total: number;
  max: 100;
  categories: CategoryScore[];
}

/**
 * Transparent, deterministic scoring: each category has a fixed weight,
 * a pass is worth full credit, a warn half credit, a fail none.
 * Categories with no applicable checks award full credit (nothing to fix).
 */
export function computeScore(checks: CheckResult[]): ScoreBreakdown {
  const categories: CategoryScore[] = [];
  for (const category of Object.keys(CATEGORY_WEIGHTS) as Category[]) {
    const weight = CATEGORY_WEIGHTS[category];
    const applicable = checks.filter((check) => check.category === category);
    const earned =
      applicable.length === 0
        ? weight
        : Math.round(
            (weight * applicable.reduce((sum, check) => sum + STATUS_VALUE[check.status], 0)) /
              applicable.length,
          );
    categories.push({
      category,
      label: CATEGORY_LABELS[category],
      earned,
      max: weight,
      checks: applicable.length,
    });
  }
  return {
    total: categories.reduce((sum, c) => sum + c.earned, 0),
    max: 100,
    categories,
  };
}
