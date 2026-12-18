import { describe, expect, it } from 'vitest';

const coreFiles = import.meta.glob<string>('../src/core/**/*.{ts,tsx,mts,cts}', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const productFiles = {
  ...import.meta.glob<string>('../src/**/*.{ts,tsx,mts,cts,css}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../index.html', { query: '?raw', import: 'default', eager: true }),
};
const uiTextFiles = {
  ...import.meta.glob<string>('../src/main.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../src/ui/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../index.html', { query: '?raw', import: 'default', eager: true }),
};
const bundledFonts = import.meta.glob<string>('../src/assets/*.woff2', { query: '?url', import: 'default', eager: true });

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

const PROHIBITED_IP_PATTERN = /puyo|\b(?:sega|compile)\b/gi;

describe('repository architectural and IP invariants', () => {
  it('finds core and product source files', () => {
    expect(Object.keys(coreFiles).length).toBeGreaterThan(0);
    expect(Object.keys(productFiles).length).toBeGreaterThan(Object.keys(coreFiles).length);
  });

  it('keeps src/core free of DOM, timers, wall clock, and Math.random', () => {
    const violations: string[] = [];
    for (const [file, raw] of Object.entries(coreFiles)) {
      const code = stripComments(raw);
      for (const { pattern, fix } of FORBIDDEN_CORE_PATTERNS) {
        const found = new Set(Array.from(code.matchAll(pattern), m => m[0]));
        for (const token of found) violations.push(`${file}: forbidden "${token}" — ${fix}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('keeps src/core imports strictly within src/core', () => {
    const violations: string[] = [];
    const importRe = /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
    for (const [file, raw] of Object.entries(coreFiles)) {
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
    expect(violations).toEqual([]);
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

  it('uses single-direction mobile-first breakpoints and no duplicate standalone .side-cpu rules in src/style.css', () => {
    const styleCss = productFiles['../src/style.css']!;
    expect(styleCss.length).toBeGreaterThan(100);
    const css = stripComments(styleCss);
    const maxWidthQueries = Array.from(css.matchAll(/@media[^{]*\bmax-width\b[^{]*/gi), m => m[0].trim());
    expect(maxWidthQueries).toEqual([]);
    const standaloneSideCpu = Array.from(css.matchAll(/(?:^|[}\n])\s*\.side-cpu\s*\{/g));
    expect(standaloneSideCpu.length).toBeLessThanOrEqual(1);
  });

  // line/3d: the control buttons keep the original text arrows (← ↺ ↻ → ↓ ⤓) so the page matches the
  // original 3D site pixel for pixel; the SVG-icon requirement of the main line does not apply here.
  // Those arrow glyphs come from system fonts and are therefore exempt from the font-subset coverage check.
  const CONTROL_ARROW_SYMBOLS = new Set(['←', '→', '↓', '↺', '↻', '⤓'].map(ch => ch.codePointAt(0)!));
  const isArrowSymbol = (cp: number): boolean => CONTROL_ARROW_SYMBOLS.has(cp);

  it('covers every UI non-ASCII glyph (except control arrow symbols) in the bundled font subset', () => {
    const styleCss = productFiles['../src/style.css']!;

    expect(Object.keys(bundledFonts)).toContain('../src/assets/noto-sans-tc-subset.woff2');
    const faceMatch = styleCss.match(/@font-face\s*\{[^}]*font-family:\s*'Bloop Sans TC'[^}]*unicode-range:\s*([^;]+);/s);
    expect(faceMatch, 'missing @font-face unicode-range for Bloop Sans TC').not.toBeNull();
    const covered = new Set<number>();
    for (const token of faceMatch![1]!.split(',')) {
      const [startHex, endHex] = token.trim().replace(/^U\+/i, '').split('-');
      const start = Number.parseInt(startHex!, 16);
      const end = endHex ? Number.parseInt(endHex, 16) : start;
      for (let cp = start; cp <= end; cp++) covered.add(cp);
    }

    const missing = new Set<string>();
    for (const raw of Object.values(uiTextFiles)) {
      for (const ch of stripComments(raw)) {
        const cp = ch.codePointAt(0)!;
        if (cp > 0x7f && !isArrowSymbol(cp) && !covered.has(cp)) {
          missing.add(`${ch} (U+${cp.toString(16).toUpperCase().padStart(4, '0')})`);
        }
      }
    }
    expect(Array.from(missing).sort()).toEqual([]);
  });
});
