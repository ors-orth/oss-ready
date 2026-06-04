# AGENTS.md

Guidance for AI coding agents working in this repository.

## What this project is

`oss-ready` is a zero-runtime-dependency TypeScript CLI (ESM, Node >= 18)
that audits and polishes existing repositories for open-source readiness.
It is an auditing/generation tool for existing repos, **not** a scaffolder.

## Commands

```bash
npm install        # install dev dependencies
npm run lint       # eslint + tsc --noEmit
npm test           # vitest run
npm run build      # tsup → dist/cli.js
```

Run the CLI locally after building:

```bash
node dist/cli.js doctor --cwd fixtures/node-cli
```

## Architecture

- `src/cli.ts` — argument parsing, dispatch, exit codes (0 ok, 1 failed
  checks / bad args, 2 unexpected error). No business logic here.
- `src/commands/*` — one file per command (`doctor`, `init`, `brand`,
  `github`). Commands build data, then render text or JSON.
- `src/core/detect.ts` — filesystem-only project detection → `ProjectInfo`.
- `src/core/plan.ts` + `src/core/write.ts` — commands build a
  `PlannedChange[]` first, then `applyPlan` executes it. **All filesystem
  writes go through `write.ts`**; this is what makes `--dry-run` reliable.
- `src/core/score.ts` — deterministic weighted scoring for `doctor`.
- `src/core/templates.ts`, `readme.ts`, `workflows.ts`, `brand.ts`,
  `github.ts` — pure content generators and analyzers.
- `tests/` — Vitest suites; `fixtures/` are sample repos copied to temp
  directories before any write test.

## Invariants — do not break these

1. Never overwrite user files without `--force` (enforced in both `plan.ts`
   and `write.ts`).
2. `--dry-run` must not write anything.
3. The README of an audited repo is never rewritten; suggestions go to
   `.oss-ready/README.suggested.md`.
4. `oss-ready github` only prints commands, never executes them.
5. Detection and scoring must stay deterministic (no randomness, no network).
6. No runtime dependencies — keep the dependency budget at zero unless
   clearly justified.

## Conventions

- ESM with `.js` extensions on relative imports (NodeNext resolution).
- Explicit types, small modules, no hidden side effects.
- Generated templates must be concise and original — do not paste long
  third-party templates verbatim.
- Add or update tests for any behavior change; all of the above commands
  must pass before a change is done.
