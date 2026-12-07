/**
 * Collects src/core/ from disk for tests/repo.invariants.test.ts.
 *
 * Uses node:fs instead of Vite's `import.meta.glob`, which skips dot files and dot directories
 * (`src/core/.hidden.ts`, `src/core/.secret/evil.ts`) although tsc and Vite build them.
 *
 * Known limitations (round-6 residual, not blocking): a symlink whose link name is `.js` (or
 * another non-source extension) but whose real path is a `.ts` source is classified by the real
 * path, so the link name itself does not appear in `others`. A sibling file `src/core.ts` that
 * could shadow `import '.'` sits outside this collector's `src/core/` tree.
 */

import fs from 'node:fs';
import path from 'node:path';

/** Source extensions the purity guard can type-check (same as in core-guard.ts). */
const CORE_SOURCE_EXTENSION = /\.(ts|tsx|mts|cts)$/;

/**
 * Every file below `dir`, recursively, including dot files and dot directories, as posix paths
 * relative to `root`. Symbolic links are listed as entries and never followed, so a linked
 * directory shows up as an entry instead of being skipped (collectCoreFiles checks its real path).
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
  /**
   * `.ts/.tsx/.mts/.cts` files under src/core/, keyed by repo-relative posix path. A symbolic link
   * that stays inside src/core/ is keyed by its real path (tsc, Vite and Node ESM resolve its
   * relative imports from there), so it is analysed once, at the location that is actually loaded.
   */
  readonly sources: Record<string, string>;
  /** Every other file under src/core/ (JavaScript, assets, ...), by real path. */
  readonly others: readonly string[];
  /** Symbolic links under src/core/ whose real path leaves src/core/ (or cannot be resolved). */
  readonly violations: readonly string[];
}

const FIX_SYMLINK =
  'tsc, Vite and Node ESM load a linked file from its real path and resolve its imports from there; keep the file itself in src/core/.';

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

/**
 * Reads src/core/ below `repoRoot`. Every entry is mapped to its real path (relative to the real
 * repo root): a symbolic link (file or directory) whose real path leaves src/core/ is a violation
 * and is not read; a link that stays inside src/core/ is not followed, because its target is
 * already collected under its real path.
 */
export function collectCoreFiles(repoRoot: string): CoreFiles {
  const sources: Record<string, string> = {};
  const others = new Set<string>();
  const violations: string[] = [];
  const realRoot = fs.realpathSync(repoRoot);
  for (const file of listFiles(repoRoot, 'src/core')) {
    const abs = path.join(repoRoot, file);
    let real: string;
    try {
      real = toPosix(path.relative(realRoot, fs.realpathSync(abs)));
    } catch {
      violations.push(`${file}: forbidden symlink leaving src/core/ (cannot be resolved) — ${FIX_SYMLINK}`);
      continue;
    }
    if (!real.startsWith('src/core/')) {
      violations.push(`${file}: forbidden symlink leaving src/core/ (real path ${real}) — ${FIX_SYMLINK}`);
      continue;
    }
    if (fs.statSync(abs).isDirectory()) continue; // a link to a src/core/ directory: walked at its real path
    if (CORE_SOURCE_EXTENSION.test(real)) sources[real] = fs.readFileSync(abs, 'utf8');
    else others.add(real);
  }
  return { sources, others: [...others].sort(), violations };
}
