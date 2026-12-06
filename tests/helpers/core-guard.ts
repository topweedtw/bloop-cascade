/**
 * Static purity guard for src/core/, built on the TypeScript compiler API.
 *
 * Input is an in-memory map of repo-relative posix paths (`src/core/engine.ts`) to source text,
 * so the guard can be exercised with fixtures. Only files under `src/core/` are checked; other
 * entries are context (they can be imported, but are never reported).
 *
 * Design
 * 1. Globals are resolved by the real binder. `findCoreViolations` builds one in-memory
 *    `ts.Program` (options mirror tsconfig.core.json: ES2022 lib, `types: []`, Bundler resolution;
 *    every file is forced to be a module, as Vite treats it) and asks the TypeChecker what each
 *    identifier refers to. An identifier refers to a global when it has no symbol (e.g. `window`,
 *    `require`), or every declaration of its symbol that creates a runtime value is in a default
 *    lib file or ambient (it or an ancestor has a `declare` modifier, which covers `declare global`
 *    / `declare module`, or it is in a `.d.ts` file; checked with the public `ts.getModifiers`
 *    API), or it is a type-only import / a symbol without a value meaning. Import declarations count
 *    as runtime declarations only when they are not type-only and their target has a value, so
 *    `import type { location }` merged with a local `const location` is local, while a type-only
 *    import alone (or with only a `declare const`) is still the global. Type-only declarations
 *    (interface, type alias, type parameter, uninstantiated namespace, bodiless function overload)
 *    are ignored, so `interface Math {}` + `declare const Math` is still the global. A namespace
 *    is uninstantiated when esbuild erases it: its body only holds `declare` statements, bodiless
 *    overloads, types and the like; a const enum instantiates it (kept under `isolatedModules`).
 *    Any runtime declaration (var/let/const/function/class/enum/parameter/import/instantiated namespace/
 *    `import X = ...`) is local. Lib SourceFiles are cached per process.
 *    Type positions: type nodes, interfaces, type aliases, type arguments and the expression of
 *    `implements` / interface `extends`. The expression of class `extends` and of an instantiation
 *    expression (`f<string>`, `(class<T> {})<number>`, also a value-transparent wrapper) is a value.
 *    Erased type references are not value reads either: `export default X` (bare identifier) and
 *    the leftmost name of `import A = X.b.c`, when `X` only has non-ambient type-only declarations
 *    in the same file (interface, type alias, uninstantiated namespace; esbuild emits nothing).
 *    For `import A = ...` the declaration must also not be exported, its target must have no value
 *    and `A` must only be used in type positions; otherwise esbuild emits `const A = X.b.c`.
 * 2. Escape analysis instead of alias tracking. The global `Math`, `Date` and the global object
 *    (`globalThis` / `self` / `global` / `frames` / `top` / `parent`, including
 *    `globalThis.globalThis...`) may only be used as
 *    the object of a member access with a statically known key (identifier, or a string /
 *    no-substitution template literal after `unwrap`). `Date` may also be called through `new`,
 *    a call or a tag (all reported as wall-clock reads), used with `instanceof`, or `typeof`.
 *    Any other use (alias, argument, array/object element, dynamic key, `x || Math`, `export`,
 *    destructuring with a rest element or a dynamic key, ...) is reported as an escape that cannot
 *    be statically verified. On Math, Date and the global object, the Object.prototype members
 *    `valueOf` (returns the object itself), `constructor`, `__proto__`, `__defineGetter__`,
 *    `__defineSetter__`, `__lookupGetter__` and `__lookupSetter__` are escapes too. Apart from
 *    those, `Math.random` is the only forbidden Math member. The forbidden static
 *    `Date` members are `now` (clock), `call` / `apply` / `bind` (call Date) and `constructor`
 *    (Function); every other static key (`UTC`, `parse`, `prototype`, `name`, `length`,
 *    `toString`, ...) is allowed. `Date.prototype` is followed one step further so that
 *    `Date.prototype.constructor` (=== Date, also via a static `['constructor']` key or
 *    destructuring) is forbidden; a dynamic key on it is an escape. DOM / timer globals are
 *    forbidden in any value position.
 * 3. Import boundary. Module references are import/export declarations, `import x = require()`,
 *    `import()`, import types, `declare module '...'`, `/// <reference path>`, and calls of the
 *    global `require` (which must be called directly; any other use of it is a violation). A
 *    specifier must match `/^\.{1,2}(\/|$)/`, contain no backslash, and resolve (posix join, no
 *    clamping above the repo root) inside `src/core/`, both as written and cut at the first `?` /
 *    `#` (`./rng.ts?raw` is fine, `../ui/x.ts?/../../core/rng` is not). A `%` in the path part
 *    (before `?` / `#`) is a violation, because native ESM decodes `%2e%2e` to `..`; so is an ASCII
 *    control character (`[\x00-\x1f\x7f]`), because the WHATWG URL parser strips tab / LF / CR
 *    (`./.\t./ui/x.ts` loads `../ui/x.ts`). The WHATWG URL resolution itself (`new URL(spec,
 *    file:///...)`, the native ESM view) must also stay inside `src/core/`. Non-literal `import()` / `require()`
 *    arguments, `/// <reference types>`, `/// <reference lib>` naming anything but an ES standard
 *    lib (`es5`, `es6`, `es2015`..., `es20xx.*`, `esnext`, `esnext.*`, `decorators`,
 *    `decorators.legacy`; so `dom`, `dom.*`,
 *    `webworker`, `scripthost` are violations), and `import.meta.glob` / `globEager` /
 *    `globEagerDefault` / `resolve` are always violations. Core keys that are not `.ts` / `.tsx` /
 *    `.mts` / `.cts` (e.g. `.js` with a `.d.ts` shim) are reported instead of being type-checked;
 *    tests/repo.invariants.test.ts also requires that no such file exists on disk.
 *
 * `unwrap` (parentheses, `as`, `satisfies`, `!`, `<T>x`, last operand of a comma) is shared by every
 * position: member objects, keys, require/import arguments and import.meta accesses.
 *
 * Known limitations (outside the PR #5 rules, not blocked): `eval(...)`, `new Function(...)` and
 * other ways to run code from strings (e.g. `Math.floor.constructor`, `Date.toString.constructor`); `with` statements (invalid
 * in ES modules; `with (Math)` is reported as an escape anyway); network / storage APIs that are
 * not in the DOM list (e.g. `fetch`, `indexedDB`); `module.require` / `createRequire`; members of
 * non-tracked globals (`Reflect`, `Object`, ...) are not inspected beyond their arguments.
 * Passing Math/Date/globalThis to another file is blocked at the source because the value
 * escapes there. A value imported from an ambient-only export (`export declare const M: typeof
 * Math` in a `.ts`, or a `.d.ts` shim) counts as local and is not reported; the declaration is
 * erased, so the import has no runtime binding and cannot yield the real Math/Date.
 * `Date.prototype` itself may be passed around (`const p = Date.prototype; new p.constructor()`,
 * `({ constructor: D } = Date.prototype)` as an assignment, passing it to a function); only direct
 * member reads and variable destructuring of it are checked. `import.meta` may be aliased or
 * destructured (`const meta = import.meta; meta.glob(...)`); only direct `import.meta.<key>`
 * reads are checked (round-2 review could not confirm that Vite expands the aliased form).
 * Accepted false positives (rare in src/core/): `import A = X.b; import B = A.c` with a type-only
 * namespace `X` (only direct aliases of a local type-only namespace are accepted), and
 * `export default X` / `import A = X.b` where `X` is ambient (`declare namespace X`,
 * `declare global { interface X {} }`); `x.constructor === Date` and `'floor' in Math`
 * (Math/Date as a comparison / `in` operand is an escape); lowercase intrinsic `.tsx` tags such as
 * `<window />` (read as the global). A re-export chain through `export type { X as Math }` in a
 * barrel file is resolved to the aliased value symbol (counts as local); tsc rejects its value use
 * (TS1362) and the ESM import has no runtime binding.
 * Round-6 residual (documented, not blocking): assignment destructuring after a prior declaration
 * (`let floor; ({ floor } = Math)`) is reported as an escape, while `const { floor } = Math` is
 * allowed; `import Loc = location` plus a statement label also named `Loc` is conservatively
 * reported, because labels have no checker symbol.
 */

import path from 'node:path';
import ts from 'typescript';

export type SourceFiles = Readonly<Record<string, string>>;

const CORE_PREFIX = 'src/core/';
const CORE_DIR = 'src/core';
/** Virtual absolute root for the in-memory program. */
const VIRTUAL_ROOT = '/__repo__/';

const FIX_RANDOM = 'Use SeededRng from src/core/rng.ts instead of Math.random() so src/core stays deterministic.';
const FIX_CLOCK = 'Do not read wall-clock time in src/core/; pass elapsed time or ticks from src/ui/ instead.';
const FIX_DOM =
  'src/core/ must stay pure and DOM/timer-free (also enforced by tsconfig.core.json); move browser/timer code to src/ui/.';
const FIX_ESCAPE =
  'Math/Date/globalThis escapes and cannot be statically verified; use them only as `Math.member` / `Date.UTC` with a static member name.';
const FIX_DATE_CONSTRUCTOR =
  '`Date.constructor` is Function and `Date.prototype.constructor` is Date; neither can be statically verified in src/core/.';
const FIX_IMPORT = 'src/core/ must only import relative modules that stay inside src/core/.';
const FIX_CONTROL =
  'import paths must not contain control characters (native ESM strips tab / LF / CR, so `./.\\t./ui/x.ts` loads `../ui/x.ts`); write the path with plain characters.';
const FIX_PERCENT =
  'percent-encoded import paths are not accepted (native ESM decodes `%2e%2e` to `..`); write the path with plain characters.';
const FIX_DYNAMIC = 'use a string literal specifier that stays inside src/core/.';
const FIX_REQUIRE = 'call require only directly with a string literal that stays inside src/core/ (prefer import).';
const FIX_DIRECTIVE = 'src/core/ must not pull in extra type or lib declarations; keep it on the ES standard libs.';
const FIX_META = 'Vite expands import.meta.glob/resolve at build time and can pull files from outside src/core/.';
const FIX_EXTENSION = 'src/core/ only allows .ts/.tsx/.mts/.cts sources (JavaScript files cannot be checked by this guard).';
/** Source extensions the guard can type-check (`.d.ts` and friends end in one of them). */
const CORE_SOURCE_EXTENSION = /\.(ts|tsx|mts|cts)$/;

const DOM_AND_TIMER_GLOBALS: ReadonlySet<string> = new Set([
  'window',
  'document',
  'localStorage',
  'sessionStorage',
  'navigator',
  'location',
  'performance',
  'matchMedia',
  'setTimeout',
  'setInterval',
  'clearTimeout',
  'clearInterval',
  'requestAnimationFrame',
  'cancelAnimationFrame',
]);

/**
 * Global identifiers that evaluate to the global object itself (`globalThis.Math` === `Math`).
 * In a browser top-level window, `frames`, `top` and `parent` are the window as well.
 */
const GLOBAL_OBJECT_NAMES: ReadonlySet<string> = new Set(['globalThis', 'self', 'global', 'frames', 'top', 'parent']);
/**
 * Object.prototype members that return or expose the object itself (`Math.valueOf() === Math`,
 * `globalThis.valueOf() === globalThis`) or its prototype / constructor. Reading them from Math,
 * Date or the global object is an escape (`Date.constructor` keeps its own message).
 */
const SELF_EXPOSING_MEMBERS: ReadonlySet<string> = new Set([
  'valueOf',
  'constructor',
  '__proto__',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
]);
/** Static `Date` members that read the clock or call `Date` / `Function` (`Date.constructor === Function`). */
const DATE_FORBIDDEN_MEMBERS: ReadonlySet<string> = new Set(['now', 'call', 'apply', 'bind', 'constructor']);
/**
 * `es<n>(.*)`, `esnext(.*)` and the ES decorator libs (`decorators`, `decorators.legacy`, which
 * lib.es5.d.ts references itself): lib references that only restate ES standard library types.
 */
const ES_LIB_REFERENCE = /^(es(\d+|next)(\..+)?|decorators(\.legacy)?)$/i;
const IMPORT_META_FORBIDDEN: ReadonlySet<string> = new Set(['glob', 'globEager', 'globEagerDefault', 'resolve']);

const COMPILER_OPTIONS: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  lib: ['lib.es2022.d.ts'],
  types: [],
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  moduleDetection: ts.ModuleDetectionKind.Force,
  noEmit: true,
  skipLibCheck: true,
};

// ---------------------------------------------------------------------------------------------
// In-memory program
// ---------------------------------------------------------------------------------------------

const libSourceFiles = new Map<string, ts.SourceFile | undefined>();
const LIB_DIR = path.posix.dirname(ts.getDefaultLibFilePath(COMPILER_OPTIONS).split(path.sep).join('/'));

function isLibPath(fileName: string): boolean {
  return fileName.startsWith(`${LIB_DIR}/`);
}

function createProgram(files: SourceFiles): ts.Program {
  const virtual = new Map(Object.entries(files).map(([file, code]) => [VIRTUAL_ROOT + file, code]));
  const host: ts.CompilerHost = {
    getSourceFile(fileName, languageVersion) {
      const code = virtual.get(fileName);
      if (code !== undefined) return ts.createSourceFile(fileName, code, languageVersion, true);
      if (!isLibPath(fileName)) return undefined;
      if (!libSourceFiles.has(fileName)) {
        const text = ts.sys.readFile(fileName);
        libSourceFiles.set(fileName, text === undefined ? undefined : ts.createSourceFile(fileName, text, languageVersion, true));
      }
      return libSourceFiles.get(fileName);
    },
    getDefaultLibFileName: options => ts.getDefaultLibFilePath(options),
    getDefaultLibLocation: () => LIB_DIR,
    writeFile: () => undefined,
    getCurrentDirectory: () => VIRTUAL_ROOT,
    getCanonicalFileName: fileName => fileName,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: fileName => virtual.has(fileName) || (isLibPath(fileName) && ts.sys.fileExists(fileName)),
    readFile: fileName => virtual.get(fileName) ?? (isLibPath(fileName) ? ts.sys.readFile(fileName) : undefined),
    directoryExists: dir => {
      const prefix = dir.endsWith('/') ? dir : `${dir}/`;
      return [...virtual.keys()].some(f => f.startsWith(prefix)) || (isLibPath(prefix) && ts.sys.directoryExists(dir));
    },
    getDirectories: () => [],
  };
  return ts.createProgram([...virtual.keys()], COMPILER_OPTIONS, host);
}

// ---------------------------------------------------------------------------------------------
// Shared syntax helpers
// ---------------------------------------------------------------------------------------------

/**
 * Inner expression of a value-transparent wrapper (`(x)`, `x as T`, `x satisfies T`, `x!`, `<T>x`,
 * `(a, x)`, instantiation expression `x<T>`).
 */
function wrappedExpression(node: ts.Node): ts.Expression | undefined {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    (ts.isExpressionWithTypeArguments(node) && !ts.isHeritageClause(node.parent))
  ) {
    return node.expression;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.CommaToken) return node.right;
  return undefined;
}

/** Strips value-transparent wrappers. Used for every position (objects, keys, specifiers, arguments). */
function unwrap(expr: ts.Expression): ts.Expression {
  for (let inner = wrappedExpression(expr); inner; inner = wrappedExpression(expr)) expr = inner;
  return expr;
}

/** Outermost expression that evaluates to the same value as `node` (inverse of `unwrap`). */
function outermost(node: ts.Expression): ts.Expression {
  while (node.parent && wrappedExpression(node.parent) === node) node = node.parent as ts.Expression;
  return node;
}

function staticString(expr: ts.Expression | undefined): string | undefined {
  if (!expr) return undefined;
  const e = unwrap(expr);
  return ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) ? e.text : undefined;
}

function propertyKey(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name)) return staticString(name.expression);
  return undefined;
}

/**
 * True when the node is in an ambient context (never emitted, so it neither runs nor shadows a
 * runtime global): it or an ancestor has a `declare` modifier (this covers `declare global` and
 * `declare module '...'`), or it is in a `.d.ts` file. Uses public API only.
 */
function isAmbient(node: ts.Node): boolean {
  if (node.getSourceFile().isDeclarationFile) return true;
  for (let n: ts.Node | undefined = node; n; n = n.parent) {
    if (ts.canHaveModifiers(n) && ts.getModifiers(n)?.some(m => m.kind === ts.SyntaxKind.DeclareKeyword)) return true;
  }
  return false;
}

/**
 * Syntactic version of the module instance state, matching what esbuild (Vite / Vitest) emits
 * under `isolatedModules: true` (public API only): a namespace is instantiated (emits a local
 * `var`) unless its body holds only erased statements: `declare` statements, bodiless function
 * overloads, types, uninstantiated namespaces, non-exported `import X = ...` aliases and export
 * declarations. A const enum is kept under `isolatedModules` (TypeScript implies
 * `preserveConstEnums`, esbuild emits it), so it instantiates the namespace.
 * When in doubt it answers "not instantiated", so the name is treated as the global (fail closed).
 */
function isInstantiatedModule(decl: ts.ModuleDeclaration): boolean {
  const body = decl.body;
  if (!body) return false;
  if (ts.isModuleDeclaration(body)) return isInstantiatedModule(body);
  if (!ts.isModuleBlock(body)) return false;
  return body.statements.some(statement => {
    if (ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some(m => m.kind === ts.SyntaxKind.DeclareKeyword)) return false;
    if (ts.isFunctionDeclaration(statement) && statement.body === undefined) return false;
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) return false;
    if (ts.isModuleDeclaration(statement)) return isInstantiatedModule(statement);
    if (ts.isImportEqualsDeclaration(statement)) return !!ts.getModifiers(statement)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isExportDeclaration(statement) || ts.isEmptyStatement(statement)) return false;
    return true;
  });
}

/** True when the declaration creates a runtime value (anything except erased, type-only declarations). */
function declaresRuntimeValue(decl: ts.Declaration): boolean {
  if (ts.isInterfaceDeclaration(decl) || ts.isTypeAliasDeclaration(decl) || ts.isTypeParameterDeclaration(decl)) return false;
  if (ts.isModuleDeclaration(decl)) return isInstantiatedModule(decl);
  if (ts.isFunctionDeclaration(decl)) return decl.body !== undefined;
  return true;
}

/** Declarations that bind a local name to an imported (aliased) symbol. */
function isImportAliasDeclaration(decl: ts.Declaration): boolean {
  return ts.isImportClause(decl) || ts.isImportSpecifier(decl) || ts.isNamespaceImport(decl) || ts.isImportEqualsDeclaration(decl);
}

/** The `import A = X.b.c` whose entity name starts with `id` (`X`), if any. */
function importEqualsOf(id: ts.Identifier): ts.ImportEqualsDeclaration | undefined {
  let n: ts.Node = id;
  while (ts.isQualifiedName(n.parent) && n.parent.left === n) n = n.parent;
  const p = n.parent;
  return ts.isImportEqualsDeclaration(p) && p.moduleReference === n ? p : undefined;
}

function walk(node: ts.Node, visit: (n: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, child => walk(child, visit));
}

/** True for `implements X` / interface `extends X` (type positions), false for class `extends` and instantiation expressions. */
function isTypeHeritage(node: ts.ExpressionWithTypeArguments): boolean {
  const clause = node.parent;
  return ts.isHeritageClause(clause) && !(clause.token === ts.SyntaxKind.ExtendsKeyword && ts.isClassLike(clause.parent));
}

/** True when the node sits in a type-only position (no runtime value is read). */
function inTypePosition(node: ts.Node): boolean {
  for (let n: ts.Node = node; n.parent; n = n.parent) {
    const p = n.parent;
    if (ts.isExpressionWithTypeArguments(p)) {
      // Type arguments are erased. The expression is a type in `implements` / interface `extends`;
      // it is evaluated at runtime in `class A extends B` and in an instantiation expression
      // (`f<string>`, `(class<T> {})<number>`), so the walk goes on (p is itself a TypeNode).
      if (p.expression !== n) return true;
      if (isTypeHeritage(p)) return true;
      continue;
    }
    if (ts.isTypeNode(p) || ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Per-file analysis
// ---------------------------------------------------------------------------------------------

/** A global value being followed: `[]` is the global object, `['Math']` is Math, and so on. */
type GlobalPath = readonly string[];

/**
 * `Date.prototype` is followed only through direct member reads and destructuring (to catch
 * `.constructor`); any other use of it is allowed (see known limitations).
 */
const DATE_PROTOTYPE: GlobalPath = ['Date', 'prototype'];

function isDatePrototype(gpath: GlobalPath): boolean {
  return gpath.length === 2 && gpath[0] === 'Date' && gpath[1] === 'prototype';
}

class FileAnalysis {
  readonly api: string[] = [];
  readonly imports: string[] = [];

  constructor(
    private readonly file: string,
    private readonly sf: ts.SourceFile,
    private readonly program: ts.Program,
    private readonly checker: ts.TypeChecker,
  ) {}

  run(): this {
    this.referenceDirectives();
    walk(this.sf, node => {
      if (ts.isIdentifier(node)) this.identifier(node);
      else if (ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword) this.importMeta(node);
      else this.moduleReference(node);
    });
    return this;
  }

  private where(node: ts.Node | number): string {
    const pos = typeof node === 'number' ? node : node.getStart(this.sf);
    return `${this.file}:${this.sf.getLineAndCharacterOfPosition(pos).line + 1}`;
  }

  private reportApi(node: ts.Node, label: string, fix: string): void {
    const message = `${this.where(node)}: forbidden "${label}" — ${fix}`;
    if (!this.api.includes(message)) this.api.push(message);
  }

  private reportImport(node: ts.Node | number, message: string): void {
    const full = `${this.where(node)}: ${message}`;
    if (!this.imports.includes(full)) this.imports.push(full);
  }

  // --- Global resolution ---------------------------------------------------------------------

  /** Symbol read by an identifier in a value position, or `null` when the identifier is not a value read. */
  private referencedSymbol(id: ts.Identifier): ts.Symbol | undefined | null {
    if (isAmbient(id)) return null;
    const p = id.parent;
    if (ts.isShorthandPropertyAssignment(p) && p.name === id) return this.checker.getShorthandAssignmentValueSymbol(p);
    if (ts.isExportSpecifier(p)) {
      const exportDecl = p.parent.parent;
      if (exportDecl.moduleSpecifier || exportDecl.isTypeOnly || p.isTypeOnly) return null;
      if ((p.propertyName ?? p.name) !== id) return null;
      return this.checker.getExportSpecifierLocalTargetSymbol(p);
    }
    if (ts.isPropertyAccessExpression(p) && p.name === id) return null;
    if (ts.isQualifiedName(p)) {
      // Only the leftmost name of `import X = a.b.c` reads a runtime value; type names are skipped below.
      if (p.left !== id) return null;
    }
    if (ts.isMetaProperty(p)) return null;
    const named = p as { name?: ts.Node; propertyName?: ts.Node; label?: ts.Node };
    if (named.name === id || named.propertyName === id || named.label === id) return null;
    if (inTypePosition(id)) return null;
    const symbol = this.checker.getSymbolAtLocation(id);
    if (this.isErasedTypeReference(id, symbol)) return null;
    return symbol;
  }

  /**
   * True when `id` names a local type-only declaration in a position that esbuild erases:
   * `export default X` (bare identifier), or the leftmost name of an erased `import A = X.b.c`
   * (see isErasedImportEquals).
   */
  private isErasedTypeReference(id: ts.Identifier, symbol: ts.Symbol | undefined): boolean {
    const p = id.parent;
    if (ts.isExportAssignment(p) && !p.isExportEquals && p.expression === id) return this.isLocalTypeOnly(symbol);
    const decl = importEqualsOf(id);
    return !!decl && this.isLocalTypeOnly(symbol) && this.isErasedImportEquals(decl);
  }

  /**
   * True when the symbol only has type meanings (no value, not an import alias) and every
   * declaration is a non-ambient, erased declaration in this file (interface, type alias,
   * uninstantiated namespace). esbuild only knows declarations of the file it compiles.
   */
  private isLocalTypeOnly(symbol: ts.Symbol | undefined): boolean {
    if (!symbol || symbol.flags & (ts.SymbolFlags.Value | ts.SymbolFlags.Alias)) return false;
    const decls = symbol.declarations ?? [];
    return decls.length > 0 && decls.every(d => d.getSourceFile() === this.sf && !isAmbient(d) && !declaresRuntimeValue(d));
  }

  /**
   * True when esbuild drops `import A = X.b.c`: it is not exported, its target has no value, and
   * `A` is only used in type positions (a value use compiles to `const A = X.b.c`). Any other use
   * of `A` (value, `export { A }`, `export default A`, another `import B = A.x`) keeps it.
   */
  private isErasedImportEquals(decl: ts.ImportEqualsDeclaration): boolean {
    if (ts.getModifiers(decl)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) return false;
    const alias = this.checker.getSymbolAtLocation(decl.name);
    if (!alias || this.checker.getAliasedSymbol(alias).flags & ts.SymbolFlags.Value) return false;
    const name = decl.name.text;
    let erased = true;
    walk(this.sf, node => {
      if (!erased || !ts.isIdentifier(node) || node === decl.name || node.text !== name) return;
      const p = node.parent;
      if ((ts.isPropertyAccessExpression(p) && p.name === node) || (ts.isQualifiedName(p) && p.right === node)) return;
      if (inTypePosition(node) && !importEqualsOf(node)) return;
      let target: ts.Symbol | undefined;
      if (ts.isExportSpecifier(p)) {
        if (p.isTypeOnly || p.parent.parent.isTypeOnly || p.parent.parent.moduleSpecifier) return;
        target = this.checker.getExportSpecifierLocalTargetSymbol(p);
      } else if (ts.isShorthandPropertyAssignment(p) && p.name === node) {
        target = this.checker.getShorthandAssignmentValueSymbol(p);
      } else {
        target = this.checker.getSymbolAtLocation(node);
      }
      if (target === undefined || target === alias) erased = false;
    });
    return erased;
  }

  /** True when the symbol (as resolved by the binder) is a runtime global rather than a local declaration. */
  private isGlobal(symbol: ts.Symbol | undefined): boolean {
    if (!symbol) return true;
    if (!(symbol.flags & (ts.SymbolFlags.Value | ts.SymbolFlags.Alias))) return true;
    // Type-only declarations (interface, type alias, type parameter, uninstantiated namespace,
    // overload signature without a body, type-only import or an import of a type) are erased and
    // never shadow the runtime global, even when they merge with an ambient value declaration of
    // the same name. A local value merged with a type-only import (`import type { location }` +
    // `const location`) is still local. No runtime declaration at all means the global.
    return (symbol.declarations ?? [])
      .filter(d => this.declaresRuntimeBinding(symbol, d))
      .every(d => this.program.isSourceFileDefaultLibrary(d.getSourceFile()) || isAmbient(d));
  }

  /** `declaresRuntimeValue`, plus: an import declaration binds a value only when it is not type-only and its target has one. */
  private declaresRuntimeBinding(symbol: ts.Symbol, decl: ts.Declaration): boolean {
    if (!isImportAliasDeclaration(decl)) return declaresRuntimeValue(decl);
    if (ts.isTypeOnlyImportOrExportDeclaration(decl)) return false;
    const target = this.checker.getAliasedSymbol(symbol);
    return !(target.declarations?.length && !(target.flags & ts.SymbolFlags.Value));
  }

  private identifier(id: ts.Identifier): void {
    const symbol = this.referencedSymbol(id);
    if (symbol === null || !this.isGlobal(symbol)) return;
    const name = id.text;
    if (DOM_AND_TIMER_GLOBALS.has(name)) this.reportApi(id, name, FIX_DOM);
    else if (name === 'require') this.globalRequire(id);
    else if (name === 'Math' || name === 'Date') this.follow(id, [name]);
    else if (GLOBAL_OBJECT_NAMES.has(name)) this.follow(id, []);
  }

  // --- Escape analysis -----------------------------------------------------------------------

  /** Label of a followed global value, for messages. */
  private static label(gpath: GlobalPath): string {
    return gpath.length === 0 ? 'globalThis' : gpath.join('.');
  }

  /**
   * Member `key` of the global value `gpath`. Returns the next path to follow, or undefined when
   * the result is harmless (or already reported).
   */
  private member(node: ts.Node, gpath: GlobalPath, key: string): GlobalPath | undefined {
    if (gpath.length === 0) {
      if (GLOBAL_OBJECT_NAMES.has(key)) return [];
      if (SELF_EXPOSING_MEMBERS.has(key)) this.escape(node, gpath);
      else if (DOM_AND_TIMER_GLOBALS.has(key)) this.reportApi(node, key, FIX_DOM);
      else if (key === 'require') this.reportImport(node, `forbidden indirect "require" — ${FIX_REQUIRE}`);
      else if (key === 'Math' || key === 'Date') return [key];
      return undefined;
    }
    if (gpath[0] === 'Math') {
      if (key === 'random') this.reportApi(node, 'Math.random', FIX_RANDOM);
      else if (SELF_EXPOSING_MEMBERS.has(key)) this.escape(node, gpath);
      return undefined;
    }
    if (gpath.length === 1) {
      // Date: `now` reads the clock, `call/apply/bind` call Date, `constructor` is Function.
      if (key === 'constructor') this.reportApi(node, 'Date.constructor', FIX_DATE_CONSTRUCTOR);
      else if (DATE_FORBIDDEN_MEMBERS.has(key)) this.reportApi(node, `Date.${key}`, FIX_CLOCK);
      else if (SELF_EXPOSING_MEMBERS.has(key)) this.escape(node, gpath);
      else if (key === 'prototype') return DATE_PROTOTYPE;
      return undefined;
    }
    // Date.prototype: only `constructor` (=== Date) is followed; other members are instance methods.
    if (key === 'constructor') this.reportApi(node, 'Date.prototype.constructor', FIX_DATE_CONSTRUCTOR);
    return undefined;
  }

  private escape(node: ts.Node, gpath: GlobalPath): void {
    this.reportApi(node, `escaping ${FileAnalysis.label(gpath)}`, FIX_ESCAPE);
  }

  /** Follows every use of a global Math / Date / global-object value starting at `start`. */
  private follow(start: ts.Expression, gpath: GlobalPath): void {
    const node = outermost(start);
    const p = node.parent;
    const isDate = gpath.length === 1 && gpath[0] === 'Date';

    if (ts.isPropertyAccessExpression(p) && p.expression === node) {
      const next = this.member(p, gpath, p.name.text);
      if (next) this.follow(p, next);
      return;
    }
    if (ts.isElementAccessExpression(p) && p.expression === node) {
      const key = staticString(p.argumentExpression);
      if (key === undefined) return this.escape(p, gpath);
      const next = this.member(p, gpath, key);
      if (next) this.follow(p, next);
      return;
    }
    if (ts.isQualifiedName(p) && p.left === node) {
      // `import M = globalThis.Math` aliases the value: always an escape.
      return this.escape(p, gpath);
    }
    if (isDate && ts.isNewExpression(p) && p.expression === node) return this.reportApi(p, 'new Date', FIX_CLOCK);
    if (isDate && ts.isCallExpression(p) && p.expression === node) return this.reportApi(p, 'Date()', FIX_CLOCK);
    if (isDate && ts.isTaggedTemplateExpression(p) && p.tag === node) return this.reportApi(p, 'Date`...`', FIX_CLOCK);
    if (isDate && ts.isExpressionWithTypeArguments(p)) return this.reportApi(p, 'extends Date', FIX_CLOCK);
    if (isDate && ts.isBinaryExpression(p) && p.right === node && p.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword) return;
    if (ts.isTypeOfExpression(p)) return;
    if (ts.isVariableDeclaration(p) && p.initializer === node && ts.isObjectBindingPattern(p.name)) {
      return this.destructure(p.name, gpath);
    }
    if (isDatePrototype(gpath)) return;
    this.escape(node, gpath);
  }

  /** `const { floor } = Math` is a member read per element; anything else escapes. */
  private destructure(pattern: ts.ObjectBindingPattern, gpath: GlobalPath): void {
    for (const element of pattern.elements) {
      if (element.dotDotDotToken) {
        this.escape(element, gpath);
        continue;
      }
      const keyName = element.propertyName ?? element.name;
      const key = ts.isIdentifier(keyName) ? keyName.text : ts.isObjectBindingPattern(keyName) || ts.isArrayBindingPattern(keyName) ? undefined : propertyKey(keyName);
      if (key === undefined) {
        this.escape(element, gpath);
        continue;
      }
      const next = this.member(element, gpath, key);
      if (!next) continue;
      if (ts.isObjectBindingPattern(element.name)) this.destructure(element.name, next);
      else if (!isDatePrototype(next)) this.escape(element, next);
    }
  }

  // --- Import boundary -----------------------------------------------------------------------

  private checkSpecifier(node: ts.Node | number, spec: string): void {
    const shown = printable(spec);
    if (hasControlInPath(spec)) this.reportImport(node, `forbidden import "${shown}" — ${FIX_CONTROL}`);
    else if (hasPercentInPath(spec)) this.reportImport(node, `forbidden import "${shown}" — ${FIX_PERCENT}`);
    else if (!staysInCore(this.file, spec)) this.reportImport(node, `forbidden import "${shown}" — ${FIX_IMPORT}`);
  }

  private checkArgument(node: ts.Node, arg: ts.Expression | undefined, kind: string): void {
    const spec = staticString(arg);
    if (spec === undefined) {
      this.reportImport(node, `forbidden non-literal ${kind} (cannot be statically analysed) — ${FIX_DYNAMIC}`);
    } else {
      this.checkSpecifier(node, spec);
    }
  }

  private globalRequire(id: ts.Identifier): void {
    const p = id.parent;
    if (ts.isCallExpression(p) && p.expression === id) this.checkArgument(p, p.arguments[0], 'require(...)');
    else this.reportImport(id, `forbidden indirect "require" — ${FIX_REQUIRE}`);
  }

  private moduleReference(node: ts.Node): void {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      this.checkArgument(node, node.moduleSpecifier as ts.Expression, 'module specifier');
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      this.checkArgument(node, node.moduleReference.expression, 'import = require(...)');
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      this.checkArgument(node, node.arguments[0], 'import(...)');
    } else if (ts.isImportTypeNode(node)) {
      const arg = node.argument;
      const literal = ts.isLiteralTypeNode(arg) && ts.isStringLiteral(arg.literal) ? arg.literal : undefined;
      this.checkArgument(node, literal, 'import(...) type');
    } else if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) {
      this.checkSpecifier(node, node.name.text);
    }
  }

  private referenceDirectives(): void {
    for (const ref of this.sf.referencedFiles) {
      // `/// <reference path="x.ts" />` is relative to the file even without a leading `./`
      // (also `.hidden.ts`); only `.` / `..` segments and absolute paths are kept as written.
      const spec = /^(\.{1,2}(\/|$)|[/\\])/.test(ref.fileName) ? ref.fileName : `./${ref.fileName}`;
      this.checkSpecifier(ref.pos, spec);
    }
    for (const ref of this.sf.typeReferenceDirectives) {
      this.reportImport(ref.pos, `forbidden /// <reference types="${ref.fileName}" /> — ${FIX_DIRECTIVE}`);
    }
    for (const ref of this.sf.libReferenceDirectives) {
      if (ES_LIB_REFERENCE.test(ref.fileName)) continue;
      this.reportImport(ref.pos, `forbidden /// <reference lib="${ref.fileName}" /> — ${FIX_DIRECTIVE}`);
    }
  }

  /** `import.meta` may be read, but not `import.meta.glob/globEager/resolve` or a dynamic member. */
  private importMeta(meta: ts.MetaProperty): void {
    const node = outermost(meta);
    const p = node.parent;
    let key: string | undefined;
    if (ts.isPropertyAccessExpression(p) && p.expression === node) key = p.name.text;
    else if (ts.isElementAccessExpression(p) && p.expression === node) key = staticString(p.argumentExpression) ?? '[dynamic]';
    if (key !== undefined && (key === '[dynamic]' || IMPORT_META_FORBIDDEN.has(key))) {
      this.reportImport(p, `forbidden "import.meta.${key}" — ${FIX_META}`);
    }
  }
}

/**
 * True when a relative specifier from `file` resolves inside src/core/. Both the raw specifier
 * (bundler / tsc view, which folds `?` and `#` into path segments) and the specifier cut at the
 * first `?` / `#` (standard ESM view, `../ui/x.ts?/../../core/rng` loads `../ui/x.ts`) must stay
 * inside src/core/, and so must the WHATWG URL resolution used by native ESM.
 */
function staysInCore(file: string, spec: string): boolean {
  if (hasControlInPath(spec) || hasPercentInPath(spec)) return false;
  return pathStaysInCore(file, spec) && pathStaysInCore(file, spec.split(/[?#]/, 1)[0]!) && urlStaysInCore(file, spec);
}

/** The path part of a specifier: everything before the first `?` / `#`. */
function pathPart(spec: string): string {
  return spec.split(/[?#]/, 1)[0]!;
}

/**
 * True when the path part contains an ASCII control character. The WHATWG URL parser (native
 * ESM) removes tab / LF / CR before resolving (`./.\t./ui/x.ts` loads `../ui/x.ts`), while posix
 * joining (and tsc) keep them in the segment name; no control character is accepted.
 */
function hasControlInPath(spec: string): boolean {
  return /[\x00-\x1f\x7f]/.test(pathPart(spec));
}

/**
 * True when the path part of a specifier (before the first `?` / `#`) contains `%`. Native ESM
 * resolves specifiers as URLs and decodes `%2e` to `.` (`./%2e%2e/ui/x.ts` loads `../ui/x.ts`),
 * while posix joining (and tsc) keep it as a plain name, so percent-encoded paths are rejected.
 */
function hasPercentInPath(spec: string): boolean {
  return pathPart(spec).includes('%');
}

/** True when the WHATWG URL resolution of `spec` against `file` (native ESM view) is inside src/core/. */
function urlStaysInCore(file: string, spec: string): boolean {
  let resolved: URL;
  try {
    resolved = new URL(spec, `file://${VIRTUAL_ROOT}${file}`);
  } catch {
    return false;
  }
  return resolved.protocol === 'file:' && (resolved.pathname === `${VIRTUAL_ROOT}${CORE_DIR}` || resolved.pathname.startsWith(`${VIRTUAL_ROOT}${CORE_PREFIX}`));
}

/** The specifier with control characters escaped, so violation messages stay on one line. */
function printable(spec: string): string {
  const named: Record<string, string> = { '\t': '\\t', '\n': '\\n', '\r': '\\r' };
  return spec.replace(/[\x00-\x1f\x7f]/g, c => named[c] ?? `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
}

/** True when a relative path from `file` resolves inside src/core/ (no clamping at the repo root). */
function pathStaysInCore(file: string, spec: string): boolean {
  if (spec.includes('\\')) return false;
  if (!/^\.{1,2}(\/|$)/.test(spec)) return false; // packages, `@/` aliases, absolute paths, `.hidden`
  // Joining relative paths keeps leading `..` segments, so escaping the repo root never looks legal.
  const resolved = path.posix.join(path.posix.dirname(file), spec);
  return resolved === CORE_DIR || resolved.startsWith(CORE_PREFIX);
}

// ---------------------------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------------------------

interface Report {
  readonly api: string[];
  readonly imports: string[];
}

function analyze(files: SourceFiles): Report {
  const report: Report = { api: [], imports: [] };
  const checkable: Record<string, string> = {};
  for (const [file, code] of Object.entries(files)) {
    if (file.startsWith(CORE_PREFIX) && !CORE_SOURCE_EXTENSION.test(file)) {
      report.imports.push(`${file}: forbidden file type — ${FIX_EXTENSION}`);
    } else {
      checkable[file] = code;
    }
  }
  const core = Object.keys(checkable).filter(file => file.startsWith(CORE_PREFIX));
  if (core.length === 0) return report;
  const program = createProgram(checkable);
  const checker = program.getTypeChecker();
  for (const file of core) {
    const sf = program.getSourceFile(VIRTUAL_ROOT + file);
    if (!sf) throw new Error(`core-guard: ${file} was not loaded into the program`);
    const result = new FileAnalysis(file, sf, program, checker).run();
    report.api.push(...result.api);
    report.imports.push(...result.imports);
  }
  return report;
}

/** Forbidden DOM / timer / wall-clock / Math.random usage (and escaping Math/Date/globalThis) inside src/core/. */
export function findForbiddenApiViolations(files: SourceFiles): string[] {
  return analyze(files).api;
}

/** Module references from src/core/ that leave src/core/ or cannot be statically analysed. */
export function findImportBoundaryViolations(files: SourceFiles): string[] {
  return analyze(files).imports;
}

/** All src/core/ purity violations (forbidden APIs + import boundary). Empty array means clean. */
export function findCoreViolations(files: SourceFiles): string[] {
  const { api, imports } = analyze(files);
  return [...api, ...imports];
}
