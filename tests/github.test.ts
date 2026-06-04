import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectProject, readPackageJson } from '../src/core/detect.js';
import { buildGithubSuggestions, inferTopics, sanitizeTopic } from '../src/core/github.js';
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

describe('sanitizeTopic', () => {
  it('lowercases and strips invalid characters', () => {
    expect(sanitizeTopic('TypeScript')).toBe('typescript');
    expect(sanitizeTopic('My Topic!')).toBe('my-topic');
    expect(sanitizeTopic('--weird--')).toBe('weird');
  });
});

describe('buildGithubSuggestions', () => {
  const root = fixturePath('node-lib');
  const info = detectProject(root);
  const pkg = readPackageJson(root);
  const suggestions = buildGithubSuggestions(info, pkg);

  it('suggests a description command from the manifest', () => {
    expect(suggestions.ghCommands).toContain(
      'gh repo edit --description "A tiny utility library fixture used by oss-ready tests."',
    );
  });

  it('suggests a homepage command', () => {
    expect(suggestions.ghCommands).toContain(
      'gh repo edit --homepage "https://example.com/fixture-node-lib"',
    );
  });

  it('suggests repository hygiene settings', () => {
    expect(suggestions.ghCommands).toContain('gh repo edit --enable-issues=true');
    expect(suggestions.ghCommands).toContain('gh repo edit --delete-branch-on-merge=true');
    expect(suggestions.ghCommands).toContain('gh repo edit --enable-squash-merge=true');
  });

  it('infers topics from languages, profile, and keywords', () => {
    const topics = inferTopics(info, pkg);
    expect(topics).toContain('typescript');
    expect(topics).toContain('library');
    expect(topics).toContain('fixture');
    const topicCommand = suggestions.ghCommands.find((c) => c.includes('--add-topic'));
    expect(topicCommand).toContain('--add-topic typescript');
  });

  it('only suggests commands and never executes anything', () => {
    // Every suggestion is a plain string starting with `gh repo edit`.
    for (const command of suggestions.ghCommands) {
      expect(command.startsWith('gh repo edit ')).toBe(true);
    }
  });

  it('escapes quotes in descriptions', () => {
    const quoted = buildGithubSuggestions({ ...info, description: 'say "hi"' }, pkg);
    expect(quoted.ghCommands[0]).toBe('gh repo edit --description "say \\"hi\\""');
  });

  it('does not present an SVG as an uploadable social preview', () => {
    const tmpRoot = tmpFixture('generic');
    mkdirSync(join(tmpRoot, 'assets'), { recursive: true });
    writeFileSync(join(tmpRoot, 'assets/social-preview.svg'), '<svg/>');
    const result = buildGithubSuggestions(detectProject(tmpRoot));
    const preview = result.settings.find((s) => s.setting === 'Social preview');
    expect(preview?.value).not.toBe('assets/social-preview.svg');
    expect(preview?.value).toContain('convert');
  });

  it('lists a raster social preview as ready to upload', () => {
    const tmpRoot = tmpFixture('generic');
    mkdirSync(join(tmpRoot, 'assets'), { recursive: true });
    writeFileSync(join(tmpRoot, 'assets/social-preview.png'), 'fake-png');
    const result = buildGithubSuggestions(detectProject(tmpRoot));
    const preview = result.settings.find((s) => s.setting === 'Social preview');
    expect(preview?.value).toBe('assets/social-preview.png');
  });
});
