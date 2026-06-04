/** Project profile describing how the repository is used. */
export type Profile =
  | 'library'
  | 'cli'
  | 'github-action'
  | 'web-app'
  | 'node'
  | 'python'
  | 'rust'
  | 'generic';

export type ProfileOption = Profile | 'auto';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun' | 'poetry' | 'uv' | 'cargo';

export interface WorkflowFile {
  path: string;
  name?: string;
  contents: string;
}

export interface ProjectCommands {
  install?: string;
  lint?: string;
  test?: string;
  build?: string;
  typecheck?: string;
}

export interface ProjectInfo {
  root: string;
  name: string;
  description?: string;
  profile: Profile;
  languages: string[];
  packageManager?: PackageManager;
  commands: ProjectCommands;
  manifests: {
    packageJson?: boolean;
    packageLockJson?: boolean;
    pyprojectToml?: boolean;
    requirementsTxt?: boolean;
    setupPy?: boolean;
    cargoToml?: boolean;
  };
  github: {
    workflowsDirExists: boolean;
    workflows: WorkflowFile[];
  };
}

export type Category =
  | 'readme'
  | 'license'
  | 'community'
  | 'automation'
  | 'metadata'
  | 'branding';

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface CheckResult {
  id: string;
  title: string;
  status: CheckStatus;
  message: string;
  fixable: boolean;
  category: Category;
}

export interface Suggestion {
  title: string;
  command?: string;
}

export interface DoctorReport {
  score: number;
  profile: string;
  checks: CheckResult[];
  suggestions: Suggestion[];
}

export type PlannedChange =
  | {
      kind: 'create';
      path: string;
      content: string;
      reason: string;
    }
  | {
      kind: 'skip';
      path: string;
      reason: string;
    }
  | {
      kind: 'suggest';
      title: string;
      detail: string;
    };

export type OutputFormat = 'text' | 'json';

/** Options shared by every command. */
export interface CommandContext {
  cwd: string;
  dryRun: boolean;
  format: OutputFormat;
  force: boolean;
  yes: boolean;
  profile: ProfileOption;
}
