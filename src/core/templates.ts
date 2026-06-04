import type { ProjectInfo } from './types.js';

function commandList(info: ProjectInfo): string {
  const entries: Array<[string, string | undefined]> = [
    ['Install dependencies', info.commands.install],
    ['Lint', info.commands.lint],
    ['Typecheck', info.commands.typecheck],
    ['Test', info.commands.test],
    ['Build', info.commands.build],
  ];
  const lines = entries
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([label, command]) => `| ${label} | \`${command}\` |`);
  if (lines.length === 0) {
    return '<!-- TODO: document the development commands for this repository. -->';
  }
  return ['| Task | Command |', '| --- | --- |', ...lines].join('\n');
}

export function contributingMd(info: ProjectInfo): string {
  return `# Contributing to ${info.name}

Thanks for taking the time to contribute!

## Getting started

1. Fork the repository and clone your fork.
2. Create a branch for your change.
3. Make your change, including tests when it affects behavior.
4. Open a pull request with a short description of the motivation.

## Development commands

${commandList(info)}

## Pull request guidelines

- Keep changes focused; smaller pull requests are reviewed faster.
- Add or update tests for behavior changes.
- Update documentation when the public interface changes.
- Make sure the checks above pass locally before pushing.

## Reporting bugs and requesting features

Please use the issue templates. For security problems, follow
[SECURITY.md](SECURITY.md) instead of opening a public issue.
`;
}

export function securityMd(info: ProjectInfo): string {
  return `# Security Policy

## Reporting a vulnerability

Please do **not** report security vulnerabilities through public issues.

Instead, use GitHub's private vulnerability reporting for this repository
(Security tab → "Report a vulnerability"), or contact the maintainers
privately.

When reporting, please include:

- A description of the issue and its impact.
- Steps to reproduce, or a proof of concept if possible.
- Affected versions of ${info.name}, if known.

We will acknowledge your report as soon as possible, usually within a few
days, and keep you informed of the progress towards a fix.

## Supported versions

Security fixes are applied to the latest release.
`;
}

export function codeOfConductMd(info: ProjectInfo): string {
  return `# Code of Conduct

## Our expectations

Everyone participating in the ${info.name} project — in issues, pull
requests, discussions, and other channels — is expected to:

- Be respectful and considerate in language and actions.
- Welcome newcomers and help them get productive.
- Accept constructive feedback gracefully.
- Focus on what is best for the project and its users.

## Unacceptable behavior

- Harassment, discrimination, or personal attacks of any kind.
- Trolling, insulting comments, or sustained disruption.
- Publishing others' private information without permission.
- Any conduct that would be inappropriate in a professional setting.

## Reporting

Report unacceptable behavior privately to the maintainers. Reports are
handled confidentially. Maintainers may remove comments, reject
contributions, or ban contributors who violate this code of conduct.
`;
}

export function pullRequestTemplateMd(info: ProjectInfo): string {
  const testCommand = info.commands.test ? ` (\`${info.commands.test}\`)` : '';
  return `## Summary

<!-- What does this change do, and why? -->

## Changes

-

## Checklist

- [ ] Tests pass locally${testCommand}
- [ ] Documentation updated if needed
- [ ] Linked related issues, if any
`;
}

export function bugReportYml(info: ProjectInfo): string {
  return `name: Bug report
description: Report something that is not working in ${info.name}
title: "bug: "
labels: [bug]
body:
  - type: textarea
    id: what-happened
    attributes:
      label: What happened?
      description: A clear description of the bug.
    validations:
      required: true
  - type: textarea
    id: reproduction
    attributes:
      label: Steps to reproduce
      placeholder: |
        1. Run ...
        2. See error ...
    validations:
      required: true
  - type: textarea
    id: expected
    attributes:
      label: Expected behavior
    validations:
      required: true
  - type: textarea
    id: environment
    attributes:
      label: Environment
      placeholder: |
        - OS:
        - Version of ${info.name}:
    validations:
      required: false
`;
}

export function featureRequestYml(info: ProjectInfo): string {
  return `name: Feature request
description: Suggest an idea for ${info.name}
title: "feat: "
labels: [enhancement]
body:
  - type: textarea
    id: problem
    attributes:
      label: What problem does this solve?
      description: Describe the problem or use case.
    validations:
      required: true
  - type: textarea
    id: solution
    attributes:
      label: Proposed solution
    validations:
      required: true
  - type: textarea
    id: alternatives
    attributes:
      label: Alternatives considered
    validations:
      required: false
`;
}

export function issueConfigYml(): string {
  return `blank_issues_enabled: false
`;
}

export function dependabotYml(info: ProjectInfo): string {
  const ecosystems: string[] = ['github-actions'];
  if (info.manifests.packageJson) ecosystems.push('npm');
  if (info.manifests.pyprojectToml || info.manifests.requirementsTxt || info.manifests.setupPy) {
    ecosystems.push('pip');
  }
  if (info.manifests.cargoToml) ecosystems.push('cargo');

  const updates = ecosystems
    .map(
      (ecosystem) => `  - package-ecosystem: "${ecosystem}"
    directory: "/"
    schedule:
      interval: weekly`,
    )
    .join('\n');

  return `version: 2
updates:
${updates}
`;
}
