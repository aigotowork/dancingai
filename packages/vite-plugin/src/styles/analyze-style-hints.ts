import { parse } from "@babel/parser";
import traverseModule, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import type { SourceLocation } from "@dancingai/inspection-contracts/values";
import type { JSXUseSite } from "../transform/analyze-jsx.js";
import type { StyleHintDiagnostic, StyleHintUseSitePayload, StyleSourceHint } from "./contracts.js";

const traverse = ((traverseModule as unknown as { default?: typeof traverseModule }).default ??
  traverseModule) as typeof traverseModule;
const MAX_HINTS = 64;
const MAX_TEXT = 256;
const KNOWN_COMPOSERS = new Set(["cn", "clsx", "classnames", "classNames", "twMerge", "twJoin"]);

export interface AnalyzeStyleHintsOptions {
  readonly file: string;
  readonly source: string;
  readonly useSites: readonly JSXUseSite[];
}

export interface AnalyzeStyleHintsResult {
  readonly useSites: readonly StyleHintUseSitePayload[];
  readonly diagnostics: readonly StyleHintDiagnostic[];
}

interface CssModuleBinding {
  readonly moduleName: string;
}

interface StaticClassValue {
  readonly kind: "tailwind" | "css-module";
  readonly className: string;
  readonly moduleName?: string;
  readonly start: number;
}

export function analyzeStyleHints(options: AnalyzeStyleHintsOptions): AnalyzeStyleHintsResult {
  const ast = parse(options.source, {
    sourceType: "module",
    plugins: ["jsx", "typescript"],
    errorRecovery: false,
  });
  const cssModules = new Map<string, CssModuleBinding>();
  const byStart = new Map(options.useSites.map((site) => [site.start, site]));
  const hintsByUseSite = new Map<string, StyleSourceHint[]>();
  const diagnostics: StyleHintDiagnostic[] = [];

  traverse(ast, {
    ImportDeclaration(path: NodePath<t.ImportDeclaration>) {
      const moduleName = path.node.source.value;
      if (!moduleName.endsWith(".module.css")) return;
      for (const specifier of path.node.specifiers) {
        if (t.isImportDefaultSpecifier(specifier) || t.isImportNamespaceSpecifier(specifier)) {
          cssModules.set(specifier.local.name, { moduleName });
        }
      }
    },
    JSXOpeningElement(path: NodePath<t.JSXOpeningElement>) {
      const site = byStart.get(path.node.start ?? -1);
      if (!site) return;
      const classAttribute = path.node.attributes.find(
        (attribute): attribute is t.JSXAttribute =>
          t.isJSXAttribute(attribute) && t.isJSXIdentifier(attribute.name, { name: "className" }),
      );
      if (!classAttribute) {
        hintsByUseSite.set(site.id, []);
        return;
      }
      const values = readClassValues(
        classAttribute,
        cssModules,
        options.source,
        diagnostics,
        options.file,
      );
      const hints = values
        .map((value) => toHint(value, options.file, options.source))
        .filter((hint): hint is StyleSourceHint => hint !== undefined);
      const bounded = dedupeAndBoundHints(
        hints,
        diagnostics,
        options.file,
        options.source,
        classAttribute,
      );
      hintsByUseSite.set(site.id, bounded);
    },
  });

  return {
    useSites: options.useSites.map((site) => ({
      useSiteId: site.id,
      hints: Object.freeze([...(hintsByUseSite.get(site.id) ?? [])]),
    })),
    diagnostics: Object.freeze(diagnostics.slice(0, 64)),
  };
}

function readClassValues(
  attribute: t.JSXAttribute,
  cssModules: ReadonlyMap<string, CssModuleBinding>,
  source: string,
  diagnostics: StyleHintDiagnostic[],
  file: string,
): StaticClassValue[] {
  const value = attribute.value;
  if (t.isStringLiteral(value)) return readTailwindTokens(value.value, value.start ?? 0);
  if (!t.isJSXExpressionContainer(value)) return [];
  const expression = unwrap(value.expression);
  const result = evaluateExpression(expression, cssModules, source, diagnostics, file);
  if (result === undefined) {
    const diagnostic: StyleHintDiagnostic = {
      code: expression ? "DYNAMIC_CLASS_NAME" : "UNSUPPORTED_CLASS_EXPRESSION",
      message: "Dynamic or unsupported className expression was omitted",
      ...(expression === null ? {} : { source: locationAt(file, source, expression.start ?? 0) }),
    };
    diagnostics.push(diagnostic);
  }
  return result ?? [];
}

function evaluateExpression(
  expression: t.Expression | t.JSXEmptyExpression | null,
  cssModules: ReadonlyMap<string, CssModuleBinding>,
  source: string,
  diagnostics: StyleHintDiagnostic[],
  file: string,
): StaticClassValue[] | undefined {
  if (!expression || t.isJSXEmptyExpression(expression)) return undefined;
  const node = unwrap(expression);
  if (t.isStringLiteral(node)) return readTailwindTokens(node.value, node.start ?? 0);
  if (t.isTemplateLiteral(node)) {
    if (node.expressions.length > 0) return undefined;
    return readTailwindTokens(
      node.quasis.map((part) => part.value.cooked ?? "").join(""),
      node.start ?? 0,
    );
  }
  if (t.isBinaryExpression(node, { operator: "+" })) {
    const leftText = readStaticText(node.left as t.Expression);
    const rightText = readStaticText(node.right as t.Expression);
    if (leftText !== undefined && rightText !== undefined) {
      return readTailwindTokens(leftText + rightText, node.start ?? 0);
    }
    const left = evaluateExpression(
      node.left as t.Expression,
      cssModules,
      source,
      diagnostics,
      file,
    );
    const right = evaluateExpression(
      node.right as t.Expression,
      cssModules,
      source,
      diagnostics,
      file,
    );
    if (left === undefined || right === undefined) return undefined;
    return [...left, ...right];
  }
  if (t.isArrayExpression(node)) {
    const values: StaticClassValue[] = [];
    for (const element of node.elements) {
      if (element === null) continue;
      const next = evaluateExpression(
        element as t.Expression,
        cssModules,
        source,
        diagnostics,
        file,
      );
      if (next === undefined) return undefined;
      values.push(...next);
    }
    return values;
  }
  if (t.isObjectExpression(node)) {
    const values: StaticClassValue[] = [];
    for (const property of node.properties) {
      if (!t.isObjectProperty(property) || property.computed) return undefined;
      const key = t.isIdentifier(property.key)
        ? property.key.name
        : t.isStringLiteral(property.key)
          ? property.key.value
          : undefined;
      if (key === undefined) return undefined;
      const flag = unwrap(property.value);
      if (!t.isBooleanLiteral(flag)) return undefined;
      if (flag.value) values.push(...readTailwindTokens(key, property.start ?? 0));
    }
    return values;
  }
  if (
    t.isMemberExpression(node) &&
    !node.computed &&
    t.isIdentifier(node.object) &&
    t.isIdentifier(node.property)
  ) {
    const binding = cssModules.get(node.object.name);
    if (!binding) return undefined;
    return [
      {
        kind: "css-module",
        className: node.property.name,
        moduleName: binding.moduleName,
        start: node.start ?? 0,
      },
    ];
  }
  if (t.isMemberExpression(node) && node.computed && t.isIdentifier(node.object)) {
    const binding = cssModules.get(node.object.name);
    const property = unwrap(node.property as t.Expression);
    if (!binding || !t.isStringLiteral(property)) return undefined;
    return [
      {
        kind: "css-module",
        className: property.value,
        moduleName: binding.moduleName,
        start: node.start ?? 0,
      },
    ];
  }
  if (
    t.isCallExpression(node) &&
    t.isIdentifier(node.callee) &&
    KNOWN_COMPOSERS.has(node.callee.name)
  ) {
    const values: StaticClassValue[] = [];
    for (const argument of node.arguments) {
      if (t.isSpreadElement(argument)) return undefined;
      const next = evaluateExpression(
        argument as t.Expression,
        cssModules,
        source,
        diagnostics,
        file,
      );
      if (next === undefined) return undefined;
      values.push(...next);
    }
    return values;
  }
  return undefined;
}

function readStaticText(expression: t.Expression): string | undefined {
  const node = unwrap(expression);
  if (t.isStringLiteral(node)) return node.value;
  if (t.isTemplateLiteral(node) && node.expressions.length === 0) {
    return node.quasis.map((part) => part.value.cooked ?? "").join("");
  }
  return undefined;
}

function readTailwindTokens(value: string, start: number): StaticClassValue[] {
  const values: StaticClassValue[] = [];
  for (const match of value.matchAll(/\S+/g)) {
    const className = match[0];
    if (className.length <= MAX_TEXT) {
      values.push({ kind: "tailwind", className, start: start + 1 + match.index });
    }
  }
  return values;
}

function toHint(
  value: StaticClassValue,
  file: string,
  source: string,
): StyleSourceHint | undefined {
  if (!value.className || value.className.length > MAX_TEXT) return undefined;
  return {
    kind: value.kind,
    className: value.className,
    ...(value.moduleName === undefined ? {} : { moduleName: value.moduleName }),
    source: locationAt(file, source, value.start),
  };
}

function dedupeAndBoundHints(
  hints: readonly StyleSourceHint[],
  diagnostics: StyleHintDiagnostic[],
  file: string,
  source: string,
  node: t.Node,
): StyleSourceHint[] {
  const seen = new Set<string>();
  const result: StyleSourceHint[] = [];
  for (const hint of hints) {
    const key = `${hint.kind}\0${hint.className ?? ""}\0${hint.moduleName ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (result.length >= MAX_HINTS) {
      diagnostics.push({
        code: "STYLE_HINT_LIMIT",
        message: `Style hints are limited to ${MAX_HINTS} values per use-site`,
        source: locationAt(file, source, node.start ?? 0),
      });
      break;
    }
    result.push(hint);
  }
  return result;
}

function locationAt(file: string, source: string, offset: number): SourceLocation {
  const bounded = Math.max(0, Math.min(offset, source.length));
  const before = source.slice(0, bounded);
  const line = before.split("\n").length;
  const lineStart = before.lastIndexOf("\n") + 1;
  return { file, line, column: bounded - lineStart };
}

function unwrap<T extends t.Node | null>(node: T): T {
  let current = node;
  while (
    current &&
    (t.isTSAsExpression(current) ||
      t.isTSTypeAssertion(current) ||
      t.isTSNonNullExpression(current) ||
      t.isParenthesizedExpression(current))
  ) {
    current = current.expression as T;
  }
  return current;
}
