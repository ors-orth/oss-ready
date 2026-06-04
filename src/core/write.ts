import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { PlannedChange } from './types.js';

export interface ApplyOptions {
  root: string;
  dryRun: boolean;
  force: boolean;
}

export interface ApplyResult {
  /** Files written, or files that would be written under --dry-run. */
  created: string[];
  skipped: Array<{ path: string; reason: string }>;
  suggestions: Array<{ title: string; detail: string }>;
}

/**
 * Apply a plan to disk. This is the only module that writes files, which
 * keeps --dry-run reliable: with dryRun set, nothing touches the filesystem.
 *
 * Existing files are never overwritten unless force is set, even if the
 * plan says "create" — the check is repeated here as a safety net.
 */
export function applyPlan(plan: PlannedChange[], options: ApplyOptions): ApplyResult {
  const result: ApplyResult = { created: [], skipped: [], suggestions: [] };

  for (const change of plan) {
    if (change.kind === 'suggest') {
      result.suggestions.push({ title: change.title, detail: change.detail });
      continue;
    }
    if (change.kind === 'skip') {
      result.skipped.push({ path: change.path, reason: change.reason });
      continue;
    }

    const absolute = join(options.root, change.path);
    if (!options.force && existsSync(absolute)) {
      result.skipped.push({
        path: change.path,
        reason: 'already exists (use --force to overwrite)',
      });
      continue;
    }
    if (!options.dryRun) {
      mkdirSync(dirname(absolute), { recursive: true });
      writeFileSync(absolute, change.content, 'utf8');
    }
    result.created.push(change.path);
  }

  return result;
}
