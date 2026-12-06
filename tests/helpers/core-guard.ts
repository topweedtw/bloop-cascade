/**
 * Static purity guard for src/core/, built on the TypeScript compiler API (syntax only).
 *
 * Pure functions only (no fs / import.meta.glob) so the guard can be exercised with
 * in-memory fixtures. Keys are repo-relative posix paths such as `src/core/engine.ts`;
 * only files under `src/core/` are checked, other entries are treated as context.
 *
 * Each file is parsed with `ts.createSourceFile`, so comments and string/template literals
 * are never mistaken for code. Global references are resolved with a small lexical scope walk
 * plus same-file alias tracking (`const M = Math`, `const { random } = Math`,
 * `const g = globalThis`); no Program / TypeChecker is created.
 */

import ts from 'typescript';

export type SourceFiles = Readonly<Record<string, string>>;

const CORE_PREFIX = 'src/core/';
const CORE_DIR = '/src/core';

const FIX_RANDOM = 'Use SeededRng from src/core/rng.ts instead of Math.random() so src/core stays deterministic.';
const FIX_CLOCK = 'Do not read wall-clock time in src/core/; pass elapsed time or ticks from src/ui/ instead.';
const FIX_DOM =
  'src/core/ must stay pure and DOM/timer-free (also enforced by tsconfig.core.json); move browser/timer code to src/ui/.';
const FIX_IMPORT = 'src/core/ must only import relative modules that stay inside src/core/.';
const FIX_DYNAMIC = 'use a string literal specifier that stays inside src/core/.';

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

/** Global identifiers that evaluate to the global object itself (`globalThis.Math` === `Math`). */
const GLOBAL_OBJECT_NAMES: ReadonlySet<string> = new Set(['globalThis', 'self', 'global']);

/** A global access path, e.g. `['Math', 'random']`; `[]` is the global object. */
type GlobalPath = readonly string[];

function coreEntries(files: SourceFiles): [string, string][] {
  return Object.entries(files).filter(([file]) => file.startsWith(CORE_PREFIX));
}

function parse(file: string, code: string): ts.SourceFile {
  return ts.createSourceFile(file, code, ts.ScriptTarget.Latest, /* setParentNodes */ true, ts.ScriptKind.TS);
}

function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function walk(node: ts.Node, visit: (n: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, child => walk(child, visit));
}

function staticString(node: ts.Node | undefined): string | undefined {
  if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) return node.text;
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Lexical scope resolution
// ---------------------------------------------------------------------------------------------

/** Finds `name` among the identifiers bound by a binding name (identifier or destructuring pattern). */
function findInBindingName(name: ts.BindingName, target: string): ts.Node | undefined {
  if (ts.isIdentifier(name)) return name.text === target ? name.parent : undefined;
  for (const element of name.elements) {
    if (ts.isOmittedExpression(element)) continue;
    const found = findInBindingName(element.name, target);
    if (found) return found;
  }
  return undefined;
}

function findInVariableList(list: ts.VariableDeclarationList, target: string): ts.Node | undefined {
  for (const decl of list.declarations) {
    const found = findInBindingName(decl.name, target);
    if (found) return found;
  }
  return undefined;
}

function findInStatements(statements: readonly ts.Statement[], target: string): ts.Node | undefined {
  for (const st of statements) {
    if (ts.isVariableStatement(st)) {
      const found = findInVariableList(st.declarationList, target);
      if (found) return found;
    } else if (
      (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st)) &&
      st.name?.text === target
    ) {
      return st;
    } else if (ts.isModuleDeclaration(st) && ts.isIdentifier(st.name) && st.name.text === target) {
      return st;
    } else if (ts.isImportEqualsDeclaration(st) && st.name.text === target) {
      return st;
    } else if (ts.isImportDeclaration(st) && st.importClause) {
      const clause = st.importClause;
      if (clause.name?.text === target) return clause;
      const bindings = clause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings) && bindings.name.text === target) return bindings;
      if (bindings && ts.isNamedImports(bindings)) {
        const spec = bindings.elements.find(e => e.name.text === target);
        if (spec) return spec;
      }
    }
  }
  return undefined;
}

/** Declaration of `target` introduced directly by `scope`, if `scope` is a scope node. */
function declaredIn(scope: ts.Node, target: string): ts.Node | undefined {
  if (ts.isSourceFile(scope) || ts.isBlock(scope) || ts.isModuleBlock(scope)) {
    return findInStatements(scope.statements, target);
  }
  if (ts.isCaseBlock(scope)) {
    for (const clause of scope.clauses) {
      const found = findInStatements(clause.statements, target);
      if (found) return found;
    }
    return undefined;
  }
  if (ts.isFunctionLike(scope)) {
    for (const param of scope.parameters) {
      const found = findInBindingName(param.name, target);
      if (found) return found;
    }
    if ((ts.isFunctionExpression(scope) || ts.isFunctionDeclaration(scope)) && scope.name?.text === target) return scope;
    return undefined;
  }
  if (ts.isClassLike(scope)) return scope.name?.text === target ? scope : undefined;
  if (ts.isForStatement(scope) || ts.isForInStatement(scope) || ts.isForOfStatement(scope)) {
    const init = scope.initializer;
    return init && ts.isVariableDeclarationList(init) ? findInVariableList(init, target) : undefined;
  }
  if (ts.isCatchClause(scope) && scope.variableDeclaration) {
    return findInBindingName(scope.variableDeclaration.name, target);
  }
  return undefined;
}

/** Nearest local declaration of the identifier, or undefined when it refers to a global. */
function findDeclaration(id: ts.Identifier): ts.Node | undefined {
  for (let scope: ts.Node | undefined = id.parent; scope; scope = scope.parent) {
    const found = declaredIn(scope, id.text);
    if (found) return found;
  }
  return undefined;
}

/** True when the node sits in a type-only position (no runtime value is read). */
function inTypePosition(node: ts.Node): boolean {
  for (let n: ts.Node = node; n.parent; n = n.parent) {
    const p = n.parent;
    if (ts.isExpressionWithTypeArguments(p)) {
      // `class A extends B` evaluates B at runtime; `implements` / interface `extends` do not.
      const clause = p.parent;
      if (ts.isHeritageClause(clause) && clause.token === ts.SyntaxKind.ExtendsKeyword && ts.isClassLike(clause.parent)) {
        return false;
      }
      return true;
    }
    if (ts.isTypeNode(p) || ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p)) return true;
  }
  return false;
}

/** True when the identifier reads a binding (as opposed to naming a declaration, property or label). */
function isValueReference(id: ts.Identifier): boolean {
  const p = id.parent;
  if (ts.isShorthandPropertyAssignment(p) && p.name === id) return true;
  if (ts.isPropertyAccessExpression(p) && p.name === id) return false;
  if (ts.isQualifiedName(p) || ts.isMetaProperty(p)) return false;
  const named = p as { name?: ts.Node; propertyName?: ts.Node; label?: ts.Node };
  if (named.name === id || named.propertyName === id || named.label === id) return false;
  if (ts.isImportEqualsDeclaration(p)) return false;
  return !inTypePosition(id);
}

// ---------------------------------------------------------------------------------------------
// Global path resolution with same-file alias tracking
// ---------------------------------------------------------------------------------------------

function bindingKey(element: ts.BindingElement): string | undefined {
  const key = element.propertyName ?? element.name;
  if (ts.isIdentifier(key)) return key.text;
  if (ts.isStringLiteral(key) || ts.isNoSubstitutionTemplateLiteral(key)) return key.text;
  if (ts.isComputedPropertyName(key)) return staticString(key.expression);
  return undefined;
}

/** Global path held by a local declaration (`const M = Math` → `['Math']`), if any. */
function declarationPath(decl: ts.Node, seen: Set<ts.Node>): GlobalPath | undefined {
  if (seen.has(decl)) return undefined;
  seen.add(decl);
  if (ts.isVariableDeclaration(decl)) {
    return decl.initializer ? globalPath(decl.initializer, seen) : undefined;
  }
  if (ts.isBindingElement(decl) && ts.isObjectBindingPattern(decl.parent)) {
    const key = bindingKey(decl);
    const source = decl.parent.parent;
    if (key === undefined) return undefined;
    const base = ts.isVariableDeclaration(source) || ts.isBindingElement(source) ? declarationPath(source, seen) : undefined;
    return base ? [...base, key] : undefined;
  }
  return undefined;
}

/** Global path an expression evaluates to (`globalThis['Math'].random` → `['Math', 'random']`), if any. */
function globalPath(expr: ts.Expression, seen: Set<ts.Node> = new Set()): GlobalPath | undefined {
  if (
    ts.isParenthesizedExpression(expr) ||
    ts.isAsExpression(expr) ||
    ts.isNonNullExpression(expr) ||
    ts.isTypeAssertionExpression(expr) ||
    ts.isSatisfiesExpression(expr)
  ) {
    return globalPath(expr.expression, seen);
  }
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.CommaToken) {
    return globalPath(expr.right, seen);
  }
  if (ts.isIdentifier(expr)) {
    const decl = findDeclaration(expr);
    if (decl) return declarationPath(decl, seen);
    return GLOBAL_OBJECT_NAMES.has(expr.text) ? [] : [expr.text];
  }
  if (ts.isPropertyAccessExpression(expr)) {
    const base = globalPath(expr.expression, seen);
    return base ? [...base, expr.name.text] : undefined;
  }
  if (ts.isElementAccessExpression(expr)) {
    const key = staticString(expr.argumentExpression);
    const base = key === undefined ? undefined : globalPath(expr.expression, seen);
    return base && key !== undefined ? [...base, key] : undefined;
  }
  return undefined;
}

/** Forbidden API read by an exact global path, as `[label, fix]`. */
function forbiddenAccess(path: GlobalPath): [string, string] | undefined {
  if (path.length === 1 && DOM_AND_TIMER_GLOBALS.has(path[0]!)) return [path[0]!, FIX_DOM];
  if (path.length === 2 && path[0] === 'Math' && path[1] === 'random') return ['Math.random', FIX_RANDOM];
  if (path.length === 2 && path[0] === 'Date' && path[1] === 'now') return ['Date.now', FIX_CLOCK];
  return undefined;
}

function isDatePath(path: GlobalPath | undefined): boolean {
  return path !== undefined && path.length === 1 && path[0] === 'Date';
}

function forbiddenApisInFile(file: string, sf: ts.SourceFile): string[] {
  const violations: string[] = [];
  const report = (node: ts.Node, label: string, fix: string) => {
    const message = `${file}:${lineOf(sf, node)}: forbidden "${label}" — ${fix}`;
    if (!violations.includes(message)) violations.push(message);
  };

  walk(sf, node => {
    if (ts.isIdentifier(node) && isValueReference(node)) {
      const path = globalPath(node);
      const hit = path && forbiddenAccess(path);
      if (hit) report(node, hit[0], hit[1]);
    } else if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && !inTypePosition(node)) {
      const path = globalPath(node);
      const hit = path && forbiddenAccess(path);
      if (hit) report(node, hit[0], hit[1]);
    } else if (ts.isBindingElement(node)) {
      // `const { random } = Math` reads Math.random at the binding site.
      const path = declarationPath(node, new Set());
      const hit = path && forbiddenAccess(path);
      if (hit) report(node, hit[0], hit[1]);
    }

    if (ts.isNewExpression(node) && isDatePath(globalPath(node.expression))) report(node, 'new Date', FIX_CLOCK);
    if (ts.isCallExpression(node) && isDatePath(globalPath(node.expression))) report(node, 'Date()', FIX_CLOCK);
    // `class C extends Date {}` lets `new C()` read the clock without naming Date at the call site.
    if (ts.isExpressionWithTypeArguments(node) && !inTypePosition(node.expression) && isDatePath(globalPath(node.expression))) {
      report(node, 'extends Date', FIX_CLOCK);
    }
  });
  return violations;
}

// ---------------------------------------------------------------------------------------------
// Import boundary
// ---------------------------------------------------------------------------------------------

/** Posix-style `resolve('/', dir, spec)` without depending on node:path. */
function resolvePosix(dir: string, spec: string): string {
  const parts: string[] = [];
  for (const segment of `${dir}/${spec}`.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return `/${parts.join('/')}`;
}

function dirnamePosix(file: string): string {
  const i = file.lastIndexOf('/');
  return i < 0 ? '' : file.slice(0, i);
}

function staysInCore(file: string, spec: string): boolean {
  if (!spec.startsWith('.')) return false; // packages, `@/` aliases, absolute paths
  const resolved = resolvePosix(dirnamePosix(file), spec);
  return resolved === CORE_DIR || resolved.startsWith(`${CORE_DIR}/`);
}

type ModuleReference = { node: ts.Node; spec: string } | { node: ts.Node; spec: undefined; kind: string };

function moduleReferences(sf: ts.SourceFile): ModuleReference[] {
  const refs: ModuleReference[] = [];
  walk(sf, node => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      refs.push({ node, spec: staticString(node.moduleSpecifier) ?? node.moduleSpecifier.getText(sf) });
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const arg = node.moduleReference.expression;
      const spec = staticString(arg);
      refs.push(spec === undefined ? { node, spec, kind: 'import = require(...)' } : { node, spec });
    } else if (ts.isCallExpression(node)) {
      const isImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === 'require';
      if (isImport || isRequire) {
        const spec = staticString(node.arguments[0]);
        refs.push(spec === undefined ? { node, spec, kind: isImport ? 'import(...)' : 'require(...)' } : { node, spec });
      }
    } else if (ts.isImportTypeNode(node)) {
      const arg = node.argument;
      const spec = ts.isLiteralTypeNode(arg) ? staticString(arg.literal) : undefined;
      refs.push(spec === undefined ? { node, spec, kind: 'import(...) type' } : { node, spec });
    }
  });
  return refs;
}

function importViolationsInFile(file: string, sf: ts.SourceFile): string[] {
  const violations: string[] = [];
  for (const ref of moduleReferences(sf)) {
    const where = `${file}:${lineOf(sf, ref.node)}`;
    if (ref.spec === undefined) {
      violations.push(`${where}: forbidden non-literal ${ref.kind} (cannot be statically analysed) — ${FIX_DYNAMIC}`);
    } else if (!staysInCore(file, ref.spec)) {
      violations.push(`${where}: forbidden import "${ref.spec}" — ${FIX_IMPORT}`);
    }
  }
  return violations;
}

// ---------------------------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------------------------

/** Forbidden DOM / timer / wall-clock / Math.random usage inside src/core/. */
export function findForbiddenApiViolations(files: SourceFiles): string[] {
  return coreEntries(files).flatMap(([file, code]) => forbiddenApisInFile(file, parse(file, code)));
}

/** Module references from src/core/ that leave src/core/ or cannot be statically analysed. */
export function findImportBoundaryViolations(files: SourceFiles): string[] {
  return coreEntries(files).flatMap(([file, code]) => importViolationsInFile(file, parse(file, code)));
}

/** All src/core/ purity violations (forbidden APIs + import boundary). Empty array means clean. */
export function findCoreViolations(files: SourceFiles): string[] {
  return [...findForbiddenApiViolations(files), ...findImportBoundaryViolations(files)];
}
