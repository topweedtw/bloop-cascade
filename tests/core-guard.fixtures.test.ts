import { describe, expect, it } from 'vitest';
import { findCoreViolations } from './helpers/core-guard';

/**
 * In-memory fixtures for the src/core/ purity guard (tests/helpers/core-guard.ts).
 *
 * Every case puts its code in `src/core/fixture.ts`, next to a small virtual repo (CONTEXT).
 * CONTEXT itself must stay clean: its core files are pure, and its src/ui/ files use DOM APIs
 * on purpose to prove that only src/core/ is scanned.
 *
 * Status at the time this file was added (guard still regex-based, see core-guard.ts):
 * - Several "must be blocked" cases already pass because the old regexes catch them; they are
 *   kept as regression locks.
 * - Cases marked [known false positive] in the "must pass" group FAIL today because the old
 *   guard does not strip string/template literals and matches bare identifiers such as
 *   `location` / `performance` used as property names. They must turn green once the guard is fixed.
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

  describe('must pass', () => {
    it.each(MUST_PASS)('$name', ({ code }) => {
      expect(check(code), `expected no violation for:\n${code}`).toEqual([]);
    });
  });
});
