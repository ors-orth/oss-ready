import { detectProject, readPackageJson } from '../core/detect.js';
import { buildGithubSuggestions, type GithubSuggestions } from '../core/github.js';
import type { CommandContext } from '../core/types.js';

export interface GithubOptions extends CommandContext {
  printGhCommands: boolean;
}

function renderText(suggestions: GithubSuggestions, printGhCommands: boolean): string {
  const lines: string[] = ['Suggested GitHub settings', ''];
  for (const { setting, value, reason } of suggestions.settings) {
    lines.push(`  ${setting}: ${value}`);
    lines.push(`    ${reason}`);
  }
  if (printGhCommands) {
    lines.push('', 'Run these gh commands to apply (review first — nothing is executed for you):', '');
    for (const command of suggestions.ghCommands) {
      lines.push(`  ${command}`);
    }
  } else {
    lines.push('', 'Tip: pass --print-gh-commands to get ready-to-run gh commands.');
  }
  return lines.join('\n');
}

export function runGithub(options: GithubOptions): number {
  const info = detectProject(options.cwd, options.profile);
  const pkg = readPackageJson(info.root);
  const suggestions = buildGithubSuggestions(info, pkg);

  if (options.format === 'json') {
    console.log(JSON.stringify(suggestions, null, 2));
  } else {
    console.log(renderText(suggestions, options.printGhCommands));
  }
  return 0;
}
