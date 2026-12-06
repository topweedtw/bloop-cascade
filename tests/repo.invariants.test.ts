import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collectCoreFiles } from './helpers/core-files';
import { findCoreViolations, findForbiddenApiViolations, findImportBoundaryViolations } from './helpers/core-guard';

/** Repo root, derived from this file's location (independent of the working directory). */
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * src/core/ is walked with node:fs (dot files and dot directories included; Vite's
 * `import.meta.glob` skips them). Keys are repo-relative, e.g. `src/core/engine.ts`.
 * `coreOthers` holds every file that is not .ts/.tsx/.mts/.cts (e.g. `.js` with a `.d.ts` shim);
 * `coreFileViolations` lists symbolic links whose real path leaves src/core/.
 */
const { sources: coreSources, others: coreOthers, violations: coreFileViolations } = collectCoreFiles(REPO_ROOT);
const productFiles = {
  ...import.meta.glob<string>('../src/**/*.{ts,tsx,mts,cts,css}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('../index.html', { query: '?raw', import: 'default', eager: true }),
};

/** Every TypeScript source extension Vite can load from src/core/ (must match collectCoreFiles). */
const CORE_EXTENSIONS = ['ts', 'tsx', 'mts', 'cts'] as const;

const PROHIBITED_IP_PATTERN = /puyo|\b(?:sega|compile)\b/gi;

describe('repository architectural and IP invariants', () => {
  it('finds core and product source files', () => {
    expect(fs.existsSync(path.join(REPO_ROOT, 'package.json')), `repo root not found at ${REPO_ROOT}`).toBe(true);
    expect(Object.keys(coreSources).length).toBeGreaterThan(0);
    expect(Object.keys(coreSources).every(file => file.startsWith('src/core/'))).toBe(true);
    expect(Object.keys(coreSources).every(file => new RegExp(`\\.(${CORE_EXTENSIONS.join('|')})$`).test(file))).toBe(true);
    expect(Object.keys(productFiles).length).toBeGreaterThan(0);
  });

  it('keeps src/core free of DOM, timers, wall clock, and Math.random', () => {
    expect(Object.keys(coreSources).length).toBeGreaterThan(0);
    expect(findForbiddenApiViolations(coreSources)).toEqual([]);
  });

  it('keeps src/core imports strictly within src/core', () => {
    expect(Object.keys(coreSources).length).toBeGreaterThan(0);
    expect(findImportBoundaryViolations(coreSources)).toEqual([]);
  });

  it('keeps JavaScript and other non-TypeScript files out of src/core', () => {
    expect(
      coreOthers,
      'src/core/ only allows .ts/.tsx/.mts/.cts sources; .js/.jsx/.mjs/.cjs (even with a .d.ts) and other files are not checked by the purity guard or tsconfig.core.json',
    ).toEqual([]);
  });

  it('collects dot files, dot directories and non-TypeScript files under src/core/', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'core-files-'));
    try {
      const write = (file: string, code: string) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), code);
      };
      write('src/core/rng.ts', 'export class SeededRng { next(): number { return 0; } }\n');
      write('src/core/.hidden.ts', 'export const r = Math.random();\n');
      write('src/core/.secret/evil.ts', 'export const t = Date.now();\n');
      write('src/core/sub/.x/deep.mts', 'export const w = window.innerWidth;\n');
      write('src/core/.hidden_js.js', "import { a } from '../ui/pacing';\nexport const r = Math.random() + a;\n");
      write('src/core/.hidden_js.d.ts', 'export declare const r: number;\n');
      write('src/core/notes', 'not a source file\n');
      write('src/ui/pacing.ts', 'export const a = window.innerWidth;\n');

      const { sources, others } = collectCoreFiles(root);
      expect(Object.keys(sources).sort()).toEqual([
        'src/core/.hidden.ts',
        'src/core/.hidden_js.d.ts',
        'src/core/.secret/evil.ts',
        'src/core/rng.ts',
        'src/core/sub/.x/deep.mts',
      ]);
      expect(sources['src/core/.hidden.ts']).toBe('export const r = Math.random();\n');
      expect([...others].sort()).toEqual(['src/core/.hidden_js.js', 'src/core/notes']);

      const violations = findCoreViolations(sources);
      expect(violations.some(v => v.startsWith('src/core/.hidden.ts:1: forbidden "Math.random"'))).toBe(true);
      expect(violations.some(v => v.startsWith('src/core/.secret/evil.ts:1: forbidden "Date.now"'))).toBe(true);
      expect(violations.some(v => v.startsWith('src/core/sub/.x/deep.mts:1: forbidden "window"'))).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('keeps symbolic links in src/core/ pointing inside src/core/', () => {
    expect(coreFileViolations).toEqual([]);
  });

  it('rejects symbolic links in src/core/ whose real path leaves src/core/', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'core-links-'));
    try {
      const write = (file: string, code: string) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), code);
      };
      // GPT r5: Node ESM loads the link at its real path, so './__review_target.ts' is src/ui/'s
      write('src/core/rng.ts', 'export class SeededRng { next(): number { return 0; } }\n');
      write('src/core/__review_entry.ts', "import './__review_link.ts';\nexport {};\n");
      write('src/core/__review_target.ts', 'export {};\n');
      write('src/ui/__review_linksource.ts', "import './__review_target.ts';\nexport const checked = true;\n");
      write('src/ui/__review_target.ts', "console.log('REVIEW_OUTSIDE_CORE', Math.random());\nexport {};\n");
      fs.symlinkSync('../ui/__review_linksource.ts', path.join(root, 'src/core/__review_link.ts'));
      fs.symlinkSync('../ui', path.join(root, 'src/core/uidir'));
      fs.symlinkSync('../../ui/__review_target.ts', path.join(root, 'src/core/uidir2.ts'));
      fs.mkdirSync(path.join(root, 'src/core/sub'));
      fs.symlinkSync('../../ui/__review_target.ts', path.join(root, 'src/core/sub/deep.ts'));
      fs.symlinkSync('./missing.ts', path.join(root, 'src/core/dangling.ts'));

      const { sources, others, violations } = collectCoreFiles(root);
      expect(Object.keys(sources).sort()).toEqual(['src/core/__review_entry.ts', 'src/core/__review_target.ts', 'src/core/rng.ts']);
      expect(others).toEqual([]);
      expect([...violations].sort()).toEqual([
        expect.stringMatching(/^src\/core\/__review_link\.ts: forbidden symlink leaving src\/core\/ \(real path src\/ui\/__review_linksource\.ts\)/),
        expect.stringMatching(/^src\/core\/dangling\.ts: forbidden symlink leaving src\/core\/ \(cannot be resolved\)/),
        expect.stringMatching(/^src\/core\/sub\/deep\.ts: forbidden symlink leaving src\/core\/ \(real path src\/ui\/__review_target\.ts\)/),
        expect.stringMatching(/^src\/core\/uidir: forbidden symlink leaving src\/core\/ \(real path src\/ui\)/),
        expect.stringMatching(/^src\/core\/uidir2\.ts: forbidden symlink leaving src\/core\/ \(real path src\/ui\/__review_target\.ts\)/),
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('analyses symbolic links that stay inside src/core/ at their real path', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'core-links-'));
    try {
      const write = (file: string, code: string) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), code);
      };
      const real = "import { SeededRng } from '../rng';\nexport const r = new SeededRng().next();\n";
      write('src/core/rng.ts', 'export class SeededRng { next(): number { return 0; } }\n');
      write('src/core/sub/real.ts', real);
      write('src/core/entry.ts', "import { r } from './alias';\nimport { r as r2 } from './subalias/real';\nexport const x = r + r2;\n");
      fs.symlinkSync('sub/real.ts', path.join(root, 'src/core/alias.ts'));
      fs.symlinkSync('sub', path.join(root, 'src/core/subalias'));

      const { sources, others, violations } = collectCoreFiles(root);
      expect(violations).toEqual([]);
      expect(others).toEqual([]);
      // `../rng` is resolved from src/core/sub/ (the real path), not from src/core/ (the link)
      expect(Object.keys(sources).sort()).toEqual(['src/core/entry.ts', 'src/core/rng.ts', 'src/core/sub/real.ts']);
      expect(findCoreViolations(sources)).toEqual([]);
      // Read at the link path, the same text would leave src/core/
      expect(findCoreViolations({ ...sources, 'src/core/alias.ts': real })).not.toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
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
