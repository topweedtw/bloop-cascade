import { describe, expect, it } from 'vitest';
import { findCoreViolations, findForbiddenApiViolations, findImportBoundaryViolations } from './helpers/core-guard';

const coreFiles = import.meta.glob<string>('../src/core/**/*.{ts,tsx,mts,cts}', { query: '?raw', import: 'default', eager: true });
const productFiles = {
  ...import.meta.glob<string>('../src/**/*.{ts,css}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../index.html', { query: '?raw', import: 'default', eager: true }),
};

/** Glob keys look like `../src/core/engine.ts`; the guard expects repo-relative `src/core/engine.ts`. */
const coreSources: Record<string, string> = Object.fromEntries(
  Object.entries(coreFiles).map(([key, source]) => [key.replace(/^\.\.\//, ''), source]),
);

/** Every TypeScript source extension Vite can load from src/core/ (must match the core glob above). */
const CORE_EXTENSIONS = ['ts', 'tsx', 'mts', 'cts'] as const;

const PROHIBITED_IP_PATTERN = /puyo|\b(?:sega|compile)\b/gi;

describe('repository architectural and IP invariants', () => {
  it('finds core and product source files', () => {
    expect(Object.keys(coreFiles).length).toBeGreaterThan(0);
    expect(Object.keys(coreSources).every(file => file.startsWith('src/core/'))).toBe(true);
    expect(Object.keys(coreSources).every(file => new RegExp(`\\.(${CORE_EXTENSIONS.join('|')})$`).test(file))).toBe(true);
    expect(Object.keys(productFiles).length).toBeGreaterThan(Object.keys(coreFiles).length);
  });

  it('keeps src/core free of DOM, timers, wall clock, and Math.random', () => {
    expect(findForbiddenApiViolations(coreSources)).toEqual([]);
  });

  it('keeps src/core imports strictly within src/core', () => {
    expect(findImportBoundaryViolations(coreSources)).toEqual([]);
  });

  it.each(CORE_EXTENSIONS)('checks src/core/*.%s files for forbidden APIs and imports', ext => {
    const rng = 'export class SeededRng { next(): number { return 0; } }\n';
    const clean = { 'src/core/rng.ts': rng, [`src/core/fixture.${ext}`]: "import { SeededRng } from './rng';\nexport const r = new SeededRng().next();\n" };
    expect(findCoreViolations(clean)).toEqual([]);

    const dirty = {
      'src/core/rng.ts': rng,
      'src/ui/x.ts': 'export const x = 1;\n',
      [`src/core/fixture.${ext}`]: "import { x } from '../ui/x';\nexport const r = Math.random() + x;\n",
    };
    const violations = findCoreViolations(dirty);
    expect(violations).toHaveLength(2);
    expect(violations.some(v => v.startsWith(`src/core/fixture.${ext}:2: forbidden "Math.random"`))).toBe(true);
    expect(violations.some(v => v.startsWith(`src/core/fixture.${ext}:1: forbidden import "../ui/x"`))).toBe(true);
  });

  it('keeps prohibited commercial franchise names out of product code, styles, comments, and HTML', () => {
    const violations: string[] = [];
    for (const [file, raw] of Object.entries(productFiles)) {
      const found = new Set(Array.from(raw.matchAll(PROHIBITED_IP_PATTERN), m => m[0].toLowerCase()));
      for (const term of found) {
        violations.push(
          `${file}: prohibited term "${term}" — use "blob" for pieces and "garbage" for nuisance blocks (see SPEC.md).`,
        );
      }
    }
    expect(violations).toEqual([]);
  });
});
