import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectProject } from '../src/core/detect.js';
import { analyzeReadme, buildSuggestedReadme } from '../src/core/readme.js';
import { fixturePath } from './helpers.js';

describe('analyzeReadme', () => {
  it('reports a missing README', () => {
    const analysis = analyzeReadme(undefined);
    expect(analysis.exists).toBe(false);
    expect(analysis.missingSections).toContain('installation');
  });

  it('recognizes a complete README', () => {
    const contents = readFileSync(join(fixturePath('node-lib'), 'README.md'), 'utf8');
    const analysis = analyzeReadme(contents);
    expect(analysis.exists).toBe(true);
    expect(analysis.hasTitle).toBe(true);
    expect(analysis.hasDescription).toBe(true);
    expect(analysis.hasInstallation).toBe(true);
    expect(analysis.hasUsage).toBe(true);
    expect(analysis.hasLicenseSection).toBe(true);
    expect(analysis.hasContributingSection).toBe(true);
    expect(analysis.hasBadges).toBe(true);
    expect(analysis.hasVisual).toBe(true);
    expect(analysis.missingSections).toEqual([]);
  });

  it('finds missing sections in a title-only README', () => {
    const analysis = analyzeReadme('# just-a-title\n');
    expect(analysis.hasTitle).toBe(true);
    expect(analysis.missingSections).toContain('description');
    expect(analysis.missingSections).toContain('installation');
    expect(analysis.missingSections).toContain('usage');
  });

  it('does not count shields badges as a screenshot', () => {
    const contents = '# x\n\n![ci](https://img.shields.io/badge/ci-ok-green)\n';
    const analysis = analyzeReadme(contents);
    expect(analysis.hasBadges).toBe(true);
    expect(analysis.hasVisual).toBe(false);
  });
});

describe('buildSuggestedReadme', () => {
  it('includes the expected sections and detected commands', () => {
    const info = detectProject(fixturePath('node-lib'));
    const readme = buildSuggestedReadme(info);
    for (const heading of ['## Installation', '## Usage', '## Development', '## Contributing', '## Security', '## License']) {
      expect(readme).toContain(heading);
    }
    expect(readme).toContain('npm install fixture-node-lib');
    expect(readme).toContain('npm test');
  });

  it('uses a TODO instead of inventing commands for generic repos', () => {
    const info = detectProject(fixturePath('generic'));
    const readme = buildSuggestedReadme(info);
    expect(readme).toContain('TODO');
  });
});
