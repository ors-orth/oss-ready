import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SOCIAL_PREVIEW_CONVERT_COMMAND } from '../core/brand.js';
import { detectProject, readFileSafe, readPackageJson } from '../core/detect.js';
import { analyzeReadme } from '../core/readme.js';
import { computeScore } from '../core/score.js';
import type {
  Category,
  CheckResult,
  CheckStatus,
  CommandContext,
  DoctorReport,
  ProjectInfo,
  Suggestion,
} from '../core/types.js';
import { auditWorkflows, workflowsMatchProject } from '../core/workflows.js';

function check(
  category: Category,
  id: string,
  title: string,
  status: CheckStatus,
  message: string,
  fixable: boolean,
): CheckResult {
  return { id, title, status, message, fixable, category };
}

function existsAny(root: string, paths: string[]): boolean {
  return paths.some((path) => existsSync(join(root, path)));
}

function readmeChecks(info: ProjectInfo): CheckResult[] {
  const readme = analyzeReadme(readFileSafe(join(info.root, 'README.md')));
  if (!readme.exists) {
    return [
      check('readme', 'readme-exists', 'README exists', 'fail', 'README.md missing', true),
    ];
  }
  const section = (
    id: string,
    title: string,
    present: boolean,
    missingMessage: string,
    presentMessage: string,
  ): CheckResult => check('readme', id, title, present ? 'pass' : 'warn', present ? presentMessage : missingMessage, true);

  return [
    check('readme', 'readme-exists', 'README exists', 'pass', 'README.md found', false),
    section('readme-title', 'README title', readme.hasTitle, 'README has no top-level title', 'README has a title'),
    section('readme-description', 'README description', readme.hasDescription, 'README has no short description under the title', 'README has a description'),
    section('readme-installation', 'README installation section', readme.hasInstallation, 'README has no installation section', 'README has an installation section'),
    section('readme-usage', 'README usage section', readme.hasUsage, 'README has no usage or quickstart section', 'README has a usage section'),
    section('readme-license-section', 'README license section', readme.hasLicenseSection, 'README has no license section', 'README has a license section'),
    section('readme-contributing-section', 'README contributing section', readme.hasContributingSection, 'README has no contributing section', 'README has a contributing section'),
    section('readme-badges', 'README badges', readme.hasBadges, 'README has no badges', 'README has badges'),
    section('readme-visual', 'README visual', readme.hasVisual, 'README has no screenshot, demo, or social image reference', 'README references a screenshot or demo'),
  ];
}

function licenseChecks(info: ProjectInfo): CheckResult[] {
  const checks: CheckResult[] = [];
  const hasLicenseFile = existsAny(info.root, ['LICENSE', 'LICENSE.md']);
  checks.push(
    check(
      'license',
      'license-file',
      'License file',
      hasLicenseFile ? 'pass' : 'fail',
      hasLicenseFile ? 'LICENSE found' : 'LICENSE missing — pick one at choosealicense.com',
      false,
    ),
  );
  if (info.manifests.packageJson) {
    const pkg = readPackageJson(info.root);
    const hasField = typeof pkg?.license === 'string' && pkg.license.trim() !== '';
    checks.push(
      check(
        'license',
        'manifest-license',
        'Manifest license field',
        hasField ? 'pass' : 'warn',
        hasField ? 'package.json declares a license' : 'package.json has no license field',
        false,
      ),
    );
  }
  return checks;
}

const COMMUNITY_FILES: Array<[string, string]> = [
  ['community-contributing', 'CONTRIBUTING.md'],
  ['community-security', 'SECURITY.md'],
  ['community-code-of-conduct', 'CODE_OF_CONDUCT.md'],
  ['community-pr-template', '.github/PULL_REQUEST_TEMPLATE.md'],
  ['community-issue-bug', '.github/ISSUE_TEMPLATE/bug_report.yml'],
  ['community-issue-feature', '.github/ISSUE_TEMPLATE/feature_request.yml'],
];

function communityChecks(info: ProjectInfo): CheckResult[] {
  return COMMUNITY_FILES.map(([id, path]) => {
    const present = existsSync(join(info.root, path));
    return check(
      'community',
      id,
      path,
      present ? 'pass' : 'fail',
      present ? `${path} found` : `${path} missing`,
      true,
    );
  });
}

function automationChecks(info: ProjectInfo): CheckResult[] {
  const checks: CheckResult[] = [];
  const audit = auditWorkflows(info.github.workflows);

  checks.push(
    check(
      'automation',
      'ci-exists',
      'CI workflow',
      audit.hasCi ? 'pass' : 'fail',
      audit.hasCi ? 'CI workflow found' : 'No CI workflow found',
      true,
    ),
  );

  if (audit.hasCi) {
    checks.push(
      check(
        'automation',
        'ci-permissions',
        'Workflow permissions',
        audit.hasExplicitPermissions && audit.readOnlyPermissions ? 'pass' : 'warn',
        audit.hasExplicitPermissions
          ? audit.readOnlyPermissions
            ? 'Workflows declare read-only permissions'
            : 'Workflows declare permissions, but some grant write access'
          : 'CI workflow exists but does not set permissions',
        false,
      ),
      check(
        'automation',
        'ci-persist-credentials',
        'Checkout credentials',
        audit.persistCredentialsDisabled ? 'pass' : 'warn',
        audit.persistCredentialsDisabled
          ? 'Checkout steps disable credential persistence'
          : 'Checkout steps do not set persist-credentials: false',
        false,
      ),
      check(
        'automation',
        'ci-dangerous',
        'Dangerous workflow patterns',
        audit.dangerous.length === 0 ? 'pass' : 'fail',
        audit.dangerous.length === 0
          ? 'No dangerous workflow patterns detected'
          : `Review: ${audit.dangerous.map((d) => `${d.pattern} in ${d.path}`).join('; ')}`,
        false,
      ),
    );
    if (info.profile !== 'generic') {
      const matches = workflowsMatchProject(info);
      checks.push(
        check(
          'automation',
          'ci-matches-project',
          'CI matches project type',
          matches ? 'pass' : 'warn',
          matches
            ? 'CI runs the detected toolchain'
            : `CI does not appear to run the ${info.profile} toolchain`,
          false,
        ),
      );
    }
  }

  const dependabotPath = join(info.root, '.github', 'dependabot.yml');
  const hasDependabot = existsSync(dependabotPath);
  checks.push(
    check(
      'automation',
      'dependabot',
      'Dependabot config',
      hasDependabot ? 'pass' : 'fail',
      hasDependabot ? 'Dependabot config found' : 'Dependabot config missing',
      true,
    ),
  );

  if (hasDependabot) {
    const contents = readFileSafe(dependabotPath) ?? '';
    const expected = ['github-actions'];
    if (info.manifests.packageJson) expected.push('npm');
    if (info.manifests.pyprojectToml || info.manifests.requirementsTxt || info.manifests.setupPy) {
      expected.push('pip');
    }
    if (info.manifests.cargoToml) expected.push('cargo');
    const missing = expected.filter((eco) => !new RegExp(`package-ecosystem:\\s*["']?${eco}`).test(contents));
    checks.push(
      check(
        'automation',
        'dependabot-ecosystems',
        'Dependabot ecosystems',
        missing.length === 0 ? 'pass' : 'warn',
        missing.length === 0
          ? 'Dependabot covers the detected ecosystems'
          : `Dependabot does not cover: ${missing.join(', ')}`,
        true,
      ),
    );
  }

  return checks;
}

function metadataChecks(info: ProjectInfo): CheckResult[] {
  const checks: CheckResult[] = [];

  if (info.manifests.packageJson) {
    const pkg = readPackageJson(info.root);
    const fields: Array<[string, string, boolean]> = [
      ['pkg-repository', 'repository', pkg?.repository !== undefined],
      ['pkg-bugs', 'bugs', pkg?.bugs !== undefined],
      ['pkg-homepage', 'homepage', typeof pkg?.homepage === 'string' && pkg.homepage !== ''],
      ['pkg-keywords', 'keywords', Array.isArray(pkg?.keywords) && pkg.keywords.length > 0],
    ];
    for (const [id, field, present] of fields) {
      checks.push(
        check(
          'metadata',
          id,
          `package.json ${field}`,
          present ? 'pass' : 'warn',
          present ? `package.json has a ${field} field` : `package.json has no ${field} field`,
          false,
        ),
      );
    }
  }

  if (info.manifests.pyprojectToml) {
    const raw = readFileSafe(join(info.root, 'pyproject.toml')) ?? '';
    const hasUrls = /^\[project\.urls\]/m.test(raw);
    checks.push(
      check(
        'metadata',
        'pyproject-urls',
        'pyproject.toml project.urls',
        hasUrls ? 'pass' : 'warn',
        hasUrls ? 'pyproject.toml declares project.urls' : 'pyproject.toml has no [project.urls] table',
        false,
      ),
    );
  }

  if (info.manifests.cargoToml) {
    const raw = readFileSafe(join(info.root, 'Cargo.toml')) ?? '';
    for (const field of ['repository', 'homepage', 'documentation', 'license'] as const) {
      const present = new RegExp(`^${field}\\s*=`, 'm').test(raw);
      checks.push(
        check(
          'metadata',
          `cargo-${field}`,
          `Cargo.toml ${field}`,
          present ? 'pass' : 'warn',
          present ? `Cargo.toml has a ${field} field` : `Cargo.toml has no ${field} field`,
          false,
        ),
      );
    }
  }

  return checks;
}

/** GitHub's social preview upload only accepts raster images, not SVG. */
const SOCIAL_PREVIEW_RASTER = [
  'assets/social-preview.png',
  'assets/social-preview.jpg',
  'assets/social-preview.jpeg',
  'assets/social-preview.gif',
];

function brandingChecks(info: ProjectInfo): CheckResult[] {
  const hasRasterPreview = existsAny(info.root, SOCIAL_PREVIEW_RASTER);
  const hasSvgPreview = existsSync(join(info.root, 'assets/social-preview.svg'));
  const socialMessage = hasRasterPreview
    ? 'Social preview image found'
    : hasSvgPreview
      ? 'assets/social-preview.svg found, but GitHub social preview only accepts PNG/JPG/GIF — export a raster copy'
      : 'No social preview image (generate a base with `oss-ready brand`, then export it as PNG)';
  const hasLogo = existsAny(info.root, ['assets/logo.svg', 'assets/logo.png']);
  return [
    check(
      'branding',
      'brand-social-preview',
      'Social preview asset',
      hasRasterPreview ? 'pass' : 'warn',
      socialMessage,
      true,
    ),
    check(
      'branding',
      'brand-logo',
      'Logo asset',
      hasLogo ? 'pass' : 'warn',
      hasLogo ? 'Logo asset found' : 'No logo asset (generate one with `oss-ready brand`)',
      true,
    ),
  ];
}

function buildSuggestions(info: ProjectInfo, checks: CheckResult[]): Suggestion[] {
  const suggestions: Suggestion[] = [];
  const has = (predicate: (c: CheckResult) => boolean): boolean => checks.some(predicate);

  if (has((c) => c.fixable && c.status !== 'pass' && c.category !== 'branding')) {
    suggestions.push({
      title: 'Generate missing OSS files',
      command: 'oss-ready init --dry-run',
    });
  }

  const previewNeedsWork = has((c) => c.id === 'brand-social-preview' && c.status !== 'pass');
  const logoNeedsWork = has((c) => c.id === 'brand-logo' && c.status !== 'pass');
  const hasRasterPreview = existsAny(info.root, SOCIAL_PREVIEW_RASTER);
  const hasSvgPreview = existsSync(join(info.root, 'assets/social-preview.svg'));
  // An SVG base already exists: running `brand` again would only skip it, so
  // point at the actual next step — converting it to a raster image.
  if (previewNeedsWork && hasSvgPreview && !hasRasterPreview) {
    suggestions.push({
      title: 'Convert the social preview to PNG (GitHub does not accept SVG uploads)',
      command: SOCIAL_PREVIEW_CONVERT_COMMAND,
    });
  }
  if (logoNeedsWork || (previewNeedsWork && !hasSvgPreview)) {
    suggestions.push({
      title: 'Generate branding assets',
      command: 'oss-ready brand --dry-run',
    });
  }
  suggestions.push({
    title: 'Review suggested GitHub settings',
    command: 'oss-ready github --print-gh-commands',
  });
  if (!existsSync(join(info.root, 'AGENTS.md'))) {
    suggestions.push({
      title: 'Optional: add AGENTS.md so AI coding agents know how to build and test this repo',
    });
  }
  return suggestions;
}

/** Build the full doctor report. Pure with respect to stdout; used by tests. */
export function buildDoctorReport(
  cwd: string,
  profile: CommandContext['profile'] = 'auto',
): { report: DoctorReport; info: ProjectInfo } {
  const info = detectProject(cwd, profile);
  const checks = [
    ...readmeChecks(info),
    ...licenseChecks(info),
    ...communityChecks(info),
    ...automationChecks(info),
    ...metadataChecks(info),
    ...brandingChecks(info),
  ];
  const score = computeScore(checks);
  return {
    info,
    report: {
      score: score.total,
      profile: info.profile,
      checks,
      suggestions: buildSuggestions(info, checks),
    },
  };
}

const STATUS_ICON: Record<CheckStatus, string> = { pass: '✓', warn: '!', fail: '✗' };

function renderText(report: DoctorReport, info: ProjectInfo): string {
  const lines: string[] = [
    'OSS Readiness Report',
    '',
    `Repository: ${info.name}`,
    `Profile: ${report.profile}`,
    `Score: ${report.score}/100`,
    '',
  ];
  for (const check of report.checks) {
    lines.push(`${STATUS_ICON[check.status]} ${check.message}`);
  }
  const breakdown = computeScore(report.checks);
  lines.push('', 'Breakdown:');
  for (const category of breakdown.categories) {
    lines.push(`  ${category.label.padEnd(28)} ${category.earned}/${category.max}`);
  }
  lines.push('', 'Suggested next steps:');
  report.suggestions.forEach((suggestion, index) => {
    const command = suggestion.command ? ` — \`${suggestion.command}\`` : '';
    lines.push(`${index + 1}. ${suggestion.title}${command}`);
  });
  return lines.join('\n');
}

export function runDoctor(context: CommandContext): number {
  const { report, info } = buildDoctorReport(context.cwd, context.profile);
  if (context.format === 'json') {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(renderText(report, info));
  }
  return report.checks.some((check) => check.status === 'fail') ? 1 : 0;
}
