import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyzeReadme, buildSuggestedReadme } from './readme.js';
import {
  bugReportYml,
  codeOfConductMd,
  contributingMd,
  dependabotYml,
  featureRequestYml,
  issueConfigYml,
  pullRequestTemplateMd,
  securityMd,
} from './templates.js';
import type { PlannedChange, ProjectInfo } from './types.js';
import { generateCiWorkflow } from './workflows.js';

export interface InitPlanOptions {
  force: boolean;
}

interface Target {
  path: string;
  content: string;
  reason: string;
}

function planTarget(info: ProjectInfo, target: Target, force: boolean): PlannedChange {
  if (!force && existsSync(join(info.root, target.path))) {
    return { kind: 'skip', path: target.path, reason: 'already exists' };
  }
  return { kind: 'create', path: target.path, content: target.content, reason: target.reason };
}

/**
 * Build the plan for `oss-ready init`: generate missing community files,
 * dependency automation, CI, and a suggested README — without ever touching
 * existing files unless force is set.
 */
export function buildInitPlan(info: ProjectInfo, options: InitPlanOptions): PlannedChange[] {
  const plan: PlannedChange[] = [];

  const targets: Target[] = [
    {
      path: 'CONTRIBUTING.md',
      content: contributingMd(info),
      reason: 'Explain how to set up the project and contribute',
    },
    {
      path: 'SECURITY.md',
      content: securityMd(info),
      reason: 'Give researchers a private way to report vulnerabilities',
    },
    {
      path: 'CODE_OF_CONDUCT.md',
      content: codeOfConductMd(info),
      reason: 'Set expectations for community behavior',
    },
    {
      path: '.github/PULL_REQUEST_TEMPLATE.md',
      content: pullRequestTemplateMd(info),
      reason: 'Guide contributors towards reviewable pull requests',
    },
    {
      path: '.github/ISSUE_TEMPLATE/bug_report.yml',
      content: bugReportYml(info),
      reason: 'Collect actionable bug reports',
    },
    {
      path: '.github/ISSUE_TEMPLATE/feature_request.yml',
      content: featureRequestYml(info),
      reason: 'Collect well-scoped feature requests',
    },
    {
      path: '.github/ISSUE_TEMPLATE/config.yml',
      content: issueConfigYml(),
      reason: 'Route issues through the templates',
    },
    {
      path: '.github/dependabot.yml',
      content: dependabotYml(info),
      reason: 'Keep dependencies and actions up to date automatically',
    },
  ];

  for (const target of targets) {
    plan.push(planTarget(info, target, options.force));
  }

  // Only generate a CI workflow when the repository has none at all;
  // adding a second pipeline next to an existing one is rarely wanted.
  if (info.github.workflows.length === 0) {
    plan.push(
      planTarget(
        info,
        {
          path: '.github/workflows/ci.yml',
          content: generateCiWorkflow(info),
          reason: 'Run checks on every push and pull request',
        },
        options.force,
      ),
    );
  } else if (!existsSync(join(info.root, '.github/workflows/ci.yml'))) {
    plan.push({
      kind: 'skip',
      path: '.github/workflows/ci.yml',
      reason: 'existing workflows detected; not adding another pipeline',
    });
  } else {
    plan.push({ kind: 'skip', path: '.github/workflows/ci.yml', reason: 'already exists' });
  }

  // README is never rewritten automatically. When sections are missing,
  // generate a suggestion file for the user to review and merge manually.
  const readmePath = join(info.root, 'README.md');
  const readme = analyzeReadme(existsSync(readmePath) ? readFileSync(readmePath, 'utf8') : undefined);
  if (readme.missingSections.length > 0) {
    plan.push(
      planTarget(
        info,
        {
          path: '.oss-ready/README.suggested.md',
          content: buildSuggestedReadme(info),
          reason: `README is missing: ${readme.missingSections.join(', ')}`,
        },
        options.force,
      ),
    );
    plan.push({
      kind: 'suggest',
      title: 'Review .oss-ready/README.suggested.md',
      detail:
        'Your README is missing sections. Merge the useful parts of the suggested README manually — oss-ready never rewrites your README.',
    });
  }

  if (!existsSync(join(info.root, 'AGENTS.md'))) {
    plan.push({
      kind: 'suggest',
      title: 'Optional: add AGENTS.md',
      detail:
        'An AGENTS.md file helps AI coding agents understand how to build and test this repository. This is optional and does not affect your readiness score.',
    });
  }

  return plan;
}
