/**
 * Collects src/core/ from disk for tests/repo.invariants.test.ts.
 *
 * Uses node:fs instead of Vite's `import.meta.glob`, which skips dot files and dot directories
 * (`src/core/.hidden.ts`, `src/core/.secret/evil.ts`) although tsc and Vite build them.
 */

import fs from 'node:fs';
import path from 'node:path';

/** Source extensions the purity guard can type-check (same as in core-guard.ts). */
const CORE_SOURCE_EXTENSION = /\.(ts|tsx|mts|cts)$/;

/**
 * Every file below `dir`, recursively, including dot files and dot directories, as posix paths
 * relative to `root`. Symbolic links are listed as entries and never followed, so a linked
 * directory shows up as a (non-TypeScript) file instead of being skipped.
 */
export function listFiles(root: string, dir: string): string[] {
  const files: string[] = [];
  const visit = (abs: string) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const child = path.join(abs, entry.name);
      if (entry.isDirectory()) visit(child);
      else files.push(path.relative(root, child).split(path.sep).join('/'));
    }
  };
  visit(path.join(root, dir));
  return files.sort();
}

export interface CoreFiles {
  /** `.ts/.tsx/.mts/.cts` files under src/core/, keyed by repo-relative posix path. */
  readonly sources: Record<string, string>;
  /** Every other file under src/core/ (JavaScript, assets, ...). */
  readonly others: readonly string[];
}

/** Reads src/core/ below `repoRoot`. */
export function collectCoreFiles(repoRoot: string): CoreFiles {
  const sources: Record<string, string> = {};
  const others: string[] = [];
  for (const file of listFiles(repoRoot, 'src/core')) {
    if (CORE_SOURCE_EXTENSION.test(file)) sources[file] = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    else others.push(file);
  }
  return { sources, others };
}
