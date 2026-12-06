import { describe, expect, it } from 'vitest';
import { findForbiddenApiViolations, findImportBoundaryViolations } from './helpers/core-guard';

const coreFiles = import.meta.glob<string>('../src/core/**/*.ts', { query: '?raw', import: 'default', eager: true });
const productFiles = {
  ...import.meta.glob<string>('../src/**/*.{ts,css}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../index.html', { query: '?raw', import: 'default', eager: true }),
};

/** Glob keys look like `../src/core/engine.ts`; the guard expects repo-relative `src/core/engine.ts`. */
const coreSources: Record<string, string> = Object.fromEntries(
  Object.entries(coreFiles).map(([key, source]) => [key.replace(/^\.\.\//, ''), source]),
);

const PROHIBITED_IP_PATTERN = /puyo|\b(?:sega|compile)\b/gi;

describe('repository architectural and IP invariants', () => {
  it('finds core and product source files', () => {
    expect(Object.keys(coreFiles).length).toBeGreaterThan(0);
    expect(Object.keys(coreSources).every(file => file.startsWith('src/core/'))).toBe(true);
    expect(Object.keys(productFiles).length).toBeGreaterThan(Object.keys(coreFiles).length);
  });

  it('keeps src/core free of DOM, timers, wall clock, and Math.random', () => {
    expect(findForbiddenApiViolations(coreSources)).toEqual([]);
  });

  it('keeps src/core imports strictly within src/core', () => {
    expect(findImportBoundaryViolations(coreSources)).toEqual([]);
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
