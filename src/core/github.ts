import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { PackageJson } from './detect.js';
import type { ProjectInfo } from './types.js';

export interface GithubSetting {
  setting: string;
  value: string;
  reason: string;
}

export interface GithubSuggestions {
  settings: GithubSetting[];
  topics: string[];
  ghCommands: string[];
}

/** GitHub topics: lowercase, alphanumeric and hyphens, max 35 chars. */
export function sanitizeTopic(topic: string): string {
  return topic
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 35);
}

const PROFILE_TOPICS: Partial<Record<ProjectInfo['profile'], string[]>> = {
  cli: ['cli'],
  library: ['library'],
  'github-action': ['github-actions'],
  'web-app': ['web'],
};

export function inferTopics(info: ProjectInfo, pkg?: PackageJson): string[] {
  const raw = [
    ...info.languages,
    ...(PROFILE_TOPICS[info.profile] ?? []),
    ...(pkg?.keywords ?? []),
  ];
  const topics: string[] = [];
  for (const candidate of raw.map(sanitizeTopic)) {
    if (candidate !== '' && !topics.includes(candidate)) topics.push(candidate);
  }
  return topics.slice(0, 10);
}

function quote(value: string): string {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

/**
 * Build suggested GitHub repository settings. Nothing is executed —
 * the gh commands are only printed for the user to review and run.
 */
export function buildGithubSuggestions(info: ProjectInfo, pkg?: PackageJson): GithubSuggestions {
  const settings: GithubSetting[] = [];
  const ghCommands: string[] = [];

  if (info.description) {
    settings.push({
      setting: 'Description',
      value: info.description,
      reason: 'Shown in search results and the repository header',
    });
    ghCommands.push(`gh repo edit --description ${quote(info.description)}`);
  } else {
    settings.push({
      setting: 'Description',
      value: '(add one)',
      reason: 'No description found in the project manifest',
    });
  }

  if (pkg?.homepage) {
    settings.push({
      setting: 'Homepage',
      value: pkg.homepage,
      reason: 'Links users to documentation or a demo',
    });
    ghCommands.push(`gh repo edit --homepage ${quote(pkg.homepage)}`);
  }

  settings.push(
    {
      setting: 'Issues',
      value: 'enabled',
      reason: 'Let users report bugs and request features',
    },
    {
      setting: 'Discussions',
      value: 'enabled',
      reason: 'Give the community a place for questions and ideas',
    },
    {
      setting: 'Delete branch on merge',
      value: 'enabled',
      reason: 'Keeps the branch list clean',
    },
    {
      setting: 'Squash merge',
      value: 'enabled',
      reason: 'Keeps a linear, readable history',
    },
  );
  ghCommands.push(
    'gh repo edit --enable-issues=true',
    'gh repo edit --enable-discussions=true',
    'gh repo edit --delete-branch-on-merge=true',
    'gh repo edit --enable-squash-merge=true',
  );

  const topics = inferTopics(info, pkg);
  if (topics.length > 0) {
    settings.push({
      setting: 'Topics',
      value: topics.join(', '),
      reason: 'Topics make the repository discoverable',
    });
    ghCommands.push(`gh repo edit ${topics.map((t) => `--add-topic ${t}`).join(' ')}`);
  }

  // GitHub's social preview upload only accepts raster images; an SVG is a
  // base asset that must be converted before it can be uploaded.
  const rasterPreview = [
    'assets/social-preview.png',
    'assets/social-preview.jpg',
    'assets/social-preview.jpeg',
    'assets/social-preview.gif',
  ].find((path) => existsSync(join(info.root, path)));
  const hasSvgPreview = existsSync(join(info.root, 'assets/social-preview.svg'));
  settings.push({
    setting: 'Social preview',
    value:
      rasterPreview ??
      (hasSvgPreview
        ? 'assets/social-preview.svg found — convert it to PNG/JPG first (GitHub does not accept SVG uploads)'
        : '(generate a base with `oss-ready brand`, then export it as PNG)'),
    reason:
      'Shown when the repository is shared on social media. Upload manually: Settings → Social preview (PNG/JPG/GIF only)',
  });

  return { settings, topics, ghCommands };
}
