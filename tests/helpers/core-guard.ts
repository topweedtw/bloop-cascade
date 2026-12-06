/**
 * Static purity guard for src/core/.
 *
 * Pure functions only (no fs / import.meta.glob) so the guard can be exercised with
 * in-memory fixtures. Keys are repo-relative posix paths such as `src/core/engine.ts`;
 * only files under `src/core/` are checked, other entries are treated as context.
 */

export type SourceFiles = Readonly<Record<string, string>>;

const CORE_PREFIX = 'src/core/';

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

const FORBIDDEN_CORE_PATTERNS: readonly { pattern: RegExp; fix: string }[] = [
  {
    pattern: /\bMath\.random\b/g,
    fix: 'Use SeededRng from src/core/rng.ts instead of Math.random() so src/core stays deterministic.',
  },
  {
    pattern: /\b(?:Date\.now|new\s+Date)\b/g,
    fix: 'Do not read wall-clock time in src/core/; pass elapsed time or ticks from src/ui/ instead.',
  },
  {
    pattern: /\b(?:window|document|localStorage|sessionStorage|navigator|location|performance|matchMedia|setTimeout|setInterval|clearTimeout|clearInterval|requestAnimationFrame|cancelAnimationFrame)\b/g,
    fix: 'src/core/ must stay pure and DOM/timer-free (also enforced by tsconfig.core.json); move browser/timer code to src/ui/.',
  },
];

function coreEntries(files: SourceFiles): [string, string][] {
  return Object.entries(files).filter(([file]) => file.startsWith(CORE_PREFIX));
}

/** Forbidden DOM / timer / wall-clock / Math.random usage inside src/core/. */
export function findForbiddenApiViolations(files: SourceFiles): string[] {
  const violations: string[] = [];
  for (const [file, raw] of coreEntries(files)) {
    const code = stripComments(raw);
    for (const { pattern, fix } of FORBIDDEN_CORE_PATTERNS) {
      const found = new Set(Array.from(code.matchAll(pattern), m => m[0]));
      for (const token of found) violations.push(`${file}: forbidden "${token}" — ${fix}`);
    }
  }
  return violations;
}

/** Imports from src/core/ that leave src/core/. */
export function findImportBoundaryViolations(files: SourceFiles): string[] {
  const violations: string[] = [];
  const importRe = /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const [file, raw] of coreEntries(files)) {
    const code = stripComments(raw);
    for (const match of code.matchAll(importRe)) {
      const specifier = match[1] ?? match[2] ?? '';
      if (!specifier.startsWith('./')) {
        violations.push(
          `${file}: forbidden import "${specifier}" — src/core/ must only import relative sibling modules inside src/core/.`,
        );
      }
    }
  }
  return violations;
}

/** All src/core/ purity violations (forbidden APIs + import boundary). Empty array means clean. */
export function findCoreViolations(files: SourceFiles): string[] {
  return [...findForbiddenApiViolations(files), ...findImportBoundaryViolations(files)];
}
