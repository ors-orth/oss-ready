# oss-ready

![npm](https://img.shields.io/badge/npm-oss--ready-cb3837) ![node](https://img.shields.io/badge/node-%3E%3D18-brightgreen) ![license](https://img.shields.io/badge/license-MIT-blue)

A CLI that audits and polishes existing repositories for open-source readiness.

![oss-ready social preview](assets/social-preview.svg)

`oss-ready` is like a repository makeover tool for open-source maintainers. It does not create a new app. It looks at an existing repo and asks:

> "Is this project ready for strangers to discover it, trust it, use it, contribute to it, and maintain it safely?"

Then it generates the missing pieces with minimal, reviewable changes.

## What it checks and fixes

- **Repository basics** — README, LICENSE, project metadata
- **README quality** — title, description, installation, usage, badges, visuals
- **Community files** — CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, issue & PR templates
- **GitHub Actions** — CI presence, least-privilege permissions, dangerous patterns
- **Dependabot** — config presence and ecosystem coverage
- **Branding** — simple SVG logo and a social-preview base (export to PNG for GitHub)
- **GitHub metadata** — suggested description, topics, and repository settings
- **AI-agent readiness** — optionally suggests an `AGENTS.md` (never affects the score)

## Installation

```bash
npm install -g oss-ready
```

Or run it without installing:

```bash
npx oss-ready doctor
```

Requires Node.js >= 18.

## Usage

```bash
cd your-repository

# 1. Audit the repository
oss-ready doctor

# 2. Preview the files that would be generated
oss-ready init --dry-run

# 3. Generate the missing files
oss-ready init

# 4. Generate branding assets
oss-ready brand

# 5. Review suggested GitHub settings
oss-ready github --print-gh-commands
```

### Example doctor output

```
OSS Readiness Report

Repository: my-lib
Profile: library
Score: 67/100

✓ README.md found
✓ LICENSE found
! README has no usage or quickstart section
! README has no badges
✗ CONTRIBUTING.md missing
✗ SECURITY.md missing
✗ Dependabot config missing
! CI workflow exists but does not set permissions
! package.json has no repository field

Suggested next steps:
1. Generate missing OSS files — `oss-ready init --dry-run`
2. Generate branding assets — `oss-ready brand --dry-run`
3. Review suggested GitHub settings — `oss-ready github --print-gh-commands`
```

## Command reference

All commands support `--cwd <path>`, `--dry-run`, and `--format text|json`.
`init` and `brand` also support `--force`; project detection can be pinned with
`--profile library|cli|github-action|web-app|node|python|rust|auto` (default `auto`).

### `oss-ready doctor`

Audits the repository and prints a readiness report with a transparent 0–100 score:

| Category | Points |
| --- | --- |
| README | 25 |
| License | 10 |
| Community files | 20 |
| Automation (CI + Dependabot) | 20 |
| Package metadata | 15 |
| Branding & discoverability | 10 |

A pass earns full credit, a warning half, a failure none. Categories that do
not apply to the repository (e.g. package metadata in a generic repo) award
full credit. Exit code is `1` when any check fails.

The workflow audit also flags dangerous patterns: `pull_request_target`,
`contents: write`, `id-token: write`, direct `git push`, and custom secrets
referenced in pull-request workflows.

### `oss-ready init`

Generates missing OSS files, tailored to the detected project type and
package manager (npm / pnpm / yarn / bun / poetry / uv / cargo):

- `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`
- `.github/PULL_REQUEST_TEMPLATE.md`
- `.github/ISSUE_TEMPLATE/{bug_report,feature_request,config}.yml`
- `.github/dependabot.yml` (ecosystems matched to the project)
- `.github/workflows/ci.yml` (only when the repo has no workflows yet; runs
  the commands actually found in your project — it never invents a test command)
- `.oss-ready/README.suggested.md` when README sections are missing — your
  README is **never** rewritten automatically

### `oss-ready brand`

Generates simple, dependency-free SVG branding:

- `assets/logo.svg` — gradient tile with the project initials
- `assets/social-preview.svg` — GitHub-friendly 1280×640 preview with the
  project name, tagline, and detected language

```bash
oss-ready brand --name "My Project" --tagline "A tiny CLI for maintainers"
```

When omitted, name and tagline are inferred from `package.json`,
`pyproject.toml`, `Cargo.toml`, the README title, or the folder name.

GitHub's social preview upload only accepts raster images (PNG/JPG/GIF), so
the generated SVG is a *base asset*: convert it first, e.g.

```bash
rsvg-convert -w 1280 -h 640 assets/social-preview.svg -o assets/social-preview.png
```

then upload it manually:
**Repository → Settings → Social preview → Edit → Upload an image.**
`oss-ready` never uploads anything for you, and `doctor` only counts a
PNG/JPG/GIF social preview as passing.

### `oss-ready github`

Inspects the repository and prints suggested GitHub settings. With
`--print-gh-commands` it prints ready-to-run `gh` commands such as:

```bash
gh repo edit --description "..."
gh repo edit --enable-discussions=true
gh repo edit --delete-branch-on-merge=true
gh repo edit --add-topic typescript --add-topic cli
```

Nothing is ever executed for you — the commands are only printed.

## Safety model

- **Existing files are never overwritten by default.** If a target exists, it
  is skipped and reported. Only `--force` overwrites.
- **`--dry-run` writes nothing.** Every command builds a plan first, then
  applies it; with `--dry-run` the plan is only printed. All filesystem writes
  go through a single module that re-checks for existing files.
- **Your README is never rewritten.** Suggestions go to
  `.oss-ready/README.suggested.md` for manual review.
- **GitHub settings are never mutated.** `oss-ready github` only prints
  suggestions.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | Failed checks or invalid arguments |
| 2 | Unexpected internal error |

## Development

```bash
npm install
npm run lint
npm test
npm run build

node dist/cli.js doctor --cwd fixtures/node-cli
```

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for how to
get started, and [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

## Roadmap

- `oss-ready doctor --fix` to apply safe fixes in one step
- PNG export for the social preview
- Optional GitHub API integration (apply settings with confirmation)
- More profiles (Go, monorepos) and i18n templates
- Badge generation and README section auto-insertion (opt-in)

## License

[MIT](LICENSE)
