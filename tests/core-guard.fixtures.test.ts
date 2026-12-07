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

/**
 * Round-1 cross-vendor review (GPT Sol = [gpt], Gemini 4 Neon XHigh = [gem]): every in-scope bypass
 * and false positive from review-gpt-r1.md / review-gemini-r1.md, including the cases the reviewers
 * reported as already blocked or already passing (kept as regressions).
 */
const ROUND1_MUST_BLOCK: readonly Case[] = [
  // Import boundary: backslashes, clamped `..`, dot-prefixed non-relative specifiers
  { name: String.raw`[gpt B1][gem 5.1] import '..\\ui\\pacing' (backslashes)`, code: String.raw`import '..\\ui\\pacing';` + '\n' },
  { name: String.raw`[gem 5.1] import * as p from '.\\..\\ui\\pacing'`, code: String.raw`import * as p from '.\\..\\ui\\pacing';` + '\nexport const a = p;\n' },
  { name: "[gem 5.2] import from '../../../src/core/outside' (.. above repo root)", code: "import { a } from '../../../src/core/outside';\nexport const b = a;\n" },
  { name: "[gem 5.3] import from '.hidden'", code: "import { a } from '.hidden';\nexport const b = a;\n" },
  { name: "[gem 5.3] import from '..ui/pacing'", code: "import { a } from '..ui/pacing';\nexport const b = a;\n" },
  { name: "[gpt] import '../Core/rng' (case is not folded)", code: "import '../Core/rng';\n" },
  { name: "[gem] import from '../CORE/rng'", code: "import { SeededRng } from '../CORE/rng';\nexport const r = SeededRng;\n" },
  { name: "[gpt] import '../core-evil/x'", code: "import '../core-evil/x';\n" },
  { name: "[gem] import from './sub/../../core-evil/x'", code: "import { x } from './sub/../../core-evil/x';\nexport const a = x;\n" },
  { name: "[gpt] import './sub/../../../src/ui/x'", code: "import './sub/../../../src/ui/x';\n" },
  { name: "[gem] import json with { type: 'json' } from ../ui", code: "import data from '../ui/data.json' with { type: 'json' };\nexport const d = data;\n" },
  { name: "[gem] export import x = require('../ui/pacing')", code: "export import x = require('../ui/pacing');\n" },
  { name: "[gem] export = require('../ui/pacing')", code: "export = require('../ui/pacing');\n" },
  { name: "[gem] import(('../ui/pacing'))", code: "export const p = import(('../ui/pacing'));\n" },
  { name: "[gem] type T = import('../ui/pacing', { with: ... }).a", code: "export type T = typeof import('../ui/pacing', { with: { 'resolution-mode': 'import' } }).a;\n" },
  { name: "[gem] declare module '../ui/pacing'", code: "declare module '../ui/pacing' {\n  export const z: number;\n}\nexport {};\n" },

  // Reference directives and Vite import.meta helpers
  { name: '[gpt][gem 5.4] /// <reference path="../ui/pacing.ts" />', code: '/// <reference path="../ui/pacing.ts" />\nexport const a = 1;\n' },
  { name: '[gem 5.4] /// <reference types="vite/client" /> + import.meta.glob', code: "/// <reference types=\"vite/client\" />\nexport const m = import.meta.glob('../ui/*.ts', { eager: true });\n" },
  { name: '[gem 5.4] /// <reference types="vite/client" /> alone', code: '/// <reference types="vite/client" />\nexport const a = 1;\n' },
  { name: '[gem 5.4] /// <reference lib="dom" />', code: '/// <reference lib="dom" />\nexport const a = 1;\n' },
  { name: "[gem 5.4] import.meta.glob('../ui/*.ts')", code: "export const m = (import.meta as any).glob('../ui/*.ts');\n" },
  { name: "[brief] import.meta.globEager('../ui/*.ts')", code: "export const m = (import.meta as any).globEager('../ui/*.ts');\n" },
  { name: "[gem 5.4] import.meta.resolve('../ui/pacing')", code: "export const u = (import.meta as any).resolve('../ui/pacing');\n" },

  // require variants
  { name: "[gem 5.5] (require)('../ui/pacing')", code: "export const p = (require)('../ui/pacing');\n" },
  { name: "[gem 5.5] (0, require)('../ui/pacing')", code: "export const p = (0, require)('../ui/pacing');\n" },
  { name: "[gem 5.5] (require as any)('../ui/pacing')", code: "export const p = (require as any)('../ui/pacing');\n" },
  { name: "[gem 5.5] globalThis.require('../ui/pacing')", code: "export const p = (globalThis as any).require('../ui/pacing');\n" },
  { name: "[gem 5.5] const req = require; req('../ui/pacing')", code: "const req = require;\nexport const p = req('../ui/pacing');\n" },

  // Ambient / type-only declarations do not shadow the runtime global
  { name: '[gem 1a] declare const window', code: 'declare const window: any;\nexport const w = window.innerWidth;\n' },
  { name: '[gem 1a] declare function setTimeout', code: 'declare function setTimeout(cb: () => void, ms: number): number;\nexport const id = setTimeout(() => {}, 1);\n' },
  { name: '[gem 1a] declare const Math', code: 'declare const Math: typeof globalThis.Math;\nexport const r = Math.random();\n' },
  { name: '[gem 1a] declare const Date + Date.now()', code: 'declare const Date: typeof globalThis.Date;\nexport const t = Date.now();\n' },
  { name: '[gem 1a] declare const Date + new Date()', code: 'declare const Date: typeof globalThis.Date;\nexport const d = new Date();\n' },
  { name: '[gem] declare namespace performance', code: 'declare namespace performance { function now(): number; }\nexport const t = performance.now();\n' },
  { name: '[brief] declare global { var window }', code: 'declare global { var window: any; }\nexport const w = window.innerWidth;\n' },
  { name: "[gem 1b] import type { X as Math } from './types'", code: "import type { X as Math } from './types';\nexport type Used = Math;\nexport const r2 = (Math as any).random();\n" },
  { name: "[brief] import { type X as Math } from './types'", code: "import { type X as Math } from './types';\nexport type Used = Math;\nexport const r2 = (Math as any).random();\n" },
  { name: '[gem 1b] type-only namespace Date + Date.now()', code: 'export namespace Date { export type T = number; }\nexport const t2 = Date.now();\n' },
  { name: '[gem 1b] type-only namespace Date + new Date()', code: 'export namespace Date { export type T = number; }\nexport const d2 = new Date();\n' },

  // globalThis chains
  { name: '[gem 2] globalThis.globalThis.Math.random()', code: 'export const r = globalThis.globalThis.Math.random();\n' },
  { name: '[gem 2] globalThis.globalThis.Date.now()', code: 'export const t = globalThis.globalThis.Date.now();\n' },
  { name: '[gem 2] new globalThis.globalThis.Date()', code: 'export const d = new globalThis.globalThis.Date();\n' },
  { name: '[gem 2] (globalThis.globalThis as any).window', code: 'export const w = (globalThis.globalThis as any).window;\n' },
  { name: '[gem 2] const { globalThis: g } = globalThis; g.Math.random()', code: 'const { globalThis: g } = globalThis;\nexport const r2 = g.Math.random();\n' },
  { name: '[gem] globalThis?.Math?.random?.()', code: 'export const r = globalThis?.Math?.random?.();\n' },
  { name: '[gem] globalThis?.window', code: 'export const w = (globalThis as any)?.window;\n' },

  // Wrapped static keys
  { name: "[gem 3] Math[('random')]()", code: "export const r1 = Math[('random')]();\n" },
  { name: "[gem 3] Math['random' as const]()", code: "export const r2 = Math['random' as const]();\n" },
  { name: "[gem 3] Math['random' satisfies 'random']()", code: "export const r3 = Math['random' satisfies 'random']();\n" },
  { name: "[gem 3] Math['random'!]()", code: "export const r4 = Math['random'!]();\n" },
  { name: "[gem 3] Math[(0, 'random')]()", code: "export const r5 = Math[(0, 'random')]();\n" },
  { name: "[gem 3] Date[('now')]()", code: "export const t = Date[('now')]();\n" },
  { name: "[gem 3] (globalThis as any)[('window')]", code: "export const w = (globalThis as any)[('window')];\n" },
  { name: "[gem 3] const { [('random')]: fn } = Math", code: "const { [('random')]: fn } = Math;\nexport const r6 = fn();\n" },
  { name: '[gpt][gem] Math?.["random"]?.()', code: 'export const r = Math?.["random"]?.();\n' },
  { name: '[gpt][gem] (Math satisfies Math).random()', code: 'export const r = (Math satisfies Math).random();\n' },
  { name: '[gpt] (<Math>Math).random()', code: 'export const r = (<Math>Math).random();\n' },

  // Date call shapes
  { name: '[gem 4] Date.call(null)', code: 'export const t1 = Date.call(null);\n' },
  { name: '[gem 4] Date.apply(null, [])', code: 'export const t2 = Date.apply(null, []);\n' },
  { name: '[gem 4] Date.bind(null)()', code: 'export const t3 = Date.bind(null)();\n' },
  { name: '[gem 4] (Date as any)`` (tagged template)', code: 'export const t4 = (Date as any)``;\n' },
  { name: '[gem] Date?.()', code: 'export const t = Date?.();\n' },
  { name: '[gem] Date?.now()', code: 'export const t = Date?.now();\n' },
  { name: '[gem] (Date satisfies typeof Date)()', code: 'export const t = (Date satisfies typeof Date)();\n' },
  { name: '[gem] new (Date satisfies typeof Date)()', code: 'export const t = new (Date satisfies typeof Date)();\n' },

  // Aliases / scopes the hand-written scope walk missed
  { name: '[gpt B2][gem 6c] var hoisted out of a block: var M = Math', code: 'export function f() {\n  if (true) { var M = Math; }\n  return M!.random();\n}\n' },
  { name: '[gpt B2] namespace export alias N.M = Math', code: 'namespace N { export const M = Math; }\nexport const r = N.M.random();\n' },
  { name: '[gpt B2] import M = globalThis.Math', code: 'import M = globalThis.Math;\nexport const r = M.random();\n' },
  { name: '[gem 6a] import g = globalThis', code: 'import g = globalThis;\nexport const r1 = g.Math.random();\n' },
  { name: '[gem 6b] const [M] = [Math]', code: 'const [M] = [Math];\nexport const r2 = M!.random();\n' },
  { name: '[gem 6b] destructuring default { M2 = Math }', code: 'const { M2 = Math } = {} as { M2?: typeof Math };\nexport const r3 = M2.random();\n' },
  { name: '[gem 6c] var redeclaration var M4 = Math', code: 'var M4: typeof Math;\nvar M4 = Math;\nexport const r4 = M4.random();\n' },
  { name: '[gem 6d] (true && Math).random()', code: 'export const r5 = (true && Math).random();\n' },
  { name: '[gem 6d] (true ? Math : Math).random()', code: 'export const r6 = (true ? Math : Math).random();\n' },
  { name: '[gem 6d] (Math ?? Math).random()', code: 'export const r7 = (Math ?? Math).random();\n' },
  { name: '[gem 6d] new (true && Date)()', code: 'export const d = new (true && Date)();\n' },
  { name: '[gem 6d] (await Math).random()', code: 'export async function g2() { return (await Math).random(); }\n' },
  { name: '[brief] (x || Math).random()', code: 'export function f(x?: typeof Math) { return (x || Math).random(); }\n' },
  { name: '[brief] Math[k] (dynamic key)', code: "export function f(k: 'floor' | 'random') { return Math[k](1); }\n" },
  { name: "[brief] Reflect.get(Math, 'random')", code: "export const r = Reflect.get(Math, 'random')();\n" },

  // Indirect flows: blocked at the source because Math/Date/globalThis escape
  { name: '[gem] object box { M: Math }', code: 'const box = { M: Math };\nexport const r = box.M.random();\n' },
  { name: '[gem] array [Math][0]', code: 'const arr = [Math];\nexport const r = arr[0]!.random();\n' },
  { name: '[gem] class H { static M = Math }', code: 'class H { static M = Math; }\nexport const r = H.M.random();\n' },
  { name: '[gem] getter returning Math', code: 'const o = { get M() { return Math; } };\nexport const r = o.M.random();\n' },
  { name: '[gem] IIFE passing Math', code: 'export const r = ((m: typeof Math) => m.random())(Math);\n' },
  { name: '[gem] cross-file export const M = Math', code: 'export const M = Math;\n' },
  { name: '[gem] for (const M of [Math])', code: 'export function f() { for (const M of [Math]) return M.random(); return 0; }\n' },
  { name: '[gem] Reflect.construct(Date, [])', code: 'export const d = Reflect.construct(Date, []);\n' },
  { name: '[gem] ({ random: o.r } = Math)', code: 'const o: { r?: () => number } = {};\n({ random: o.r } = Math);\nexport const r = o.r!();\n' },
  { name: '[gem] const { ...g } = globalThis; g.window', code: 'const { ...g } = globalThis as any;\nexport const w = g.window;\n' },
  { name: '[gem] export { window }', code: 'export { window };\n' },
  { name: '[brief] export { Math as M }', code: 'export { Math as M };\n' },

  // Shapes the reviewers confirmed are blocked (regressions)
  { name: '[gpt] class field Math.random()', code: 'export class C { x = Math.random(); }\n' },
  { name: '[gpt] getter Date.now()', code: 'export class C { get t() { return Date.now(); } }\n' },
  { name: '[gem] static field / static block', code: 'export class C { static x = Math.random(); static { Date.now(); } }\n' },
  { name: '[gem] computed class key [Math.random()]', code: 'export class C { [Math.random()] = 1; }\n' },
  { name: '[gpt] decorator @dec(Math.random())', code: 'const dec = (_: unknown) => (c: unknown) => c;\n@dec(Math.random()) export class C {}\n' },
  { name: '[gpt] enum E { X = Math.random() }', code: 'export enum E { X = Math.random() }\n' },
  { name: '[gpt] namespace initializer Date.now()', code: 'export namespace N { export const t = Date.now(); }\n' },
  { name: '[gpt] tagged template Math.random`x`', code: 'export const r = (Math.random as any)`x`;\n' },
  { name: '[gem] tagged template window`x`', code: 'export const r = (window as any)`x`;\n' },
  { name: '[gpt] export = Math.random()', code: 'export = Math.random();\n' },
  { name: '[gem] export = window', code: 'export = window;\n' },
  { name: '[gpt] class C extends (Math.random(), Object)', code: 'export class C extends (Math.random(), Object) {}\n' },
  { name: '[gem] global read after a block-level shadow', code: 'export function f() {\n  { const window = 1; void window; }\n  return window;\n}\n' },
  { name: '[gem] parameter default reads the global while the body shadows it', code: 'export function f(a = performance.now()) {\n  const performance = 1;\n  return a + performance;\n}\n' },
];

const ROUND1_MUST_PASS: readonly Case[] = [
  // Hoisted var, enum members, merged / dotted namespaces
  { name: '[gpt B3] for (var performance = 0; ...) hoisted', code: 'export function f() {\n  for (var performance = 0; performance < 1; performance++) {}\n  return performance;\n}\n' },
  { name: '[gpt B3] enum E { window = 1, x = window }', code: 'export enum E { window = 1, x = window }\n' },
  { name: '[gpt B3][gem 7d] merged namespace N { window }', code: 'namespace N { export const window = 1; }\nnamespace N { export const x = window; }\nexport const z = N.x;\n' },
  { name: '[gpt B3] if (false) { var window = 1; } return window', code: 'export function f() {\n  if (false) { var window = 1; }\n  return window;\n}\n' },
  { name: '[gem 7b] enum E { location = 1, next = location + 1 }', code: 'export enum E { location = 1, next = location + 1 }\n' },
  { name: '[gem 7c] if (true) { var location = 1; } return location', code: 'export function g() {\n  if (true) { var location = 1; }\n  return location;\n}\n' },
  { name: '[gem 7d] dotted namespace A.location', code: 'export namespace A.location { export const x = 1; export const y = location.x; }\n' },
  { name: '[gem 7d] merged namespace N { location }', code: 'namespace N { export const location = 1; }\nnamespace N { export const y = location; }\nexport const z = N.y;\n' },
  { name: '[gem] for (var window = ...)', code: 'export function f() {\n  for (var window = 0; window < 1; window++) {}\n  return window;\n}\n' },

  // Local require is not a module load
  { name: '[gpt B4] local function require(x)', code: 'function require(x: string) { return x; }\nexport const x = require("anything");\n' },
  { name: '[gem 7a] local assertion function require(cond)', code: 'function require(cond: boolean) { if (!cond) throw new Error(); }\nexport function f(x: number) { require(x > 0); }\n' },
  { name: '[gem 7] const require = ...', code: "const require = (s: string) => s.length;\nexport const n = require('../ui/pacing');\n" },
  { name: '[gem 7] parameter named require', code: "export function f(require: (s: string) => number) { return require('../ui/pacing'); }\n" },

  // Wrapped literal specifiers that stay in core
  { name: "[gem 3] import('./rng' as const)", code: "export const p = import('./rng' as const);\n" },
  { name: "[gpt] import './rng.js' (resolves to rng.ts in core)", code: "import { SeededRng } from './rng.js';\nexport const r = SeededRng;\n" },
  { name: "[gem] import from '../core/rng'", code: "import { SeededRng } from '../core/rng';\nexport const r = SeededRng;\n" },
  { name: "[gem] import from '.'", code: "import * as core from '.';\nexport const c = core;\n" },
  { name: "[gem] import from './'", code: "import * as core from './';\nexport const c = core;\n" },
  { name: '[brief] /// <reference path="./types.ts" />', code: '/// <reference path="./types.ts" />\nexport const a = 1;\n' },

  // Legal local names / type positions
  { name: '[gpt] type X = typeof window', code: 'export type X = typeof window;\n' },
  { name: '[gpt] label document:', code: 'document: for (;;) {\n  break document;\n}\n' },
  { name: '[gpt] export const x = import.meta (bare, no glob/resolve)', code: 'export const x = import.meta;\n' },
  { name: '[gem] class field / method / constructor parameter property named window', code: 'export class C {\n  window = 1;\n  location() { return this.window; }\n  constructor(public performance: number) {}\n}\n' },
  { name: '[gem] private #window', code: 'export class C { #window = 1; get w() { return this.#window; } }\n' },
  { name: '[gem] object method named document', code: 'export const o = { document() { return 1; } };\n' },
  { name: '[gem] catch (location)', code: 'export function f() {\n  try { return 1; } catch (location) { return location; }\n}\n' },
  { name: '[gem] named function / class expressions', code: 'export const f = function window() { return window; };\nexport const C = class location { static m() { return location; } };\n' },
  { name: '[gem] static {} local variable', code: 'export class C { static { const performance = 1; void performance; } }\n' },
  { name: '[gem] x instanceof Date', code: 'export const isDate = (x: unknown) => x instanceof Date;\n' },
  { name: '[gem] Date.parse', code: "export const t = Date.parse('2000-01-01T00:00:00Z');\n" },
  { name: '[gem] type parameter <location>', code: 'export function f<location>(x: location): location { return x; }\n' },
  { name: '[gem] asserts location', code: 'export function f(location: unknown): asserts location { if (!location) throw new Error(); }\n' },
  { name: '[gem] implements location', code: 'interface location { x: number }\nexport class C implements location { x = 1; }\n' },
  { name: '[gem] extends Base<Date>', code: 'class Base<T> { t?: T }\nexport class C extends Base<Date> {}\n' },
  { name: '[gem] using location', code: 'export function f() {\n  using location = { [Symbol.dispose]() {} };\n  return location;\n}\n' },
  { name: '[gem] export { local as window }', code: 'const local = 1;\nexport { local as window };\n' },
  { name: '[brief] const { floor } = Math (static, non-random key)', code: 'const { floor, max } = Math;\nexport const a = floor(max(1.5, 2));\n' },
  { name: '[brief] Math member used as a value (Math.floor)', code: 'export const f = Math.floor;\nexport const r = [1.5].map(Math.floor);\n' },
  { name: '[brief] typeof Math (runtime typeof of Math is harmless)', code: "export const t = typeof Math === 'object';\n" },
];

// Round 2 (GPT Sol): non-clock Date members and ES lib references are legal; Date members that
// call Date or reach a constructor, and non-ES lib / types references, stay forbidden.
const ROUND2_MUST_BLOCK: readonly Case[] = [
  { name: '[gpt r2] Date.prototype.constructor()', code: 'export const t = Date.prototype.constructor();\n' },
  { name: "[gpt r2] Date.constructor('return 1')", code: "export const f = Date.constructor('return 1');\n" },
  { name: '[gpt r2] const { constructor: C } = Date', code: 'const { constructor: C } = Date;\nexport const f = C;\n' },
  { name: "[r2] Date['constructor']", code: "export const f = Date['constructor'];\n" },
  { name: "[r2] Date.prototype['constructor']", code: "export const D = Date.prototype['constructor'];\n" },
  { name: '[r2] new globalThis.Date.prototype.constructor()', code: 'export const d = new globalThis.Date.prototype.constructor();\n' },
  { name: '[r2] const { prototype: { constructor: D } } = Date', code: 'const { prototype: { constructor: D } } = Date;\nexport const d = new D();\n' },
  { name: '[r2] const { constructor: D } = Date.prototype', code: 'const { constructor: D } = Date.prototype;\nexport const d = new D();\n' },
  { name: '[r2] Date.prototype[k] (dynamic key)', code: "export const f = (k: string) => (Date.prototype as any)[k];\n" },
  { name: '[gpt r2] /// <reference lib="dom" />', code: '/// <reference lib="dom" />\nexport const a = 1;\n' },
  { name: '[gpt r2] /// <reference lib="dom.iterable" />', code: '/// <reference lib="dom.iterable" />\nexport const a = 1;\n' },
  { name: '[gpt r2] /// <reference lib="webworker" />', code: '/// <reference lib="webworker" />\nexport const a = 1;\n' },
  { name: '[r2] /// <reference lib="scripthost" />', code: '/// <reference lib="scripthost" />\nexport const a = 1;\n' },
  { name: '[gpt r2] /// <reference types="vite/client" />', code: '/// <reference types="vite/client" />\nexport const a = 1;\n' },
];

const ROUND2_MUST_PASS: readonly Case[] = [
  { name: '[gpt r2] Date.prototype', code: 'export const p = Date.prototype;\n' },
  { name: '[gpt r2] Date.name', code: 'export const n = Date.name;\n' },
  { name: '[gpt r2] Date.length', code: 'export const n = Date.length;\n' },
  { name: '[gpt r2] Date.toString()', code: 'export const s = Date.toString();\n' },
  { name: '[gpt r2] const { name } = Date', code: 'const { name } = Date;\nexport const n = name;\n' },
  { name: '[r2] const { prototype } = Date', code: 'const { prototype } = Date;\nexport const p = prototype;\n' },
  { name: '[r2] Date.prototype.getTime.call(d)', code: 'export const ms = (d: Date) => Date.prototype.getTime.call(d);\n' },
  { name: '[gpt r2] /// <reference lib="es2022" />', code: '/// <reference lib="es2022" />\nexport const x = Math.PI;\n' },
  { name: '[gpt r2] /// <reference lib="esnext.array" />', code: '/// <reference lib="esnext.array" />\nexport const a = 1;\n' },
  { name: '[r2] /// <reference lib="es5" /> and lib="es2015.iterable"', code: '/// <reference lib="es5" />\n/// <reference lib="es2015.iterable" />\nexport const a = 1;\n' },
];

// Round 2 (Gemini 4 Neon XHigh): type-only declarations merged with ambient ones, valueOf-style
// escapes of Math/Date/globalThis, `?` / `#` path tricks, and the backslash regression.
const GEM_R2_MUST_BLOCK: readonly Case[] = [
  // #1 Declaration merging: type-only declaration + ambient declaration of the same name
  { name: '[gem r2 #1] interface Math + declare const Math', code: 'interface Math {}\ndeclare const Math: typeof globalThis.Math;\nexport const r = Math.random();\n' },
  { name: '[gem r2 #1] type Math + declare const Math', code: 'type Math = unknown;\ndeclare const Math: typeof globalThis.Math;\nexport const r = Math.random();\n' },
  { name: '[gem r2 #1] interface Date + declare const Date + Date.now()', code: 'interface Date {}\ndeclare const Date: typeof globalThis.Date;\nexport const t = Date.now();\n' },
  { name: '[gem r2 #1] interface Date + declare const Date + new Date()', code: 'interface Date {}\ndeclare const Date: typeof globalThis.Date;\nexport const d = new Date();\n' },
  { name: '[gem r2 #1] interface Date + declare class Date + new Date()', code: 'interface Date {}\ndeclare class Date {}\nexport const d = new Date();\n' },
  { name: '[gem r2 #1] interface window + declare const window', code: 'interface window {}\ndeclare const window: any;\nexport const w = window.innerWidth;\n' },
  { name: '[gem r2 #1] type setTimeout + declare function setTimeout', code: 'type setTimeout = unknown;\ndeclare function setTimeout(cb: () => void, ms: number): number;\nexport const id = setTimeout(() => {}, 1);\n' },
  { name: '[gem r2 #1] uninstantiated namespace performance + declare namespace performance', code: 'namespace performance { export type T = number; }\ndeclare namespace performance { function now(): number; }\nexport const p = performance.now();\n' },
  { name: '[gem r2 #1] nested uninstantiated namespace Math.A + declare namespace Math', code: 'namespace Math.A { export interface I {} }\ndeclare namespace Math { function random(): number; }\nexport const r = Math.random();\n' },
  { name: '[gem r2 #1] uninstantiated namespace Date + declare function Date', code: 'namespace Date { export type T = number; }\ndeclare function Date(): string;\nexport const t = Date();\n' },
  { name: '[gem r2 #1] type location + declare enum location', code: 'type location = unknown;\ndeclare enum location { A }\nexport const l = location;\n' },
  { name: '[gem r2 #1] interface globalThis + declare const globalThis', code: 'interface globalThis {}\ndeclare const globalThis: any;\nexport const r2 = globalThis.Math.random();\n' },
  { name: '[gem r2 #1] interface require + declare function require', code: "interface require {}\ndeclare function require(id: string): any;\nexport const ui = require('../ui/pacing');\n" },

  // #2 valueOf-style escapes (Object.prototype members that return or expose the object)
  { name: '[gem r2 #2] (Math.valueOf() as typeof Math).random()', code: 'export const r1 = (Math.valueOf() as typeof Math).random();\n' },
  { name: "[gem r2 #2] Math['valueOf']()", code: "export const r2 = (Math['valueOf']() as typeof Math).random();\n" },
  { name: '[gem r2 #2] const M = Math.valueOf()', code: 'const M = Math.valueOf() as typeof Math;\nexport const r3 = M.random();\n' },
  { name: '[gem r2 #2] const { valueOf } = Math', code: 'const { valueOf } = Math;\nexport const v = valueOf;\n' },
  { name: '[gem r2 #2] Math.constructor', code: 'export const c = Math.constructor;\n' },
  { name: '[gem r2 #2] Math.__proto__', code: 'export const p = (Math as any).__proto__;\n' },
  { name: "[gem r2 #2] Math.__lookupGetter__('x')", code: "export const g = (Math as any).__lookupGetter__('x');\n" },
  { name: '[gem r2 #2] Math.__defineGetter__', code: "(Math as any).__defineGetter__('x', () => 1);\n" },
  { name: '[gem r2 #2] Date.valueOf()', code: 'export const D = Date.valueOf() as typeof Date;\nexport const t = D.now();\n' },
  { name: '[gem r2 #2] Date.__lookupSetter__', code: "export const s = (Date as any).__lookupSetter__('x');\n" },
  { name: '[gem r2 #2] globalThis.valueOf().Math.random()', code: 'export const r4 = (globalThis.valueOf() as typeof globalThis).Math.random();\n' },
  { name: '[gem r2 #2] globalThis.valueOf().Date.now()', code: 'export const t = (globalThis.valueOf() as typeof globalThis).Date.now();\n' },
  { name: '[gem r2 #2] new (globalThis.valueOf()).Date()', code: 'export const d = new (globalThis.valueOf() as typeof globalThis).Date();\n' },
  { name: '[gem r2 #2] globalThis.valueOf().window', code: 'export const w = (globalThis.valueOf() as any).window;\n' },
  { name: '[gem r2 #2] globalThis.valueOf().setTimeout', code: 'export const st = (globalThis.valueOf() as any).setTimeout;\n' },
  { name: "[gem r2 #2] globalThis.valueOf().require('../ui/pacing')", code: "export const ui = (globalThis.valueOf() as any).require('../ui/pacing');\n" },
  { name: "[gem r2 #2] globalThis['valueOf']()", code: "export const g = (globalThis['valueOf']() as any).Math.random();\n" },
  { name: '[gem r2 #2] self.valueOf()', code: 'declare const self: any;\nexport const r = self.valueOf().Math.random();\n' },
  { name: '[gem r2 #2] global.valueOf()', code: 'declare const global: any;\nexport const r = global.valueOf().Math.random();\n' },
  { name: '[gem r2 #2] globalThis.constructor', code: 'export const c = globalThis.constructor;\n' },
  { name: '[gem r2 #2] globalThis.__proto__', code: 'export const p = (globalThis as any).__proto__;\n' },
  { name: '[gem r2 #2] globalThis.frames.Math.random()', code: 'export const r = (globalThis as any).frames.Math.random();\n' },
  { name: '[gem r2 #2] globalThis.top.window', code: 'export const w = (globalThis as any).top.window;\n' },
  { name: '[gem r2 #2] globalThis.parent.Date.now()', code: 'export const t = (globalThis as any).parent.Date.now();\n' },

  // #3 `?` / `#` segments: posix join folds them, standard ESM truncates the path at them
  { name: "[gem r2 #3] import from '../ui/pacing.ts?/../../core/rng'", code: "import * as p from '../ui/pacing.ts?/../../core/rng';\nexport const a = p;\n" },
  { name: "[gem r2 #3] import from '../ui/pacing.ts#/../../core/rng'", code: "import * as h from '../ui/pacing.ts#/../../core/rng';\nexport const a = h;\n" },
  { name: "[gem r2 #3] import('../ui/pacing.ts?/../../core/rng')", code: "export const dyn = () => import('../ui/pacing.ts?/../../core/rng');\n" },
  { name: "[gem r2 #3] import('../ui/pacing.ts#/../../core/rng')", code: "export const dyn = () => import('../ui/pacing.ts#/../../core/rng');\n" },
  { name: "[gem r2 #3] export * from '../ui/pacing?x=/../../core/rng'", code: "export * from '../ui/pacing?x=/../../core/rng';\n" },

  // Suggestion: backslash check regression (the leading `./` passes the relative-specifier regex)
  { name: String.raw`[gem r2] import './..\\ui\\pacing'`, code: String.raw`import './..\\ui\\pacing';` + '\n' },
];

const GEM_R2_MUST_PASS: readonly Case[] = [
  { name: '[gem r2 #1] export interface window + export const window (runtime const)', code: 'export interface window { x: number }\nexport const window: window = { x: 1 };\nexport const w = window.x;\n' },
  { name: '[gem r2 #1] instantiated namespace Date { export const x = 1 }', code: 'namespace Date { export const x = 1; }\nexport const y = Date.x;\n' },
  { name: '[gem r2 #1] interface Date + instantiated namespace Date', code: 'interface Date { id: number }\nnamespace Date { export const x = 1; }\nexport const y = Date.x;\n' },
  { name: '[gem r2 #1] interface Math + class Math (runtime class)', code: 'interface Math { r(): number }\nclass Math { r() { return 1; } }\nexport const r = new Math().r();\n' },
  { name: "[gem r2 #3] import raw from './rng.ts?raw'", code: "import raw from './rng.ts?raw';\nexport const r = raw;\n" },
  { name: "[gem r2 #3] import('./rng.ts?raw')", code: "export const r = () => import('./rng.ts?raw');\n" },
  { name: '[gem r2 #2] Math.floor / Math.PI / Math.toString() stay legal', code: 'export const a = Math.floor(Math.PI);\nexport const s = Math.toString();\n' },
];

// Round 3 (GPT Sol + Gemini 4 Neon XHigh): whether a namespace emits a runtime value must match
// the real build (esbuild via Vite/Vitest, `isolatedModules: true`): a const enum inside it is
// kept (so the namespace is a local `var`), while `declare` statements and bodiless function
// overloads are erased (so a namespace holding only those is erased and the name stays global).
// Percent-encoded path segments (`%2e%2e` is `..` for native ESM URL resolution) are rejected.
/** Statements that esbuild erases from a namespace body (the namespace emits nothing). */
const ERASED_NAMESPACE_BODIES: readonly (readonly [string, string])[] = [
  ['declare const', 'declare const x: number;'],
  ['export declare const', 'export declare const x: number;'],
  ['declare function', 'declare function f(): void;'],
  ['declare class', 'declare class C {}'],
  ['declare enum', 'declare enum E { A }'],
  ['declare namespace', 'declare namespace N { const y: number; }'],
  ['bodiless function overload', 'function f(): void;'],
];

/** A global use (after an ambient declaration of the same name) that must stay forbidden. */
const AMBIENT_GLOBAL_USES: readonly (readonly [string, string])[] = [
  ['Math', 'declare namespace Math { function random(): number; }\nexport const r = Math.random();\n'],
  ['Date', 'declare class Date { getTime(): number; }\ndeclare namespace Date { function now(): number; }\nexport const t = Date.now();\nexport const d = new Date();\n'],
  ['window', 'declare namespace window { const innerWidth: number; }\nexport const w = window.innerWidth;\n'],
  ['setTimeout', 'declare function setTimeout(cb: () => void, ms: number): number;\nexport const id = setTimeout(() => {}, 1);\n'],
  ['performance', 'declare namespace performance { function now(): number; }\nexport const t = performance.now();\n'],
  ['globalThis', 'declare namespace globalThis { const Math: { random(): number }; const window: any; }\nexport const r2 = globalThis.Math.random();\n'],
  ['require', "declare function require(id: string): any;\nexport const ui = require('../ui/pacing');\n"],
];

const ROUND3_MUST_BLOCK: readonly Case[] = [
  // Gemini r3 #1: namespace with only erased statements + ambient declaration = the real global
  ...AMBIENT_GLOBAL_USES.flatMap(([name, use]) =>
    ERASED_NAMESPACE_BODIES.map(([kind, body]) => ({
      name: `[gem r3 #1] namespace ${name} { ${kind} } + ambient ${name}`,
      code: `namespace ${name} { ${body} }\n${use}`,
    })),
  ),
  { name: '[gem r3 #1] namespace Math { declare const x } alone + Math.random()', code: 'namespace Math { declare const x: number; }\nexport const r = Math.random();\n' },
  { name: '[gem r3 #1] nested namespace Math.A { declare const x } + Math.random()', code: 'namespace Math.A { declare const x: number; }\nexport const r = Math.random();\n' },
  { name: '[gem r3 #1] namespace window { declare const x; function f(): void; } + window', code: 'namespace window { declare const x: number; function f(): void; }\nexport const w = window.innerWidth;\n' },

  // GPT r3 #2 / Gemini r3 #3: percent-encoded dot segments
  { name: "[gpt r3 #2] import './%2e%2e/ui/pacing.ts'", code: "import './%2e%2e/ui/pacing.ts';\n" },
  { name: "[gpt r3 #2] import './.%2e/ui/pacing.ts'", code: "import './.%2e/ui/pacing.ts';\n" },
  { name: "[gpt r3 #2] import './sub/%2e%2e/%2e%2e/ui/pacing.ts'", code: "import './sub/%2e%2e/%2e%2e/ui/pacing.ts';\n" },
  { name: "[r3] import './%2E%2E/ui/pacing.ts' (upper case)", code: "import './%2E%2E/ui/pacing.ts';\n" },
  { name: "[r3] import '../core/%2e%2e/ui/pacing.ts'", code: "import '../core/%2e%2e/ui/pacing.ts';\n" },
  { name: "[r3] import './%2e/rng' (encoded single dot)", code: "import './%2e/rng';\n" },
  { name: "[gem r3 #3] import from './%2e%2e/ui/pacing.ts?/../../../../core/rng'", code: "import * as p from './%2e%2e/ui/pacing.ts?/../../../../core/rng';\nexport const a = p;\n" },
  { name: "[gem r3 #3] import from './%2e%2e/ui/pacing.ts#/../../../../core/rng'", code: "import * as h from './%2e%2e/ui/pacing.ts#/../../../../core/rng';\nexport const a = h;\n" },
  { name: "[gem r3 #3] import('./%2e%2e/ui/pacing.ts?/../../../../core/rng')", code: "export const dyn = () => import('./%2e%2e/ui/pacing.ts?/../../../../core/rng');\n" },
  { name: "[r3] import('./%2e%2e/ui/pacing.ts')", code: "export const dyn = () => import('./%2e%2e/ui/pacing.ts');\n" },
  { name: "[r3] export * from './%2e%2e/ui/pacing'", code: "export * from './%2e%2e/ui/pacing';\n" },
  { name: "[r3] require('./%2e%2e/ui/pacing')", code: "export const ui = require('./%2e%2e/ui/pacing');\n" },
  { name: '[r3] /// <reference path="%2e%2e/ui/pacing.ts" />', code: '/// <reference path="%2e%2e/ui/pacing.ts" />\nexport const a = 1;\n' },
];

/** Names GPT r3 found falsely blocked when a local namespace only holds a const enum. */
const CONST_ENUM_NAMESPACE_NAMES = ['window', 'performance', 'require', 'setTimeout', 'Math', 'Date'] as const;

const ROUND3_MUST_PASS: readonly Case[] = [
  // GPT r3 #1: with isolatedModules a const enum is preserved, so the namespace is a local var
  ...CONST_ENUM_NAMESPACE_NAMES.map(name => ({
    name: `[gpt r3 #1] namespace ${name} { export const enum Flag { A = 1 } } + ${name}.Flag.A`,
    code: `namespace ${name} { export const enum Flag { A = 1 } }\nexport const x = ${name}.Flag.A;\n`,
  })),
  { name: '[gpt r3 #1] namespace window { const enum F { A = 1 } } (not exported) + window', code: 'namespace window { const enum F { A = 1 } }\nexport const w = window;\n' },
  { name: '[gpt r3 #1] namespace window { declare const x; export const enum Flag }', code: 'namespace window { declare const x: number; export const enum Flag { A = 1 } }\nexport const x = window.Flag.A;\n' },
  // Percent signs after `?` / `#` are query / hash, not path
  { name: "[r3] import raw from './rng.ts?raw' still legal", code: "import raw from './rng.ts?raw';\nexport const r = raw;\n" },
  { name: "[r3] import raw from './rng.ts?raw&v=%2e%2e' (percent only in the query)", code: "import raw from './rng.ts?raw&v=%2e%2e';\nexport const r = raw;\n" },
  // Gemini r3 suggestion #2: reference path without `./` to a dot file, ES decorator libs
  { name: '[gem r3] /// <reference path=".hidden.ts" />', code: '/// <reference path=".hidden.ts" />\nexport const a = 1;\n' },
  { name: '[gem r3] /// <reference path=".secret/evil.ts" />', code: '/// <reference path=".secret/evil.ts" />\nexport const a = 1;\n' },
  { name: '[gem r3] /// <reference lib="decorators" />', code: '/// <reference lib="decorators" />\nexport const a = 1;\n' },
  { name: '[gem r3] /// <reference lib="decorators.legacy" />', code: '/// <reference lib="decorators.legacy" />\nexport const a = 1;\n' },
];

const ROUND3_REFERENCE_MUST_BLOCK: readonly Case[] = [
  { name: '[r3] /// <reference path="../ui/pacing.ts" /> still blocked', code: '/// <reference path="../ui/pacing.ts" />\nexport const a = 1;\n' },
  { name: '[r3] /// <reference path="./../../ui/pacing.ts" />', code: '/// <reference path="./../../ui/pacing.ts" />\nexport const a = 1;\n' },
  { name: '[r3] /// <reference path="/abs/x.ts" />', code: '/// <reference path="/abs/x.ts" />\nexport const a = 1;\n' },
  { name: '[r3] /// <reference lib="dom" /> still blocked', code: '/// <reference lib="dom" />\nexport const a = 1;\n' },
  { name: '[r3] /// <reference lib="webworker" /> still blocked', code: '/// <reference lib="webworker" />\nexport const a = 1;\n' },
  { name: '[r3] /// <reference lib="decorators.dom" /> (not an ES lib)', code: '/// <reference lib="decorators.dom" />\nexport const a = 1;\n' },
];

/** Core keys with a JavaScript extension cannot be type-checked, so the guard must report them (not throw). */
const JS_EXTENSIONS = ['js', 'jsx', 'mjs', 'cjs'] as const;

// Round 4 (GPT + Gemini): WHATWG URL parsing (native ESM) strips tab / LF / CR from a specifier
// before resolving it, so `./.\t./ui/x.ts` loads `../ui/x.ts` while posix joining (and tsc) keep
// `.\t.` as a plain directory name. ASCII control characters in the path part are rejected.
/** [escape as written in TS source, label] for the URL-stripped control characters. */
const URL_STRIPPED_CONTROLS: readonly (readonly [string, string])[] = [
  ['\\t', 'tab'],
  ['\\n', 'LF'],
  ['\\r', 'CR'],
];

const ROUND4_MUST_BLOCK: readonly Case[] = [
  ...URL_STRIPPED_CONTROLS.flatMap(([esc, label]) => [
    { name: `[gpt r4 #1] import './..${esc}/ui/pacing.ts' (${label})`, code: `import './..${esc}/ui/pacing.ts';\n` },
    { name: `[gem r4 #1] import './.${esc}./ui/pacing.ts' (${label})`, code: `import './.${esc}./ui/pacing.ts';\n` },
    {
      name: `[gem r4 #1] import from './.${esc}./ui/pacing.ts?/../../../../core/rng' (${label})`,
      code: `import * as p from './.${esc}./ui/pacing.ts?/../../../../core/rng';\nexport const a = p;\n`,
    },
    {
      name: `[gem r4 #1] import from './.${esc}./ui/pacing.ts#/../../../../core/rng' (${label})`,
      code: `import * as h from './.${esc}./ui/pacing.ts#/../../../../core/rng';\nexport const a = h;\n`,
    },
  ]),
  { name: "[gem r4 #1] import('./.\\t./ui/pacing.ts?/../../../../core/rng')", code: "export const dyn = () => import('./.\\t./ui/pacing.ts?/../../../../core/rng');\n" },
  { name: "[r4] export * from './.\\t./ui/pacing'", code: "export * from './.\\t./ui/pacing';\n" },
  { name: "[r4] require('./.\\t./ui/pacing')", code: "export const ui = require('./.\\t./ui/pacing');\n" },
  { name: "[r4] import './sub/.\\t./.\\n./ui/pacing.ts'", code: "import './sub/.\\t./.\\n./ui/pacing.ts';\n" },
  { name: '[r4] raw tab character (not an escape) in the path', code: "import './.\t./ui/pacing.ts';\n" },
  { name: "[r4] import './.\\u0009./ui/pacing.ts' (unicode escape)", code: "import './.\\u0009./ui/pacing.ts';\n" },
  // Any ASCII control character in the path part is rejected, even inside src/core/
  { name: "[r4] import './r\\x00ng' (NUL)", code: "import './r\\x00ng';\n" },
  { name: "[r4] import './rng\\x1f' (US)", code: "import './rng\\x1f';\n" },
  { name: "[r4] import './rng\\x7f' (DEL)", code: "import './rng\\x7f';\n" },
  { name: "[r4] import './rn\\tg' (tab inside src/core/)", code: "import './rn\\tg';\n" },
  { name: '[r4] /// <reference path> with a tab', code: '/// <reference path=".\t./ui/pacing.ts" />\nexport const a = 1;\n' },
];

const ROUND4_CONTROL_MUST_PASS: readonly Case[] = [
  { name: "[r4] import raw from './rng.ts?raw' still legal", code: "import raw from './rng.ts?raw';\nexport const r = raw;\n" },
  { name: "[r4] import raw from './rng.ts?raw&v=%2e%2e' still legal", code: "import raw from './rng.ts?raw&v=%2e%2e';\nexport const r = raw;\n" },
  { name: "[r4] import from './sub/x' and '../core/rng' still legal", code: "import { x } from './sub/x';\nimport { SeededRng } from '../core/rng';\nexport const v = [x, SeededRng];\n" },
  { name: "[r4] import('./rng.ts#hash') still legal", code: "export const r = () => import('./rng.ts#hash');\n" },
];

/** Type-only declarations that a core file can merge with a local value of the same name. */
const ROUND4_TYPES_FILE = 'src/core/r4-types.ts';
const ROUND4_TYPES = [
  'export interface location { readonly v: number }',
  'export interface performance { readonly v: number }',
  'export interface window { readonly v: number }',
  'export interface Math { random(): number }',
  'export interface Date { readonly v: number }',
  'export interface top { readonly v: number }',
  'export interface require { readonly v: number }',
  'export interface setTimeout { readonly v: number }',
  'export default interface DefaultTimer { readonly v: number }',
  '',
].join('\n');

function checkWithTypes(code: string): string[] {
  return findCoreViolations({ ...CONTEXT, [ROUND4_TYPES_FILE]: ROUND4_TYPES, [FIXTURE]: code });
}

const TYPE_MERGE_NAMES = ['location', 'performance', 'window', 'Date', 'top', 'require', 'setTimeout'] as const;

const ROUND4_TYPE_MERGE_MUST_PASS: readonly Case[] = [
  // Gemini r4 #2: `import type` only adds a type meaning; the local value shadows the global
  ...TYPE_MERGE_NAMES.flatMap(name => [
    { name: `[gem r4 #2] import type { ${name} } + const ${name}`, code: `import type { ${name} } from './r4-types';\nconst ${name}: ${name} = { v: 1 };\nexport const r = ${name}.v;\n` },
    { name: `[gem r4 #2] import type { ${name} } + let ${name}`, code: `import type { ${name} } from './r4-types';\nlet ${name}: ${name} = { v: 1 };\n${name} = { v: ${name}.v + 1 };\nexport const r = ${name}.v;\n` },
    { name: `[gem r4 #2] import type { ${name} } + var ${name}`, code: `import type { ${name} } from './r4-types';\nvar ${name}: ${name} = { v: 1 };\nexport const r = ${name}.v;\n` },
    { name: `[gem r4 #2] import type { ${name} } + function ${name}()`, code: `import type { ${name} } from './r4-types';\nfunction ${name}(): ${name} { return { v: 1 }; }\nexport const r = ${name}().v;\n` },
    { name: `[gem r4 #2] import type { ${name} } + namespace ${name}`, code: `import type { ${name} } from './r4-types';\nnamespace ${name} { export const v = 1; }\nexport const r = ${name}.v;\n` },
    { name: `[gem r4 #2] import type { ${name} } + const ${name} + export { ${name} }`, code: `import type { ${name} } from './r4-types';\nconst ${name}: ${name} = { v: 1 };\nexport { ${name} };\n` },
    { name: `[gem r4 #2] import type { ${name} } + const ${name} + { ${name} } shorthand`, code: `import type { ${name} } from './r4-types';\nconst ${name}: ${name} = { v: 1 };\nexport const o = { ${name} };\n` },
  ]),
  { name: '[gem r4 #2] import type { Math } + const Math + Math.random()', code: "import type { Math } from './r4-types';\nconst Math: Math = { random: () => 4 };\nexport const r = Math.random();\n" },
  { name: '[gem r4 #2] import type { Math } + const Math + export { Math }', code: "import type { Math } from './r4-types';\nconst Math: Math = { random: () => 4 };\nexport { Math };\n" },
  { name: '[gem r4 #2] import type { Date } + namespace Date { now } + Date.now()', code: "import type { Date } from './r4-types';\nnamespace Date { export const now = (): number => 0; }\nexport const t = Date.now();\n" },
  { name: '[gem r4 #2] import { type require } + function require()', code: "import { type require } from './r4-types';\nfunction require(s: string): require { return { v: s.length }; }\nexport const n = require('abc').v;\n" },
  { name: '[gem r4 #2] import type setTimeout (default) + const setTimeout', code: "import type setTimeout from './r4-types';\nconst setTimeout: setTimeout = { v: 9 };\nexport const z = setTimeout.v;\n" },
  { name: '[gem r4 #2] import type { performance } + function performance()', code: "import type { performance } from './r4-types';\nfunction performance(): performance { return { v: 100 }; }\nexport const s = performance().v;\n" },
  {
    name: '[gem r4 #2] combined reproduction',
    code: [
      "import type { location, window, Math, top, performance, Date } from './r4-types';",
      "import { type require } from './r4-types';",
      "import type setTimeout from './r4-types';",
      'const location: location = { v: 1 };',
      'function performance(): performance { return { v: 100 }; }',
      'const window: window = { v: 6 };',
      'const Math: Math = { random: () => 42 };',
      'const Date = { now: () => 0, make: (): Date => ({ v: 7 }) };',
      'const top: top = { v: 3 };',
      'function require(s: string): require { return { v: s.length }; }',
      'const setTimeout: setTimeout = { v: 9 };',
      'export const result = location.v + performance().v + window.v + Math.random() + Date.now() + Date.make().v + top.v + require("abc").v + setTimeout.v;',
      'export { location, top };',
      '',
    ].join('\n'),
  },
];

const ROUND4_TYPE_ONLY_MUST_BLOCK: readonly Case[] = [
  // A type-only import alone (or with only an ambient value) leaves the runtime global in place
  { name: '[gem r4 #2] import type { Math } alone + Math.random()', code: "import type { Math } from './r4-types';\nexport const r = Math.random();\n" },
  { name: '[gem r4 #2] import type { Math } + declare const Math + Math.random()', code: "import type { Math } from './r4-types';\ndeclare const Math: { random(): number };\nexport const r = Math.random();\n" },
  { name: '[r4] import type { Date } alone + Date.now()', code: "import type { Date } from './r4-types';\nexport const t = Date.now();\n" },
  { name: '[r4] import type { Date } + declare namespace Date + Date.now()', code: "import type { Date } from './r4-types';\ndeclare namespace Date { function now(): number; }\nexport const t = Date.now();\n" },
  { name: '[r4] import type { window } alone + window', code: "import type { window } from './r4-types';\nexport const w = window;\n" },
  { name: '[r4] import type { performance } + declare function performance', code: "import type { performance } from './r4-types';\ndeclare function performance(): performance;\nexport const p = performance();\n" },
  { name: '[r4] import { type require } alone + require(../ui/pacing)', code: "import { type require } from './r4-types';\nexport const ui = require('../ui/pacing');\n" },
  { name: '[r4] import type setTimeout (default) alone + setTimeout()', code: "import type setTimeout from './r4-types';\nexport const id = setTimeout(() => {}, 1);\n" },
  { name: '[r4] import type { top } + declare const top + top.Math.random()', code: "import type { top } from './r4-types';\ndeclare const top: any;\nexport const r = top.Math.random();\n" },
];

// ---------------------------------------------------------------------------------------------
// Round 5 review
// ---------------------------------------------------------------------------------------------

const ROUND5_INSTANTIATION_MUST_BLOCK: readonly Case[] = [
  // Gemini r5 #1: an instantiation expression `expr<T>` is an ExpressionWithTypeArguments; its
  // expression is evaluated at runtime (only the type arguments are erased)
  {
    name: '[gem r5 #1] IIFE<string> with Math.random() and Date.now()',
    code: 'export const f = (() => {\n  const r = Math.random();\n  return <T>(tag: T) => ({ tag, r, now: Date.now() });\n})()<string>;\n',
  },
  { name: '[gem r5 #1] (class<T> { r = Math.random() })<number>', code: 'export const C = (class<T> {\n  readonly r = Math.random();\n  v?: T;\n})<number>;\n' },
  { name: '[gem r5 #1] (class<T> { t = Date.now() })<number>', code: 'export const C = (class<T> {\n  readonly t = Date.now();\n  v?: T;\n})<number>;\n' },
  { name: '[gem r5 #1] IIFE<string> with new Date() / Date()', code: 'export const f = (() => {\n  const a = new Date().getTime();\n  const b = Date();\n  return <T>(t: T) => [t, a, b];\n})()<string>;\n' },
  { name: '[gem r5 #1] (<T>() => globalThis)<string>', code: 'export const g = (<T>() => globalThis)<string>;\n' },
  { name: '[gem r5 #1] IIFE<string> reading globalThis.setTimeout', code: 'export const f = (() => {\n  const g = globalThis as unknown as { setTimeout?: unknown };\n  return <T>(t: T) => [t, typeof g.setTimeout];\n})()<string>;\n' },
  { name: "[gem r5 #1] (<T>() => require('../ui/x'))<string>", code: "export const f = (<T>() => require('../ui/x'))<string>;\n" },
  { name: '[gem r5 #1] (<T>() => window)<string>', code: 'export const w = (<T>() => window)<string>;\n' },
  { name: '[gem r5 #1] Math.random<number>', code: 'export const r = Math.random<number>;\n' },
  { name: '[gem r5 #1] (Math<number>).random()', code: 'export const r = (Math<number>).random();\n' },
  { name: '[gem r5 #1] const D = Date<never>; new D()', code: 'const D = Date<never>;\nexport const d = new D();\n' },
  { name: '[gem r5 #1] (Date<never>)()', code: 'export const d = (Date<never>)();\n' },
  { name: '[gem r5 #1] (globalThis<never>).Date.now()', code: 'export const t = (globalThis<never>).Date.now();\n' },
  { name: '[gem r5 #1] (setTimeout<never>)(...)', code: 'export const id = (setTimeout<never>)(() => {}, 1);\n' },
];

const ROUND5_INSTANTIATION_MUST_PASS: readonly Case[] = [
  // Type arguments (and implements / interface extends) stay type positions
  { name: '[gem r5 #1] id<Date>', code: 'const id = <T>(x: T) => x;\nexport const idDate = id<Date>;\n' },
  { name: '[gem r5 #1] id<typeof globalThis.Math>', code: 'const id = <T>(x: T) => x;\nexport const idMath = id<typeof globalThis.Math>;\n' },
  { name: '[gem r5 #1] id<typeof Math.random>', code: 'const id = <T>(x: T) => x;\nexport const idRandom = id<typeof Math.random>;\n' },
  { name: '[gem r5 #1] class B extends A<Date>', code: 'class A<T> { v?: T }\nexport class B extends A<Date> {}\n' },
  { name: '[gem r5 #1] interface W extends Math', code: 'export interface W extends Math { readonly extra: number }\n' },
  { name: '[gem r5 #1] interface G extends globalThis.Math', code: 'export interface G extends globalThis.Math { readonly extra: number }\n' },
  { name: "[gem r5 #1] class R implements Pick<Math, 'PI'>", code: "export class R implements Pick<Math, 'PI'> {\n  readonly PI = 3;\n}\n" },
];

const ROUND5_TYPE_NAMES = ['location', 'window', 'performance', 'setTimeout', 'Math', 'Date'] as const;

const ROUND5_TYPE_ONLY_MUST_PASS: readonly Case[] = [
  // Gemini r5 #2: a local type-only declaration as default export / import-equals target is erased
  ...ROUND5_TYPE_NAMES.flatMap(name => [
    { name: `[gem r5 #2] interface ${name}; export default ${name}`, code: `interface ${name} { readonly row: number; readonly col: number }\nexport default ${name};\n` },
    { name: `[gem r5 #2] type ${name}; export default ${name}`, code: `type ${name} = { readonly row: number };\nexport default ${name};\n` },
    { name: `[gem r5 #2] uninstantiated namespace ${name}; export default ${name}`, code: `namespace ${name} { export interface Point { readonly x: number } }\nexport default ${name};\n` },
    {
      name: `[gem r5 #2] import Loc = ${name}; import Point = ${name}.inner.Point (type-only namespace)`,
      code: `namespace ${name} {\n  export namespace inner {\n    export interface Point { readonly x: number; readonly y: number }\n  }\n}\nimport Loc = ${name};\nimport Point = ${name}.inner.Point;\nexport type Combined = Loc.inner.Point & Point;\n`,
    },
  ]),
];

const ROUND5_TYPE_ONLY_MUST_BLOCK: readonly Case[] = [
  // export default of a name with a runtime meaning (or none) still reads the global
  { name: '[gem r5 #2] import type { location }; export default location', code: "import type { location } from './r4-types';\nexport default location;\n" },
  { name: '[gem r5 #2] import type { Math }; export default Math', code: "import type { Math } from './r4-types';\nexport default Math;\n" },
  { name: '[gem r5 #2] declare const location; export default location', code: 'declare const location: { readonly v: number };\nexport default location;\n' },
  { name: '[gem r5 #2] interface location + declare const location; export default location', code: 'interface location { readonly v: number }\ndeclare const location: location;\nexport default location;\n' },
  { name: '[gem r5 #2] export default window (undeclared)', code: 'export default window;\n' },
  { name: '[gem r5 #2] export default Math (lib global)', code: 'export default Math;\n' },
  // import-equals that reads a runtime value
  { name: '[gem r5 #2] import M = globalThis.Math (unused)', code: 'import M = globalThis.Math;\nexport type T = typeof M;\n' },
  { name: '[gem r5 #2] import R = Math.random (unused)', code: 'import R = Math.random;\nexport type T = typeof R;\n' },
  { name: '[gem r5 #2] import W = window (unused)', code: 'import W = window;\nexport type T = typeof W;\n' },
  { name: '[gem r5 #2] namespace Math { declare function random }; import r = Math.random', code: 'namespace Math { export declare function random(): number }\nimport r = Math.random;\nexport const x = r();\n' },
  // A type-only namespace alias is only erased while the alias itself is never used as a value
  { name: '[r5] type-only namespace location; export import Loc = location', code: 'namespace location { export interface Point { readonly x: number } }\nexport import Loc = location;\n' },
  { name: '[r5] type-only namespace location; import Loc = location; export const v = Loc', code: 'namespace location { export interface Point { readonly x: number } }\nimport Loc = location;\nexport const v = Loc;\n' },
  { name: '[r5] type-only namespace location; import Loc = location; export { Loc }', code: 'namespace location { export interface Point { readonly x: number } }\nimport Loc = location;\nexport { Loc };\n' },
  { name: '[r5] type-only namespace location; import Loc = location; export default Loc', code: 'namespace location { export interface Point { readonly x: number } }\nimport Loc = location;\nexport default Loc;\n' },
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

  describe('round-1 review: must be blocked', () => {
    it.each(ROUND1_MUST_BLOCK)('$name', ({ code }) => {
      expect(check(code), `expected a violation for:\n${code}`).not.toEqual([]);
    });
  });

  describe('round-2 review: must be blocked', () => {
    it.each(ROUND2_MUST_BLOCK)('$name', ({ code }) => {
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

  describe('round-1 review: must pass', () => {
    it.each(ROUND1_MUST_PASS)('$name', ({ code }) => {
      expect(check(code), `expected no violation for:\n${code}`).toEqual([]);
    });
  });

  describe('round-2 review: must pass', () => {
    it.each(ROUND2_MUST_PASS)('$name', ({ code }) => {
      expect(check(code), `expected no violation for:\n${code}`).toEqual([]);
    });
  });

  describe('round-2 gemini review: must be blocked', () => {
    it.each(GEM_R2_MUST_BLOCK)('$name', ({ code }) => {
      expect(check(code), `expected a violation for:\n${code}`).not.toEqual([]);
    });
  });

  describe('round-2 gemini review: must pass', () => {
    it.each(GEM_R2_MUST_PASS)('$name', ({ code }) => {
      expect(check(code), `expected no violation for:\n${code}`).toEqual([]);
    });
  });

  describe('round-3 review: must be blocked', () => {
    it.each([...ROUND3_MUST_BLOCK, ...ROUND3_REFERENCE_MUST_BLOCK])('$name', ({ code }) => {
      expect(check(code), `expected a violation for:\n${code}`).not.toEqual([]);
    });
  });

  describe('round-3 review: must pass', () => {
    it.each(ROUND3_MUST_PASS)('$name', ({ code }) => {
      expect(check(code), `expected no violation for:\n${code}`).toEqual([]);
    });
  });

  describe('round-3 review: violation messages', () => {
    it('explains that percent-encoded import paths are not accepted', () => {
      const [message, ...rest] = check("import './%2e%2e/ui/pacing.ts';\n");
      expect(rest).toEqual([]);
      expect(message).toMatch(/^src\/core\/fixture\.ts:1: forbidden import "\.\/%2e%2e\/ui\/pacing\.ts" — .*percent-encoded/);
    });
  });

  describe('round-4 review: must be blocked', () => {
    it.each(ROUND4_MUST_BLOCK)('$name', ({ code }) => {
      expect(check(code), `expected a violation for:\n${code}`).not.toEqual([]);
    });
    it.each(ROUND4_TYPE_ONLY_MUST_BLOCK)('$name', ({ code }) => {
      expect(checkWithTypes(code), `expected a violation for:\n${code}`).not.toEqual([]);
    });
  });

  describe('round-4 review: must pass', () => {
    it.each(ROUND4_CONTROL_MUST_PASS)('$name', ({ code }) => {
      expect(check(code), `expected no violation for:\n${code}`).toEqual([]);
    });
    it.each(ROUND4_TYPE_MERGE_MUST_PASS)('$name', ({ code }) => {
      expect(checkWithTypes(code), `expected no violation for:\n${code}`).toEqual([]);
    });
  });

  describe('round-4 review: violation messages', () => {
    it('explains that control characters in import paths are not accepted, with the character escaped', () => {
      const [message, ...rest] = check("import './.\\t./ui/pacing.ts';\n");
      expect(rest).toEqual([]);
      expect(message).toMatch(/^src\/core\/fixture\.ts:1: forbidden import "\.\/\.\\t\.\/ui\/pacing\.ts" — .*control character/);
    });
  });

  describe('round-5 review: must be blocked', () => {
    it.each([...ROUND5_INSTANTIATION_MUST_BLOCK, ...ROUND5_TYPE_ONLY_MUST_BLOCK])('$name', ({ code }) => {
      expect(checkWithTypes(code), `expected a violation for:\n${code}`).not.toEqual([]);
    });
  });

  describe('round-5 review: must pass', () => {
    it.each([...ROUND5_INSTANTIATION_MUST_PASS, ...ROUND5_TYPE_ONLY_MUST_PASS])('$name', ({ code }) => {
      expect(checkWithTypes(code), `expected no violation for:\n${code}`).toEqual([]);
    });
  });

  describe('round-2 gemini review: JavaScript files in src/core/', () => {
    it.each(JS_EXTENSIONS)('reports src/core/*.%s (with a .d.ts shim) instead of throwing', ext => {
      const files = {
        ...CONTEXT,
        [`src/core/probe.${ext}`]: "import { a } from '../ui/pacing';\nexport const r = Math.random() + a;\n",
        'src/core/probe.d.ts': 'export declare const r: number;\n',
        [FIXTURE]: `import { r } from './probe.${ext}';\nexport const x = r;\n`,
      };
      let violations: string[] = [];
      expect(() => {
        violations = findCoreViolations(files);
      }).not.toThrow();
      expect(violations).toHaveLength(1);
      expect(violations[0]).toMatch(new RegExp(`^src/core/probe\\.${ext}: .*\\.ts/\\.tsx/\\.mts/\\.cts`));
    });
  });
});
