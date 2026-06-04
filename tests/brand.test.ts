import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  generateLogoSvg,
  generateSocialPreviewSvg,
  inferBranding,
} from '../src/core/brand.js';
import { runBrand, UPLOAD_INSTRUCTIONS } from '../src/commands/brand.js';
import { detectProject } from '../src/core/detect.js';
import { makeTmpCopy } from './helpers.js';

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

const baseContext = {
  dryRun: false,
  format: 'json' as const,
  force: false,
  yes: false,
  profile: 'auto' as const,
};

describe('generateSocialPreviewSvg', () => {
  const svg = generateSocialPreviewSvg({ name: 'demo', tagline: 'A demo project', label: 'typescript' });

  it('uses the GitHub-recommended 1280x640 canvas', () => {
    expect(svg).toContain('width="1280"');
    expect(svg).toContain('height="640"');
  });

  it('shows name, tagline, and label', () => {
    expect(svg).toContain('>demo</text>');
    expect(svg).toContain('A demo project');
    expect(svg).toContain('typescript');
  });

  it('escapes XML special characters', () => {
    const escaped = generateSocialPreviewSvg({ name: 'a & b', tagline: '<cool>', label: 'x' });
    expect(escaped).toContain('a &amp; b');
    expect(escaped).toContain('&lt;cool&gt;');
    expect(escaped).not.toContain('<cool>');
  });

  it('references no external fonts or assets', () => {
    expect(svg).not.toContain('<image');
    expect(svg).not.toContain('@import');
    expect(svg).not.toContain('url(http');
    expect(svg).toContain('system-ui');
  });

  it('is deterministic for the same name', () => {
    const again = generateSocialPreviewSvg({ name: 'demo', tagline: 'A demo project', label: 'typescript' });
    expect(again).toBe(svg);
  });
});

describe('generateLogoSvg', () => {
  it('renders project initials', () => {
    expect(generateLogoSvg('oss-ready')).toContain('>OR</text>');
    expect(generateLogoSvg('demo')).toContain('>D</text>');
  });
});

describe('inferBranding', () => {
  it('takes name and tagline from the manifest', () => {
    const info = detectProject(makeAndTrack('node-lib'));
    const branding = inferBranding(info);
    expect(branding.name).toBe('fixture-node-lib');
    expect(branding.tagline).toContain('utility library');
    expect(branding.label).toBe('typescript');
  });

  it('prefers explicit overrides', () => {
    const info = detectProject(makeAndTrack('node-lib'));
    const branding = inferBranding(info, { name: 'My Project', tagline: 'A tiny CLI' });
    expect(branding.name).toBe('My Project');
    expect(branding.tagline).toBe('A tiny CLI');
  });
});

function makeAndTrack(fixture: string): string {
  const { root, cleanup } = makeTmpCopy(fixture);
  cleanups.push(cleanup);
  return root;
}

describe('runBrand', () => {
  it('writes both SVG assets', () => {
    const root = makeAndTrack('generic');
    const code = runBrand({ ...baseContext, cwd: root });
    expect(code).toBe(0);
    expect(existsSync(join(root, 'assets/logo.svg'))).toBe(true);
    const preview = readFileSync(join(root, 'assets/social-preview.svg'), 'utf8');
    expect(preview).toContain('width="1280"');
  });

  it('writes nothing under --dry-run', () => {
    const root = makeAndTrack('generic');
    runBrand({ ...baseContext, cwd: root, dryRun: true });
    expect(existsSync(join(root, 'assets'))).toBe(false);
  });

  it('explains converting the SVG to PNG instead of uploading it directly', () => {
    expect(UPLOAD_INSTRUCTIONS).toContain('cannot be uploaded directly');
    expect(UPLOAD_INSTRUCTIONS).toContain('assets/social-preview.png');
    expect(UPLOAD_INSTRUCTIONS).toContain('PNG, JPG, or GIF');
  });

  it('does not overwrite existing assets without --force', () => {
    const root = makeAndTrack('generic');
    runBrand({ ...baseContext, cwd: root });
    const original = readFileSync(join(root, 'assets/logo.svg'), 'utf8');
    runBrand({ ...baseContext, cwd: root, name: 'Different Name' });
    expect(readFileSync(join(root, 'assets/logo.svg'), 'utf8')).toBe(original);
  });

  it('shows conversion guidance when the SVG already exists and is skipped', () => {
    const root = makeAndTrack('generic');
    runBrand({ ...baseContext, cwd: root }); // first run creates the assets
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      runBrand({ ...baseContext, cwd: root, format: 'text' });
      const output = spy.mock.calls.map((call) => call.join(' ')).join('\n');
      expect(output).toContain('Skipped assets/social-preview.svg');
      expect(output).toContain('rsvg-convert');
      expect(output).toContain('assets/social-preview.png');
    } finally {
      spy.mockRestore();
    }
  });

  it('shows conversion guidance under --dry-run', () => {
    const root = makeAndTrack('generic');
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      runBrand({ ...baseContext, cwd: root, dryRun: true, format: 'text' });
      const output = spy.mock.calls.map((call) => call.join(' ')).join('\n');
      expect(output).toContain('rsvg-convert');
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps the JSON output shape unchanged', () => {
    const root = makeAndTrack('generic');
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      runBrand({ ...baseContext, cwd: root });
      const parsed = JSON.parse(spy.mock.calls[0][0] as string);
      expect(Object.keys(parsed).sort()).toEqual(['branding', 'dryRun', 'result']);
      expect(Object.keys(parsed.result).sort()).toEqual(['created', 'skipped', 'suggestions']);
    } finally {
      spy.mockRestore();
    }
  });
});
