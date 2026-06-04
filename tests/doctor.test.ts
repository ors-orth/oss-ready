import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDoctorReport } from '../src/commands/doctor.js';
import { fixturePath, makeTmpCopy } from './helpers.js';

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function tmpFixture(name: string): string {
  const { root, cleanup } = makeTmpCopy(name);
  cleanups.push(cleanup);
  return root;
}

function checkById(report: ReturnType<typeof buildDoctorReport>['report'], id: string) {
  return report.checks.find((check) => check.id === id);
}

describe('buildDoctorReport', () => {
  it('is deterministic', () => {
    const first = buildDoctorReport(fixturePath('node-lib')).report;
    const second = buildDoctorReport(fixturePath('node-lib')).report;
    expect(first).toEqual(second);
  });

  it('scores a well-prepared Node library highly', () => {
    const { report } = buildDoctorReport(fixturePath('node-lib'));
    expect(report.profile).toBe('library');
    expect(report.score).toBeGreaterThan(60);
    expect(checkById(report, 'readme-exists')?.status).toBe('pass');
    expect(checkById(report, 'license-file')?.status).toBe('pass');
    expect(checkById(report, 'ci-exists')?.status).toBe('pass');
    expect(checkById(report, 'ci-permissions')?.status).toBe('pass');
    expect(checkById(report, 'dependabot')?.status).toBe('pass');
    expect(checkById(report, 'pkg-repository')?.status).toBe('pass');
    // Community files are missing in this fixture.
    expect(checkById(report, 'community-contributing')?.status).toBe('fail');
  });

  it('flags missing pieces in a generic repository', () => {
    const { report } = buildDoctorReport(fixturePath('generic'));
    expect(report.profile).toBe('generic');
    expect(checkById(report, 'ci-exists')?.status).toBe('fail');
    expect(checkById(report, 'dependabot')?.status).toBe('fail');
    expect(checkById(report, 'license-file')?.status).toBe('fail');
    // No manifests → no metadata checks.
    expect(report.checks.some((check) => check.category === 'metadata')).toBe(false);
    const genericScore = report.score;
    const libScore = buildDoctorReport(fixturePath('node-lib')).report.score;
    expect(genericScore).toBeLessThan(libScore);
  });

  it('warns about unsafe workflow defaults', () => {
    const { report } = buildDoctorReport(fixturePath('node-cli'));
    expect(checkById(report, 'ci-permissions')?.status).toBe('warn');
    expect(checkById(report, 'ci-persist-credentials')?.status).toBe('warn');
  });

  it('suggests next steps including the init dry run', () => {
    const { report } = buildDoctorReport(fixturePath('generic'));
    const commands = report.suggestions.map((s) => s.command);
    expect(commands).toContain('oss-ready init --dry-run');
    expect(commands).toContain('oss-ready github --print-gh-commands');
  });

  it('suggests AGENTS.md only as an optional step, not a scored check', () => {
    const { report } = buildDoctorReport(fixturePath('generic'));
    expect(report.checks.some((check) => check.id.includes('agents'))).toBe(false);
    expect(report.suggestions.some((s) => s.title.includes('AGENTS.md'))).toBe(true);
  });

  it('passes community checks when the files exist', () => {
    const { report } = buildDoctorReport(fixturePath('existing-files'));
    expect(checkById(report, 'community-contributing')?.status).toBe('pass');
    expect(checkById(report, 'community-security')?.status).toBe('pass');
    expect(checkById(report, 'community-pr-template')?.status).toBe('pass');
  });

  it('respects a profile override', () => {
    const { report } = buildDoctorReport(fixturePath('generic'), 'python');
    expect(report.profile).toBe('python');
  });

  it('warns when dependabot misses pip for a requirements.txt-only project', () => {
    const root = tmpFixture('python-req');
    mkdirSync(join(root, '.github'), { recursive: true });
    writeFileSync(
      join(root, '.github/dependabot.yml'),
      'version: 2\nupdates:\n  - package-ecosystem: "github-actions"\n    directory: "/"\n    schedule:\n      interval: weekly\n',
    );
    const { report } = buildDoctorReport(root);
    const ecosystems = checkById(report, 'dependabot-ecosystems');
    expect(ecosystems?.status).toBe('warn');
    expect(ecosystems?.message).toContain('pip');
  });

  it('does not pass the social preview check with only an SVG', () => {
    const root = tmpFixture('generic');
    mkdirSync(join(root, 'assets'), { recursive: true });
    writeFileSync(join(root, 'assets/social-preview.svg'), '<svg/>');
    const { report } = buildDoctorReport(root);
    const preview = checkById(report, 'brand-social-preview');
    expect(preview?.status).toBe('warn');
    expect(preview?.message).toContain('PNG');
  });

  it('passes the social preview check with a raster image', () => {
    const root = tmpFixture('generic');
    mkdirSync(join(root, 'assets'), { recursive: true });
    writeFileSync(join(root, 'assets/social-preview.png'), 'fake-png');
    const { report } = buildDoctorReport(root);
    expect(checkById(report, 'brand-social-preview')?.status).toBe('pass');
  });

  it('suggests converting an SVG-only social preview instead of re-running brand', () => {
    const root = tmpFixture('generic');
    mkdirSync(join(root, 'assets'), { recursive: true });
    writeFileSync(join(root, 'assets/social-preview.svg'), '<svg/>');
    const { report } = buildDoctorReport(root);
    const convert = report.suggestions.find((s) => s.command?.includes('rsvg-convert'));
    expect(convert).toBeDefined();
    expect(convert?.command).toContain('assets/social-preview.svg');
    expect(convert?.command).toContain('assets/social-preview.png');
  });

  it('does not suggest conversion when a raster preview already exists', () => {
    const root = tmpFixture('generic');
    mkdirSync(join(root, 'assets'), { recursive: true });
    writeFileSync(join(root, 'assets/social-preview.png'), 'fake-png');
    const { report } = buildDoctorReport(root);
    expect(report.suggestions.some((s) => s.command?.includes('rsvg-convert'))).toBe(false);
  });

  it('still suggests brand --dry-run when no preview asset exists at all', () => {
    const { report } = buildDoctorReport(fixturePath('generic'));
    expect(report.suggestions.some((s) => s.command === 'oss-ready brand --dry-run')).toBe(true);
    expect(report.suggestions.some((s) => s.command?.includes('rsvg-convert'))).toBe(false);
  });
});
