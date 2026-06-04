import type { ProjectInfo } from './types.js';

export interface ReadmeAnalysis {
  exists: boolean;
  hasTitle: boolean;
  hasDescription: boolean;
  hasInstallation: boolean;
  hasUsage: boolean;
  hasLicenseSection: boolean;
  hasContributingSection: boolean;
  hasBadges: boolean;
  hasVisual: boolean;
  /** Keys of the sections that are missing, in display order. */
  missingSections: string[];
}

const BADGE_URL = /shields\.io|badge/i;

function collectImageUrls(contents: string): string[] {
  const urls: string[] = [];
  for (const match of contents.matchAll(/!\[[^\]]*\]\(\s*([^)\s]+)[^)]*\)/g)) {
    urls.push(match[1]);
  }
  for (const match of contents.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) {
    urls.push(match[1]);
  }
  return urls;
}

function findDescription(contents: string): boolean {
  const lines = contents.split(/\r?\n/);
  let seenTitle = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!seenTitle) {
      if (/^#\s+\S/.test(trimmed)) seenTitle = true;
      continue;
    }
    if (trimmed === '') continue;
    // Stop looking once another section starts.
    if (trimmed.startsWith('##')) return false;
    // Skip badges, images, html and blockquotes.
    if (/^(!\[|\[!\[|<|>)/.test(trimmed)) continue;
    return trimmed.length >= 10;
  }
  return false;
}

export function analyzeReadme(contents: string | undefined): ReadmeAnalysis {
  if (contents === undefined) {
    return {
      exists: false,
      hasTitle: false,
      hasDescription: false,
      hasInstallation: false,
      hasUsage: false,
      hasLicenseSection: false,
      hasContributingSection: false,
      hasBadges: false,
      hasVisual: false,
      missingSections: [
        'title',
        'description',
        'installation',
        'usage',
        'license',
        'contributing',
        'badges',
        'visual',
      ],
    };
  }

  const headings = [...contents.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => m[1].toLowerCase());
  const hasHeading = (pattern: RegExp): boolean => headings.some((h) => pattern.test(h));

  const imageUrls = collectImageUrls(contents);
  const hasBadges = imageUrls.some((url) => BADGE_URL.test(url));
  const hasVisual = imageUrls.some(
    (url) =>
      !BADGE_URL.test(url) &&
      (/\.(png|jpe?g|gif|webp|svg|mp4)([?#]|$)/i.test(url) || /screenshot|demo|preview/i.test(url)),
  );

  const analysis: ReadmeAnalysis = {
    exists: true,
    hasTitle: /^#\s+\S/m.test(contents),
    hasDescription: findDescription(contents),
    hasInstallation: hasHeading(/install|getting started|setup/),
    hasUsage: hasHeading(/usage|quick\s*start|example|getting started/),
    hasLicenseSection: hasHeading(/licen[cs]e/),
    hasContributingSection: hasHeading(/contribut/),
    hasBadges,
    hasVisual,
    missingSections: [],
  };

  const sections: Array<[string, boolean]> = [
    ['title', analysis.hasTitle],
    ['description', analysis.hasDescription],
    ['installation', analysis.hasInstallation],
    ['usage', analysis.hasUsage],
    ['license', analysis.hasLicenseSection],
    ['contributing', analysis.hasContributingSection],
    ['badges', analysis.hasBadges],
    ['visual', analysis.hasVisual],
  ];
  analysis.missingSections = sections.filter(([, present]) => !present).map(([key]) => key);
  return analysis;
}

function installSnippet(info: ProjectInfo): string {
  switch (info.profile) {
    case 'cli':
      return `npm install -g ${info.name}`;
    case 'library':
    case 'node':
    case 'web-app':
      return `npm install ${info.name}`;
    case 'python':
      return `pip install ${info.name}`;
    case 'rust':
      return `cargo add ${info.name}`;
    default:
      return `# TODO: describe how to install or set up ${info.name}`;
  }
}

function developmentSnippet(info: ProjectInfo): string {
  const entries: Array<[string, string | undefined]> = [
    ['Install dependencies', info.commands.install],
    ['Lint', info.commands.lint],
    ['Typecheck', info.commands.typecheck],
    ['Test', info.commands.test],
    ['Build', info.commands.build],
  ];
  const lines = entries
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([label, command]) => `# ${label}\n${command}`);
  if (lines.length === 0) {
    return '# TODO: document how to set up a development environment';
  }
  return lines.join('\n\n');
}

/** Build a full suggested README that the user can review and merge manually. */
export function buildSuggestedReadme(info: ProjectInfo): string {
  const description = info.description ?? 'Short description of what this project does and who it is for.';
  return `# ${info.name}

${description}

<!-- TODO: add badges, e.g. CI status and package version. -->

## Installation

\`\`\`bash
${installSnippet(info)}
\`\`\`

## Usage

\`\`\`bash
# TODO: show the smallest possible working example
\`\`\`

## Development

\`\`\`bash
${developmentSnippet(info)}
\`\`\`

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for how to get started.

## Security

Please report vulnerabilities privately — see [SECURITY.md](SECURITY.md).

## License

See [LICENSE](LICENSE).
`;
}
