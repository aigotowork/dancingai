import { parse } from "@babel/parser";
import traverseModule, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import type {
  HookComponentRegistration,
  HookSourceEntry,
  HookSourceKind,
  HookSourceMapDiagnostic,
  HookSourceMapDiagnosticCode,
} from "./contracts.js";

const traverse = ((traverseModule as unknown as { default?: typeof traverseModule }).default ??
  traverseModule) as typeof traverseModule;

const MAX_HOOKS = 100;
const MAX_DIAGNOSTICS = 100;
const MAX_MODULES = 32;
const MAX_EXPANSION_DEPTH = 16;
const MAX_EXPANSIONS = 100;
const KNOWN_HOOK_KINDS = new Map<string, HookSourceKind>([
  ["useState", "useState"],
  ["useReducer", "useReducer"],
  ["useMemo", "useMemo"],
  ["useRef", "useRef"],
]);

export interface HookModuleSource {
  readonly file: string;
  readonly source: string;
}

export interface AnalyzeHooksOptions extends HookModuleSource {
  readonly loadImport?: (
    specifier: string,
    importer: string,
  ) => Promise<HookModuleSource | undefined>;
}

export interface AnalyzeHooksResult {
  readonly registrations: readonly HookComponentRegistration[];
}

interface HookCallCandidate {
  readonly path: NodePath<t.CallExpression>;
  readonly reference: Exclude<HookReference, undefined | { readonly status: "dynamic" }>;
}

interface HookModule extends HookModuleSource {
  readonly program: NodePath<t.Program>;
}

type HookReference =
  | { readonly status: "static"; readonly hookName: string }
  | { readonly status: "dynamic" }
  | {
      readonly status: "custom";
      readonly hookName: string;
      readonly target?: NodePath<t.Function>;
      readonly imported?: { readonly specifier: string; readonly name: string };
    }
  | undefined;

function parseModule(source: HookModuleSource): HookModule {
  const ast = parse(source.source, {
    sourceType: "module",
    plugins: ["jsx", "typescript"],
    errorRecovery: false,
  });
  let program!: NodePath<t.Program>;
  traverse(ast, {
    Program(path) {
      program = path;
      path.stop();
    },
  });
  return { ...source, program };
}

/** Expands only stable function bindings; imported source is supplied by the host resolver. */
export async function analyzeHooks(options: AnalyzeHooksOptions): Promise<AnalyzeHooksResult> {
  const root = parseModule(options);
  const modules = new Map<string, HookModule>([[root.file, root]]);
  const imports = new Map<string, Promise<HookModule | undefined>>();
  const loadImport = (specifier: string, importer: string): Promise<HookModule | undefined> => {
    const key = JSON.stringify([importer, specifier]);
    let pending = imports.get(key);
    if (!pending) {
      pending = (async () => {
        if (!options.loadImport || modules.size >= MAX_MODULES) return undefined;
        try {
          const source = await options.loadImport(specifier, importer);
          if (!source) return undefined;
          const cached = modules.get(source.file);
          if (cached) return cached;
          const module = parseModule(source);
          modules.set(source.file, module);
          return module;
        } catch {
          // Unsupported imported syntax/resolution cannot make a map complete.
          return undefined;
        }
      })();
      imports.set(key, pending);
    }
    return pending;
  };
  const components: Array<{
    path: NodePath<t.Function>;
    name: string;
    insertAt: number;
  }> = [];

  root.program.traverse({
    FunctionDeclaration(path) {
      const name = path.node.id?.name;
      const statement = moduleStatement(path);
      if (!name || !isComponentName(name) || !statement) return;
      components.push({ path, name, insertAt: statement.node.end ?? path.node.end ?? 0 });
    },
    VariableDeclarator(path) {
      if (!t.isIdentifier(path.node.id) || !isComponentName(path.node.id.name)) return;
      const declaration = path.parentPath;
      if (!declaration.isVariableDeclaration()) return;
      const statement = moduleStatement(declaration);
      if (!statement) return;
      const init = path.get("init");
      if (!init.node) return;
      const componentFunction = unwrapComponentFunction(init as NodePath<t.Node>);
      if (!componentFunction) return;
      components.push({
        path: componentFunction,
        name: path.node.id.name,
        insertAt: statement.node.end ?? declaration.node.end ?? 0,
      });
    },
  });

  const registrations: HookComponentRegistration[] = [];
  for (const component of components) {
    const hooks: HookSourceEntry[] = [];
    const diagnostics: HookSourceMapDiagnostic[] = [];
    let expansions = 0;
    const expand = async (
      module: HookModule,
      functionPath: NodePath<t.Function>,
      stack: readonly t.Node[],
    ): Promise<void> => {
      const candidates = collectHookCalls(module, functionPath, diagnostics);
      for (const candidate of candidates) {
        if (hooks.length >= MAX_HOOKS) {
          pushDiagnostic(diagnostics, module, candidate.path.node, "hook-limit-exceeded");
          break;
        }
        const reference = candidate.reference;
        if (reference.status === "static") {
          hooks.push(hookEntry(module, candidate, hooks.length, diagnostics));
          continue;
        }
        if (++expansions > MAX_EXPANSIONS || stack.length >= MAX_EXPANSION_DEPTH) {
          pushDiagnostic(
            diagnostics,
            module,
            candidate.path.node,
            "hook-limit-exceeded",
            reference.hookName,
          );
          break;
        }
        let target = reference.target;
        let targetModule = module;
        if (reference.imported) {
          const imported = await loadImport(reference.imported.specifier, module.file);
          if (imported) {
            targetModule = imported;
            target = exportedHookFunction(imported, reference.imported.name);
          }
        }
        if (!target || target.node.async || target.node.generator || stack.includes(target.node)) {
          pushDiagnostic(
            diagnostics,
            module,
            candidate.path.node,
            "custom-hook-call",
            reference.hookName,
          );
          continue;
        }
        await expand(targetModule, target, [...stack, target.node]);
      }
    };
    await expand(root, component.path, [component.path.node]);
    if (diagnostics.length > MAX_DIAGNOSTICS) {
      diagnostics.length = MAX_DIAGNOSTICS - 1;
      pushDiagnostic(diagnostics, root, component.path.node, "diagnostic-limit-exceeded");
    }
    registrations.push({
      bindingName: component.name,
      insertAt: component.insertAt,
      sourceMap: {
        displayName: component.name,
        source: location(root.file, component.path.node),
        hooks,
        diagnostics,
        complete: diagnostics.length === 0,
      },
    });
  }
  return { registrations };
}

function collectHookCalls(
  options: HookModuleSource,
  componentPath: NodePath<t.Function>,
  diagnostics: HookSourceMapDiagnostic[],
): HookCallCandidate[] {
  const candidates: HookCallCandidate[] = [];
  const earlyReturns: number[] = [];

  componentPath.traverse({
    ReturnStatement(path) {
      if (path.getFunctionParent() === componentPath && path.node.start !== null) {
        earlyReturns.push(path.node.end ?? 0);
      }
    },
    ThrowStatement(path) {
      if (path.getFunctionParent() === componentPath) earlyReturns.push(path.node.end ?? 0);
    },
    CallExpression(path) {
      const reference = resolveHookReference(path.get("callee") as NodePath<t.Node>, new Set());
      if (!reference) return;
      if (reference.status === "dynamic") {
        pushDiagnostic(diagnostics, options, path.node, "dynamic-hook-reference");
        return;
      }
      const controlFlow = hookControlFlow(path, componentPath, earlyReturns);
      if (controlFlow) {
        pushDiagnostic(diagnostics, options, path.node, controlFlow, reference.hookName);
        return;
      }
      candidates.push({ path, reference });
    },
    OptionalCallExpression(path) {
      const reference = resolveHookReference(path.get("callee") as NodePath<t.Node>, new Set());
      if (reference) {
        pushDiagnostic(diagnostics, options, path.node, "dynamic-hook-reference");
      }
    },
  });

  // Arguments execute before their containing call, including nested custom Hooks.
  return candidates.sort((left, right) => (left.path.node.end ?? 0) - (right.path.node.end ?? 0));
}

function hookEntry(
  options: HookModuleSource,
  candidate: HookCallCandidate,
  index: number,
  diagnostics: HookSourceMapDiagnostic[],
): HookSourceEntry {
  const hookName = candidate.reference.hookName;
  const kind = KNOWN_HOOK_KINDS.get(hookName) ?? "unknown";
  const binding = readHookBinding(candidate.path, hookName);
  if (binding.unsupported) {
    pushDiagnostic(diagnostics, options, candidate.path.node, "unsupported-hook-binding", hookName);
  }
  return {
    index,
    kind,
    source: location(options.file, candidate.path.node),
    ...(binding.name === undefined ? {} : { name: binding.name }),
    ...(binding.setterName === undefined ? {} : { setterName: binding.setterName }),
  };
}

function readHookBinding(
  path: NodePath<t.CallExpression>,
  hookName: string,
): { readonly name?: string; readonly setterName?: string; readonly unsupported: boolean } {
  let current: NodePath<t.Node> = path as NodePath<t.Node>;
  while (current.parentPath && isTransparentExpression(current.parentPath.node)) {
    current = current.parentPath as NodePath<t.Node>;
  }
  const declarator = current.parentPath;
  if (!declarator?.isVariableDeclarator() || declarator.node.init !== current.node) {
    return { unsupported: hookName === "useState" || hookName === "useReducer" };
  }
  const binding = declarator.node.id;
  if (hookName === "useState" || hookName === "useReducer") {
    if (!t.isArrayPattern(binding)) return { unsupported: true };
    const name = binding.elements[0];
    const setter = binding.elements[1];
    const unsupported =
      (name !== null && name !== undefined && !t.isIdentifier(name)) ||
      (setter !== null && setter !== undefined && !t.isIdentifier(setter)) ||
      binding.elements.slice(2).some((element) => element !== null);
    return {
      unsupported,
      ...(t.isIdentifier(name) ? { name: name.name } : {}),
      ...(t.isIdentifier(setter) ? { setterName: setter.name } : {}),
    };
  }
  if (t.isIdentifier(binding)) return { name: binding.name, unsupported: false };
  return { unsupported: false };
}

function resolveHookReference(path: NodePath<t.Node>, seen: Set<t.Node>): HookReference {
  const current = unwrapPath(path);
  if (seen.has(current.node)) return undefined;
  seen.add(current.node);

  if (current.isIdentifier()) {
    const binding = current.scope.getBinding(current.node.name);
    if (binding && !binding.constant) {
      return isHookName(current.node.name) || containsHookReference(binding.path, seen)
        ? { status: "dynamic" }
        : undefined;
    }
    if (binding?.path.isImportSpecifier()) {
      const declaration = binding.path.parentPath;
      if (
        declaration?.isImportDeclaration() &&
        declaration.node.importKind !== "type" &&
        binding.path.node.importKind !== "type"
      ) {
        const imported = binding.path.node.imported;
        const importedName = t.isIdentifier(imported) ? imported.name : imported.value;
        if (isHookName(importedName) || isHookName(current.node.name)) {
          if (declaration.node.source.value === "react" && isHookName(importedName)) {
            return { status: "static", hookName: importedName };
          }
          return {
            status: "custom",
            hookName: current.node.name,
            imported: { specifier: declaration.node.source.value, name: importedName },
          };
        }
      }
    }
    if (binding?.path.isImportDefaultSpecifier() && isHookName(current.node.name)) {
      const declaration = binding.path.parentPath;
      if (declaration?.isImportDeclaration() && declaration.node.importKind !== "type") {
        return {
          status: "custom",
          hookName: current.node.name,
          imported: { specifier: declaration.node.source.value, name: "default" },
        };
      }
    }
    const target = isHookName(current.node.name) ? stableHookFunction(current) : undefined;
    if (target) return { status: "custom", hookName: current.node.name, target };
    const declarator = binding?.path.isVariableDeclarator()
      ? binding.path
      : binding?.path.parentPath?.isVariableDeclarator()
        ? binding.path.parentPath
        : undefined;
    if (
      binding?.constant &&
      declarator?.isVariableDeclarator() &&
      t.isIdentifier(declarator.node.id, { name: current.node.name })
    ) {
      const init = declarator.get("init");
      if (init.node) {
        if (isStaticReactHookInvocation(init as NodePath<t.Node>, seen)) return undefined;
        const resolved = resolveHookReference(init as NodePath<t.Node>, seen);
        if (resolved?.status === "static" || resolved?.status === "custom") return resolved;
        if (resolved) return { status: "dynamic" };
      }
    }
    return isHookName(current.node.name)
      ? { status: "custom", hookName: current.node.name }
      : undefined;
  }

  if (current.isMemberExpression() || current.isOptionalMemberExpression()) {
    if (current.node.computed) {
      const property = current.get("property") as NodePath<t.Node>;
      const propertyName = property.isStringLiteral()
        ? property.node.value
        : property.isIdentifier()
          ? property.node.name
          : undefined;
      if (propertyName && isHookName(propertyName)) {
        return { status: "dynamic" };
      }
      return containsHookReference(current, seen) ? { status: "dynamic" } : undefined;
    }
    const property = current.get("property") as NodePath<t.Node>;
    const hookName = property.isIdentifier() ? property.node.name : undefined;
    if (!hookName || !isHookName(hookName)) return undefined;
    const object = current.get("object") as NodePath<t.Node>;
    if (object.isIdentifier() && isReactNamespaceBinding(object)) {
      return { status: "static", hookName };
    }
    if (object.isIdentifier()) {
      const binding = object.scope.getBinding(object.node.name);
      const declaration = binding?.path.parentPath;
      if (
        binding?.constant &&
        binding.path.isImportNamespaceSpecifier() &&
        declaration?.isImportDeclaration() &&
        declaration.node.importKind !== "type"
      ) {
        return {
          status: "custom",
          hookName,
          imported: { specifier: declaration.node.source.value, name: hookName },
        };
      }
    }
    return { status: "custom", hookName };
  }

  return containsHookReference(current, seen) ? { status: "dynamic" } : undefined;
}

function stableHookFunction(path: NodePath<t.Node>): NodePath<t.Function> | undefined {
  if (!path.isIdentifier()) return undefined;
  const binding = path.scope.getBinding(path.node.name);
  if (!binding?.constant) return undefined;
  if (binding.path.isFunctionDeclaration() && moduleStatement(binding.path)) return binding.path;
  if (!binding.path.isVariableDeclarator() || !moduleStatement(binding.path.parentPath))
    return undefined;
  const init = binding.path.get("init");
  if (!init.node) return undefined;
  const target = unwrapPath(init as NodePath<t.Node>);
  return target.isFunctionExpression() || target.isArrowFunctionExpression() ? target : undefined;
}

function exportedHookFunction(module: HookModule, name: string): NodePath<t.Function> | undefined {
  for (const statement of module.program.get("body")) {
    if (statement.isExportDefaultDeclaration() && name === "default") {
      const declaration = statement.get("declaration") as NodePath<t.Node>;
      if (declaration.isFunctionDeclaration()) {
        const name = declaration.node.id?.name;
        return !name || module.program.scope.getBinding(name)?.constant ? declaration : undefined;
      }
      if (declaration.isFunctionExpression() || declaration.isArrowFunctionExpression())
        return declaration;
      return stableHookFunction(declaration);
    }
    if (
      !statement.isExportNamedDeclaration() ||
      statement.node.source ||
      statement.node.exportKind === "type"
    )
      continue;
    const declaration = statement.get("declaration");
    if (declaration.isFunctionDeclaration() && declaration.node.id?.name === name) {
      const binding = module.program.scope.getBinding(name);
      return binding?.constant ? declaration : undefined;
    }
    if (declaration.isVariableDeclaration()) {
      for (const variable of declaration.get("declarations")) {
        const id = variable.get("id");
        if (id.isIdentifier({ name })) return stableHookFunction(id);
      }
    }
    for (const specifier of statement.get("specifiers")) {
      if (!specifier.isExportSpecifier() || specifier.node.exportKind === "type") continue;
      const exported = specifier.node.exported;
      if ((t.isIdentifier(exported) ? exported.name : exported.value) === name) {
        return stableHookFunction(specifier.get("local") as NodePath<t.Node>);
      }
    }
  }
  return undefined;
}

function isStaticReactHookInvocation(path: NodePath<t.Node>, seen: Set<t.Node>): boolean {
  const current = unwrapPath(path);
  if (!current.isCallExpression()) return false;
  return (
    resolveHookReference(current.get("callee") as NodePath<t.Node>, new Set(seen))?.status ===
    "static"
  );
}

function containsHookReference(path: NodePath<t.Node>, seen: Set<t.Node>): boolean {
  let found = false;
  path.traverse({
    Identifier(identifierPath) {
      if (found) return;
      const resolved = resolveHookReference(identifierPath as NodePath<t.Node>, new Set(seen));
      if (resolved) found = true;
    },
    MemberExpression(memberPath) {
      if (found) return;
      const resolved = resolveHookReference(memberPath as NodePath<t.Node>, new Set(seen));
      if (resolved) found = true;
    },
  });
  return found;
}

function hookControlFlow(
  path: NodePath<t.CallExpression>,
  componentPath: NodePath<t.Function>,
  earlyReturns: readonly number[],
): "conditional-hook-call" | "nested-hook-call" | undefined {
  let current: NodePath<t.Node> | null = path.parentPath;
  while (current && current !== componentPath) {
    if (current.isFunction()) return "nested-hook-call";
    if (
      current.isIfStatement() ||
      current.isConditionalExpression() ||
      current.isLogicalExpression() ||
      current.isLoop() ||
      current.isSwitchCase() ||
      current.isTryStatement() ||
      current.isCatchClause() ||
      current.isAssignmentPattern()
    ) {
      return "conditional-hook-call";
    }
    current = current.parentPath;
  }
  const callStart = path.node.start ?? 0;
  return earlyReturns.some((position) => position < callStart)
    ? "conditional-hook-call"
    : undefined;
}

function unwrapComponentFunction(path: NodePath<t.Node>): NodePath<t.Function> | undefined {
  const current = unwrapPath(path);
  if (current.isArrowFunctionExpression() || current.isFunctionExpression()) return current;
  if (!current.isCallExpression()) return undefined;
  const wrapper = resolveReactWrapper(current.get("callee") as NodePath<t.Node>);
  if (!wrapper) return undefined;
  const argument = current.get("arguments")[0];
  if (!argument || !argument.isExpression()) return undefined;
  return unwrapComponentFunction(argument as NodePath<t.Node>);
}

function resolveReactWrapper(path: NodePath<t.Node>): "memo" | "forwardRef" | undefined {
  const current = unwrapPath(path);
  if (current.isIdentifier()) {
    const binding = current.scope.getBinding(current.node.name);
    if (!binding?.path.isImportSpecifier()) return undefined;
    const declaration = binding.path.parentPath;
    if (!declaration?.isImportDeclaration() || declaration.node.source.value !== "react") {
      return undefined;
    }
    const imported = binding.path.node.imported;
    const importedName = t.isIdentifier(imported) ? imported.name : imported.value;
    return importedName === "memo" || importedName === "forwardRef" ? importedName : undefined;
  }
  if (!current.isMemberExpression() || current.node.computed) return undefined;
  const property = current.get("property");
  const object = current.get("object");
  if (!property.isIdentifier() || !object.isIdentifier() || !isReactNamespaceBinding(object)) {
    return undefined;
  }
  return property.node.name === "memo" || property.node.name === "forwardRef"
    ? property.node.name
    : undefined;
}

function isReactNamespaceBinding(path: NodePath<t.Identifier>): boolean {
  const binding = path.scope.getBinding(path.node.name);
  if (!binding) return false;
  const declaration = binding.path.parentPath;
  return (
    (binding.path.isImportDefaultSpecifier() || binding.path.isImportNamespaceSpecifier()) &&
    declaration?.isImportDeclaration() === true &&
    declaration.node.source.value === "react"
  );
}

function moduleStatement(path: NodePath<t.Node>): NodePath<t.Node> | undefined {
  let current = path;
  if (
    current.parentPath?.isExportNamedDeclaration() ||
    current.parentPath?.isExportDefaultDeclaration()
  ) {
    current = current.parentPath;
  }
  return current.parentPath?.isProgram() ? current : undefined;
}

function unwrapPath(path: NodePath<t.Node>): NodePath<t.Node> {
  let current = path;
  while (isTransparentExpression(current.node)) {
    const expression = current.get("expression");
    if (!expression || Array.isArray(expression) || !expression.node) break;
    current = expression as NodePath<t.Node>;
  }
  return current;
}

function isTransparentExpression(node: t.Node): boolean {
  return (
    t.isParenthesizedExpression(node) ||
    t.isTSAsExpression(node) ||
    t.isTSTypeAssertion(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isTypeCastExpression(node)
  );
}

function pushDiagnostic(
  diagnostics: HookSourceMapDiagnostic[],
  options: HookModuleSource,
  node: t.Node,
  code: HookSourceMapDiagnosticCode,
  hookName?: string,
): void {
  if (diagnostics.length > MAX_DIAGNOSTICS) return;
  diagnostics.push({
    code,
    source: location(options.file, node),
    ...(hookName === undefined ? {} : { hookName }),
  });
}

function location(file: string, node: t.Node): { file: string; line: number; column: number } {
  return {
    file,
    line: node.loc?.start.line ?? 1,
    column: node.loc?.start.column ?? 0,
  };
}

function isHookName(name: string): boolean {
  return /^use[A-Z0-9]/.test(name);
}

function isComponentName(name: string): boolean {
  return /^[A-Z]/.test(name);
}
