import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function fixturePath(name: string): string {
  return fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));
}

/** Copy a fixture into a fresh temp directory so tests can write safely. */
export function makeTmpCopy(fixture: string): { root: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'oss-ready-test-'));
  cpSync(fixturePath(fixture), root, { recursive: true });
  return {
    root,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}
