#!/usr/bin/env node
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { runBrand } from './commands/brand.js';
import { runDoctor } from './commands/doctor.js';
import { runGithub } from './commands/github.js';
import { runInit } from './commands/init.js';
import type { CommandContext, OutputFormat, ProfileOption } from './core/types.js';

const VERSION = '0.1.0';

const HELP = `oss-ready — audit and polish existing repositories for open-source readiness

Usage:
  oss-ready <command> [options]

Commands:
  doctor   Audit the repository and print a readiness report
  init     Generate missing OSS files (community files, CI, Dependabot)
  brand    Generate simple SVG branding assets
  github   Print suggested GitHub repository settings (nothing is executed)

Common options:
  --cwd <path>       Repository to inspect (default: current directory)
  --dry-run          Show planned changes without writing anything
  --format <fmt>     Output format: text | json (default: text)
  --force            Overwrite existing files (init, brand)
  --yes              Skip confirmations
  --profile <p>      library | cli | github-action | web-app | node | python | rust | auto

Command options:
  brand    --name <name> --tagline <tagline>
  github   --print-gh-commands

Exit codes:
  0  success
  1  failed checks or invalid arguments
  2  unexpected internal error
`;

const PROFILES: ReadonlySet<string> = new Set([
  'library',
  'cli',
  'github-action',
  'web-app',
  'node',
  'python',
  'rust',
  'auto',
]);

const VALUE_FLAGS: ReadonlySet<string> = new Set(['cwd', 'format', 'profile', 'name', 'tagline']);
const BOOLEAN_FLAGS: ReadonlySet<string> = new Set([
  'dry-run',
  'force',
  'yes',
  'print-gh-commands',
  'help',
  'version',
]);

interface ParsedArgs {
  command?: string;
  flags: Map<string, string | boolean>;
  errors: string[];
}

export function parseArgs(argv: string[]): ParsedArgs {
  const parsed: ParsedArgs = { flags: new Map(), errors: [] };
  let i = 0;
  while (i < argv.length) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      if (parsed.command === undefined) parsed.command = arg;
      else parsed.errors.push(`Unexpected argument: ${arg}`);
      i += 1;
      continue;
    }
    const body = arg.slice(2);
    const eq = body.indexOf('=');
    const name = eq === -1 ? body : body.slice(0, eq);
    if (VALUE_FLAGS.has(name)) {
      let value: string | undefined;
      if (eq !== -1) {
        value = body.slice(eq + 1);
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        value = argv[i + 1];
        i += 1;
      }
      if (value === undefined) parsed.errors.push(`Flag --${name} requires a value`);
      else parsed.flags.set(name, value);
    } else if (BOOLEAN_FLAGS.has(name)) {
      parsed.flags.set(name, true);
    } else {
      parsed.errors.push(`Unknown flag: --${name}`);
    }
    i += 1;
  }
  return parsed;
}

function buildContext(parsed: ParsedArgs): { context: CommandContext; errors: string[] } {
  const errors: string[] = [];
  const cwd = resolve(String(parsed.flags.get('cwd') ?? process.cwd()));
  if (!existsSync(cwd)) errors.push(`Directory not found: ${cwd}`);

  const format = String(parsed.flags.get('format') ?? 'text');
  if (format !== 'text' && format !== 'json') {
    errors.push(`Invalid --format: ${format} (expected text or json)`);
  }

  const profile = String(parsed.flags.get('profile') ?? 'auto');
  if (!PROFILES.has(profile)) {
    errors.push(`Invalid --profile: ${profile}`);
  }

  return {
    errors,
    context: {
      cwd,
      dryRun: parsed.flags.get('dry-run') === true,
      format: format as OutputFormat,
      force: parsed.flags.get('force') === true,
      yes: parsed.flags.get('yes') === true,
      profile: profile as ProfileOption,
    },
  };
}

export function run(argv: string[]): number {
  const parsed = parseArgs(argv);

  if (parsed.flags.get('version') === true) {
    console.log(VERSION);
    return 0;
  }
  if (parsed.command === undefined || parsed.flags.get('help') === true) {
    console.log(HELP);
    return parsed.command === undefined && parsed.flags.get('help') !== true ? 1 : 0;
  }

  const { context, errors } = buildContext(parsed);
  const allErrors = [...parsed.errors, ...errors];
  if (allErrors.length > 0) {
    for (const error of allErrors) console.error(`Error: ${error}`);
    console.error('\nRun `oss-ready --help` for usage.');
    return 1;
  }

  switch (parsed.command) {
    case 'doctor':
      return runDoctor(context);
    case 'init':
      return runInit(context);
    case 'brand':
      return runBrand({
        ...context,
        name: parsed.flags.has('name') ? String(parsed.flags.get('name')) : undefined,
        tagline: parsed.flags.has('tagline') ? String(parsed.flags.get('tagline')) : undefined,
      });
    case 'github':
      return runGithub({
        ...context,
        printGhCommands: parsed.flags.get('print-gh-commands') === true,
      });
    default:
      console.error(`Error: unknown command: ${parsed.command}`);
      console.error('\nRun `oss-ready --help` for usage.');
      return 1;
  }
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (error) {
  // Normal user errors are handled above; anything reaching here is a bug.
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Unexpected error: ${message}`);
  console.error('Please report this at the oss-ready issue tracker.');
  process.exitCode = 2;
}
