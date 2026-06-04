import { detectProject } from '../core/detect.js';
import {
  generateLogoSvg,
  generateSocialPreviewSvg,
  inferBranding,
  SOCIAL_PREVIEW_CONVERT_COMMAND,
} from '../core/brand.js';
import type { CommandContext, PlannedChange } from '../core/types.js';
import { applyPlan, type ApplyResult } from '../core/write.js';

export interface BrandOptions extends CommandContext {
  name?: string;
  tagline?: string;
}

/** GitHub does not accept SVG for the social preview, so guide a conversion. */
export const UPLOAD_INSTRUCTIONS = `GitHub's social preview accepts PNG, JPG, or GIF — the SVG cannot be uploaded directly.
Convert the generated SVG to a 1280x640 raster image first, for example:
  ${SOCIAL_PREVIEW_CONVERT_COMMAND}
Then upload it on GitHub:
  Repository → Settings → Social preview → Edit → Upload an image`;

function renderText(result: ApplyResult, dryRun: boolean): string {
  const lines: string[] = [dryRun ? 'oss-ready brand (dry run — nothing was written)' : 'oss-ready brand', ''];
  for (const path of result.created) {
    lines.push(`  + ${dryRun ? 'Would generate' : 'Generated'} ${path}`);
  }
  for (const { path, reason } of result.skipped) {
    lines.push(`  = Skipped ${path} — ${reason}`);
  }
  // The conversion guidance matters whether the SVG was just generated, will
  // be generated (dry run), or already exists and was skipped.
  const previewPresent =
    result.created.includes('assets/social-preview.svg') ||
    result.skipped.some((s) => s.path === 'assets/social-preview.svg');
  if (previewPresent) {
    lines.push('', UPLOAD_INSTRUCTIONS);
  }
  return lines.join('\n');
}

export function runBrand(options: BrandOptions): number {
  const info = detectProject(options.cwd, options.profile);
  const branding = inferBranding(info, { name: options.name, tagline: options.tagline });

  const plan: PlannedChange[] = [
    {
      kind: 'create',
      path: 'assets/logo.svg',
      content: generateLogoSvg(branding.name),
      reason: 'Simple project logo',
    },
    {
      kind: 'create',
      path: 'assets/social-preview.svg',
      content: generateSocialPreviewSvg(branding),
      reason: 'GitHub social preview (1280x640)',
    },
  ];

  const result = applyPlan(plan, {
    root: info.root,
    dryRun: options.dryRun,
    force: options.force,
  });

  if (options.format === 'json') {
    console.log(JSON.stringify({ dryRun: options.dryRun, branding, result }, null, 2));
  } else {
    console.log(renderText(result, options.dryRun));
  }
  return 0;
}
