import { describe, expect, it } from 'vitest';
import { findCoreViolations } from './helpers/core-guard';

/**
 * In-memory fixtures for the src/core/ purity guard (tests/helpers/core-guard.ts).
 *
 * Every case puts its code in `src/core/fixture.ts`, next to a small virtual repo (CONTEXT).
 * CONTEXT itself must stay clean: its core files are pure, and its src/ui/ files use DOM APIs
 * on purpose to prove that only src/core/ is scanned.
 *
 * History: these cases were written red against the old regex guard. Cases marked
 * [known false positive] failed there because string/template literals and property names such as
 * `location` / `performance` were matched as code; the TypeScript-AST guard fixes them.
 * The "additional" sections were added together with the AST guard.
 */

const FIXTURE = 'src/core/fixture.ts';

const CONTEXT: Readonly<Record<string, string>> = {
  'src/core/rng.ts': 'export class SeededRng { next(): number { return 0; } }\n',
  'src/core/types.ts': 'export interface X { readonly id: number }\nexport type Y = number;\n',
  'src/core/engine.ts': "import { SeededRng } from './rng';\nexport const engine = new SeededRng();\n",
  'src/core/y.ts': 'export const y = 1;\n',
  'src/core/sub/x.ts': 'export const x = 1;\n',
  'src/ui/pacing.ts': 'export const a = window.innerWidth;\nexport const b = performance.now();\n',
  'src/ui/side.ts': 'document.title = "side effect";\n',
  'src/ui/x.ts': 'export const x = Date.now();\n',
};

function check(code: string): string[] {
  return findCoreViolations({ ...CONTEXT, [FIXTURE]: code });
}

interface Case {
  readonly name: string;
  readonly code: string;
}

const MUST_BLOCK: readonly Case[] = [
  // Relative-path detours out of src/core/
  { name: "import named from './../ui/pacing'", code: "import { a } from './../ui/pacing';\n" },
  { name: "export named from './../ui/pacing'", code: "export { a } from './../ui/pacing';\n" },
  { name: "side-effect import './../ui/pacing'", code: "import './../ui/pacing';\n" },
  { name: "export * from '../ui/pacing'", code: "export * from '../ui/pacing';\n" },
  { name: "import from './sub/../../ui/pacing'", code: "import { a } from './sub/../../ui/pacing';\n" },
  { name: "import from './../ui/pacing.ts'", code: "import { a } from './../ui/pacing.ts';\n" },

  // Multi-statement / multi-line imports
  { name: 'multi-line named import from ../ui/pacing', code: "import {\n  a,\n  b,\n} from '../ui/pacing';\n" },
  {
    name: "side-effect import '../ui/side' followed by a legal export ... from './y'",
    code: "import '../ui/side';\nexport { y } from './y';\n",
  },

  // Dynamic / CommonJS / type-level imports
  { name: "await import('../ui/pacing')", code: "export async function load() {\n  return await import('../ui/pacing');\n}\n" },
  {
    name: 'import(variable) (non-literal, not statically analysable)',
    code: "export async function load(variable: string) {\n  return await import(variable);\n}\n",
  },
  { name: "typeof import('../ui/pacing') type", code: "export type Pacing = typeof import('../ui/pacing');\n" },
  { name: "require('../ui/pacing')", code: "export const pacing = require('../ui/pacing');\n" },
  { name: "import x = require('../ui/pacing')", code: "import x = require('../ui/pacing');\nexport const a = x;\n" },

  // Package / alias / absolute imports
  { name: "import 'three'", code: "import 'three';\n" },
  { name: "import x from '@/ui/pacing'", code: "import x from '@/ui/pacing';\nexport const a = x;\n" },
  { name: "import x from '/abs/ui/pacing'", code: "import x from '/abs/ui/pacing';\nexport const a = x;\n" },

  // Math.random variants
  { name: "Math['random']()", code: "export const r = Math['random']();\n" },
  { name: 'Math["random"]()', code: 'export const r = Math["random"]();\n' },
  { name: 'Math[`random`]()', code: 'export const r = Math[`random`]();\n' },
  { name: 'globalThis.Math.random()', code: 'export const r = globalThis.Math.random();\n' },
  { name: "globalThis['Math'].random()", code: "export const r = globalThis['Math'].random();\n" },
  { name: 'const { random } = Math; random();', code: 'const { random } = Math;\nexport const r = random();\n' },
  { name: 'const M = Math; M.random();', code: 'const M = Math;\nexport const r = M.random();\n' },
  { name: 'const r = Math.random;', code: 'export const r = Math.random;\n' },
  { name: '(0, Math.random)()', code: 'export const r = (0, Math.random)();\n' },

  // Wall-clock variants
  { name: 'Date.now()', code: 'export const t = Date.now();\n' },
  { name: 'new Date()', code: 'export const t = new Date();\n' },
  { name: 'Date() without new', code: 'export const t = Date();\n' },
  { name: "Date['now']()", code: "export const t = Date['now']();\n" },
  { name: 'globalThis.Date.now()', code: 'export const t = globalThis.Date.now();\n' },
  { name: 'const { now } = Date;', code: 'const { now } = Date;\nexport const t = now();\n' },

  // DOM / timer global variants
  { name: 'window.x', code: 'export const w = window.x;\n' },
  { name: 'globalThis.window', code: 'export const w = globalThis.window;\n' },
  { name: "globalThis['document']", code: "export const d = globalThis['document'];\n" },
  { name: 'globalThis.setTimeout(f, 1)', code: 'const f = () => undefined;\nglobalThis.setTimeout(f, 1);\n' },
  { name: 'performance.now()', code: 'export const t = performance.now();\n' },
  { name: 'requestAnimationFrame(f)', code: 'const f = () => undefined;\nrequestAnimationFrame(f);\n' },

  // Additional: import / export shapes
  { name: "export type { X } from '../ui/x'", code: "export type { X } from '../ui/x';\n" },
  { name: "import type { X } from '../ui/x'", code: "import type { X } from '../ui/x';\nexport let x: X | undefined;\n" },
  { name: 'import split across odd line breaks', code: "import\n  x\n from\n '../ui/x';\nexport const a = x;\n" },
  { name: "import x, { y } from '../ui/x'", code: "import x, { y } from '../ui/x';\nexport const a = [x, y];\n" },
  { name: "import * as ns from '../ui/x'", code: "import * as ns from '../ui/x';\nexport const a = ns;\n" },
  { name: "export * as ns from '../ui/x'", code: "export * as ns from '../ui/x';\n" },
  { name: "import from '..' (src/ root)", code: "import x from '..';\nexport const a = x;\n" },
  { name: "import from '../core-evil/x' (prefix look-alike)", code: "import x from '../core-evil/x';\nexport const a = x;\n" },
  { name: "import from 'src/core/rng' (bare, non-relative)", code: "import { SeededRng } from 'src/core/rng';\nexport const r = SeededRng;\n" },
  { name: 'import(`./${name}`) (template with substitution)', code: 'export async function load(name: string) {\n  return import(`./${name}`);\n}\n' },
  { name: 'require(variable)', code: 'export function load(name: string) {\n  return require(name);\n}\n' },

  // Additional: forbidden API shapes
  { name: 'Math?.random()', code: 'export const r = Math?.random();\n' },
  { name: 'Math.random.call(null)', code: 'export const r = Math.random.call(null);\n' },
  { name: '(Math as any).random()', code: 'export const r = (Math as any).random();\n' },
  { name: 'const { Math: { random } } = globalThis', code: 'const { Math: { random } } = globalThis;\nexport const r = random();\n' },
  { name: "const { ['random']: r } = Math", code: "const { ['random']: r } = Math;\nexport const x = r();\n" },
  { name: 'const g = globalThis; g.document', code: 'const g = globalThis;\nexport const d = g.document;\n' },
  { name: 'const D = Date; new D()', code: 'const D = Date;\nexport const t = new D();\n' },
  { name: 'new globalThis.Date()', code: 'export const t = new globalThis.Date();\n' },
  { name: 'class C extends Date', code: 'export class C extends Date {}\n' },
  { name: 'shorthand property { performance }', code: 'export const p = { performance };\n' },
  { name: 'typeof window (runtime typeof)', code: "export const hasWindow = typeof window !== 'undefined';\n" },
  { name: 'global window used next to a shadowed one', code: 'export function f() {\n  const window = 1;\n  return window;\n}\nexport const w = window;\n' },
];

const MUST_PASS: readonly Case[] = [
  // Comments
  { name: 'Math.random in a line comment', code: '// never call Math.random() here\nexport const a = 1;\n' },
  { name: 'Math.random in a block comment', code: '/* Math.random() is forbidden */\nexport const a = 1;\n' },
  { name: "import '../ui/x' in comments", code: "// import '../ui/x';\n/* import '../ui/x'; */\nexport const a = 1;\n" },
  { name: "'// /* weird' line comment", code: '// /* weird\nexport const a = 1;\n' },

  // String / template literals ([known false positive] with the current regex guard)
  {
    name: '[known false positive] "Math.random" inside a string literal',
    code: 'export const hint = "use SeededRng instead of Math.random";\n',
  },
  {
    name: '[known false positive] Math.random inside a template literal',
    code: 'export const hint = `do not call Math.random() in core`;\n',
  },

  // Legal imports inside src/core/
  { name: "import from './rng'", code: "import { SeededRng } from './rng';\nexport const r = new SeededRng();\n" },
  { name: "import from './types'", code: "import { X } from './types';\nexport const x: X | undefined = undefined;\n" },
  { name: "import type { X } from './types'", code: "import type { X } from './types';\nexport let x: X | undefined;\n" },
  { name: "import from './sub/../engine' (resolves inside src/core)", code: "import { engine } from './sub/../engine';\nexport const e = engine;\n" },
  { name: 'multi-line import from inside src/core', code: "import {\n  SeededRng,\n} from './rng';\nexport const r = new SeededRng();\n" },

  // Date as a type only
  { name: 'Date used only as a type', code: 'export let d: Date | undefined;\n' },

  // Property / member names ([known false positive] with the current regex guard)
  { name: '[known false positive] member name foo.location', code: "const foo = { location: 'a' };\nexport const l = foo.location;\n" },
  { name: '[known false positive] object property { performance: 1 }', code: 'export const stats = { performance: 1 };\n' },

  // Additional: legal shapes
  { name: "import from './rng.ts' (extension, stays in src/core)", code: "import { SeededRng } from './rng.ts';\nexport const r = SeededRng;\n" },
  { name: "import from './sub/x' (nested core module)", code: "import { x } from './sub/x';\nexport const a = x;\n" },
  { name: "export type { X } from './types'", code: "export type { X } from './types';\n" },
  { name: "type-only typeof import('./rng')", code: "export type Rng = typeof import('./rng');\n" },
  { name: 'parameter named Math shadows the global', code: 'export function f(Math: { random(): number }) {\n  return Math.random();\n}\n' },
  { name: 'local const named window', code: 'export function f() {\n  const window = { x: 1 };\n  return window.x;\n}\n' },
  { name: 'imported binding named location', code: "import { y as location } from './y';\nexport const l = location;\n" },
  { name: 'method named setTimeout on a local object', code: 'const timer = { setTimeout() { return 0; } };\nexport const t = timer.setTimeout();\n' },
  { name: "string key { 'document': 1 } and element access obj['window']", code: "const obj = { 'document': 1, window: 2 };\nexport const w = obj['window'];\n" },
  { name: 'deterministic Math / Date helpers', code: "export const a = Math.floor(1.5) + Math.max(1, 2);\nexport const b = Date.UTC(2000, 0, 1);\n" },
  { name: 'Date in type positions (typeof, generics, interface)', code: 'export type D = typeof Date;\nexport interface I { at: Date }\nexport const xs: Array<Date> = [];\n' },
  { name: 'label named location', code: 'location: for (;;) {\n  break location;\n}\n' },
];

describe('core guard fixtures', () => {
  it('treats the virtual repo context (core files + DOM-using src/ui files) as clean', () => {
    expect(findCoreViolations(CONTEXT)).toEqual([]);
  });

  describe('must be blocked', () => {
    it.each(MUST_BLOCK)('$name', ({ code }) => {
      expect(check(code), `expected a violation for:\n${code}`).not.toEqual([]);
    });
  });

  describe('violation reports', () => {
    it('reports only the offending import when a file mixes legal and illegal imports', () => {
      const violations = check("import { SeededRng } from './rng';\nimport { a } from '../ui/pacing';\nimport { y } from './y';\nexport const v = [SeededRng, a, y];\n");
      expect(violations).toHaveLength(1);
      expect(violations[0]).toContain(`${FIXTURE}:2`);
      expect(violations[0]).toContain('"../ui/pacing"');
    });

    it('names the file, line, specifier and a fix for import violations', () => {
      const [message] = check("export const a = 1;\nexport * from '../ui/pacing';\n");
      expect(message).toMatch(/^src\/core\/fixture\.ts:2: forbidden import "\.\.\/ui\/pacing" — .*src\/core\//);
    });

    it('names the file, line, API and a fix for forbidden API violations', () => {
      const [message] = check("export const a = 1;\nexport const r = globalThis['Math'].random();\n");
      expect(message).toMatch(/^src\/core\/fixture\.ts:2: forbidden "Math\.random" — .*SeededRng/);
    });

    it('ignores DOM usage outside src/core/', () => {
      expect(findCoreViolations({ 'src/ui/a.ts': 'export const r = Math.random() + Date.now() + window.innerWidth;\n' })).toEqual([]);
    });
  });

  describe('must pass', () => {
    it.each(MUST_PASS)('$name', ({ code }) => {
      expect(check(code), `expected no violation for:\n${code}`).toEqual([]);
    });
  });
});
