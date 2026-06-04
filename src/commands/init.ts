import { detectProject } from '../core/detect.js';
import { buildInitPlan } from '../core/plan.js';
import type { CommandContext, PlannedChange } from '../core/types.js';
import { applyPlan, type ApplyResult } from '../core/write.js';

function renderText(plan: PlannedChange[], result: ApplyResult, dryRun: boolean): string {
  const lines: string[] = [dryRun ? 'oss-ready init (dry run — nothing was written)' : 'oss-ready init', ''];

  if (result.created.length > 0) {
    lines.push(dryRun ? 'Would create:' : 'Created:');
    for (const path of result.created) {
      const change = plan.find((c) => c.kind === 'create' && c.path === path);
      const reason = change?.kind === 'create' ? ` — ${change.reason}` : '';
      lines.push(`  + ${path}${reason}`);
    }
    lines.push('');
  } else {
    lines.push('Nothing to create — all generated files already exist.', '');
  }

  if (result.skipped.length > 0) {
    lines.push('Skipped:');
    for (const { path, reason } of result.skipped) {
      lines.push(`  = ${path} — ${reason}`);
    }
    lines.push('');
  }

  if (result.suggestions.length > 0) {
    lines.push('Suggestions:');
    for (const { title, detail } of result.suggestions) {
      lines.push(`  • ${title}`, `    ${detail}`);
    }
    lines.push('');
  }

  if (dryRun && result.created.length > 0) {
    lines.push('Run `oss-ready init` to write these files.');
  }
  return lines.join('\n').trimEnd();
}

export function runInit(context: CommandContext): number {
  const info = detectProject(context.cwd, context.profile);
  const plan = buildInitPlan(info, { force: context.force });
  const result = applyPlan(plan, {
    root: info.root,
    dryRun: context.dryRun,
    force: context.force,
  });

  if (context.format === 'json') {
    console.log(JSON.stringify({ dryRun: context.dryRun, plan, result }, null, 2));
  } else {
    console.log(renderText(plan, result, context.dryRun));
  }
  return 0;
}
