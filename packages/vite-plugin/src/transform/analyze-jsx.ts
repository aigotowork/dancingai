import { parse } from "@babel/parser";
import traverseModule, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import type { DebugMeta, DebugUseSiteDefinition } from "@dancingai/inspection-contracts/values";
import { createUseSiteId, DANCINGAI_USE_SITE_MARKER } from "../identity/use-site-id.js";

// Babel publishes traverse as a CommonJS namespace under native ESM; normalize
// both the package export and the bundler-resolved default shape.
const traverse = ((traverseModule as unknown as { default?: typeof traverseModule }).default ??
  traverseModule) as typeof traverseModule;

export interface AnalyzeOptions {
  readonly file: string;
  readonly source: string;
  readonly includeMeta: boolean;
  readonly isEligibleComponent: (name: string) => boolean;
  readonly isExcludedComponent: (name: string) => boolean;
}

export interface JSXUseSite {
  readonly start: number;
  readonly end: number;
  readonly tagEnd: number;
  readonly id: string;
  readonly definition: DebugUseSiteDefinition;
  readonly removeRanges: readonly { start: number; end: number }[];
  readonly createElement?: {
    readonly propsStart: number;
    readonly propsEnd: number;
    readonly propsIsNull: boolean;
    readonly lastPropertyEnd?: number;
  };
}

export interface AnalyzeResult {
  readonly useSites: readonly JSXUseSite[];
  readonly hasDebugAnnotations: boolean;
  readonly preambleEnd: number;
}

export function analyzeJsx(options: AnalyzeOptions): AnalyzeResult {
  const ast = parse(options.source, {
    sourceType: "module",
    plugins: ["jsx", "typescript"],
    errorRecovery: false,
  });
  const useSites: JSXUseSite[] = [];
  let hasDebugAnnotations = false;
  traverse(ast, {
    JSXOpeningElement(path: NodePath<t.JSXOpeningElement>) {
      const node = path.node;
      const tagName = canonicalJsxName(node.name);
      const annotationAttributes = node.attributes.filter(
        (attribute): attribute is t.JSXAttribute => {
          const name = t.isJSXAttribute(attribute) ? attributeName(attribute) : undefined;
          return name !== undefined && DEBUG_ATTRIBUTE_NAMES.has(name);
        },
      );
      if (annotationAttributes.length > 0) hasDebugAnnotations = true;
      const eligible =
        (t.isJSXIdentifier(node.name) && /^[A-Z]/.test(node.name.name)) ||
        t.isJSXMemberExpression(node.name);
      const fragment = eligible && isReactFragment(path, node.name);
      if (
        !eligible ||
        fragment ||
        !options.isEligibleComponent(tagName) ||
        options.isExcludedComponent(tagName)
      ) {
        if (annotationAttributes.length > 0) {
          throw diagnostic(
            options,
            node.start ?? 0,
            "Debug annotations require an eligible component",
          );
        }
        return;
      }
      if (annotationAttributes.some((attr) => attributeName(attr) === "__dancingaiUseSiteId")) {
        throw diagnostic(
          options,
          node.start ?? 0,
          "Reserved prop __dancingaiUseSiteId is authored",
        );
      }
      if (annotationAttributes.some((attr) => attributeName(attr) === DANCINGAI_USE_SITE_MARKER)) {
        throw diagnostic(
          options,
          node.start ?? 0,
          `Reserved prop ${DANCINGAI_USE_SITE_MARKER} is authored`,
        );
      }
      let meta: DebugMeta | undefined;
      try {
        meta = extractMeta(annotationAttributes, options.includeMeta);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw diagnostic(options, annotationAttributes[0]?.start ?? node.start ?? 0, message);
      }
      const line = node.loc?.start.line ?? 1;
      const column = node.loc?.start.column ?? 0;
      const id = createUseSiteId(options.file, line, column, tagName);
      const definition: DebugUseSiteDefinition = {
        useSiteId: id,
        displayName: tagName,
        source: { file: options.file, line, column },
        ...(meta === undefined ? {} : { meta }),
      };
      const removeRanges = annotationAttributes.map((attribute) => ({
        start: attribute.start ?? 0,
        end: attribute.end ?? 0,
      }));
      useSites.push({
        start: node.start ?? 0,
        end: node.end ?? 0,
        tagEnd: node.name.end ?? node.start ?? 0,
        id,
        definition,
        removeRanges,
      });
    },
    CallExpression(path: NodePath<t.CallExpression>) {
      const component = createElementComponent(path);
      if (!component) return;
      const args = path.get("arguments");
      const props = args[1];
      const firstArg = args[0];
      if (
        props &&
        (!props.isExpression() ||
          (!t.isNullLiteral(props.node) && !t.isObjectExpression(props.node)))
      )
        return;
      const line = path.node.loc?.start.line ?? 1;
      const column = path.node.loc?.start.column ?? 0;
      const id = createUseSiteId(options.file, line, column, component);
      useSites.push({
        start: path.node.start ?? 0,
        end: path.node.end ?? 0,
        tagEnd: path.node.end ?? 0,
        id,
        definition: {
          useSiteId: id,
          displayName: component,
          source: { file: options.file, line, column },
        },
        removeRanges: [],
        createElement: props
          ? {
              propsStart: props.node.start ?? 0,
              propsEnd: props.node.end ?? 0,
              propsIsNull: t.isNullLiteral(props.node),
              ...(t.isObjectExpression(props.node) && props.node.properties.length > 0
                ? { lastPropertyEnd: props.node.properties.at(-1)?.end ?? props.node.start ?? 0 }
                : {}),
            }
          : {
              propsStart: firstArg?.node.end ?? path.node.end ?? 0,
              propsEnd: firstArg?.node.end ?? path.node.end ?? 0,
              propsIsNull: true,
            },
      });
    },
  });
  return {
    useSites,
    hasDebugAnnotations,
    preambleEnd: ast.program.directives.at(-1)?.end ?? 0,
  };
}

function createElementComponent(path: NodePath<t.CallExpression>): string | undefined {
  const callee = path.get("callee") as NodePath<t.Node>;
  let isCreateElement = false;
  if (callee.isIdentifier()) {
    const binding = callee.scope.getBinding(callee.node.name);
    if (binding?.path.isImportSpecifier()) {
      const declaration = binding.path.parentPath;
      const imported = binding.path.node.imported;
      isCreateElement =
        declaration?.isImportDeclaration() === true &&
        declaration.node.source.value === "react" &&
        ((t.isIdentifier(imported) && imported.name === "createElement") ||
          (t.isStringLiteral(imported) && imported.value === "createElement"));
    }
  } else if (callee.isMemberExpression() && !callee.node.computed) {
    const object = callee.get("object") as NodePath<t.Node>;
    const property = callee.get("property") as NodePath<t.Node>;
    if (object.isIdentifier() && property.isIdentifier({ name: "createElement" })) {
      const binding = object.scope.getBinding(object.node.name);
      const declaration = binding?.path.parentPath;
      isCreateElement =
        (binding?.path.isImportDefaultSpecifier() || binding?.path.isImportNamespaceSpecifier()) ===
          true &&
        declaration?.isImportDeclaration() === true &&
        declaration.node.source.value === "react";
    }
  }
  if (!isCreateElement) return undefined;
  const first = path.get("arguments")[0];
  if (!first?.isExpression()) return undefined;
  const node = first.node;
  if (t.isIdentifier(node) && /^[A-Z]/.test(node.name)) return node.name;
  if (t.isMemberExpression(node) && !node.computed && t.isIdentifier(node.property)) {
    return `${t.isIdentifier(node.object) ? node.object.name : ""}.${node.property.name}`;
  }
  return undefined;
}

const DEBUG_ATTRIBUTE_NAMES = new Set([
  "debugName",
  "debugMeta",
  "__dancingaiUseSiteId",
  DANCINGAI_USE_SITE_MARKER,
]);

function attributeName(attribute: t.JSXAttribute): string | undefined {
  return t.isJSXIdentifier(attribute.name) ? attribute.name.name : undefined;
}

function isReactFragment(
  path: NodePath<t.JSXOpeningElement>,
  name: t.JSXOpeningElement["name"],
): boolean {
  if (
    t.isJSXMemberExpression(name) &&
    t.isJSXIdentifier(name.object) &&
    t.isJSXIdentifier(name.property, { name: "Fragment" })
  ) {
    if (name.object.name === "React") return true;
    const binding = path.scope.getBinding(name.object.name);
    if (!binding) return false;
    const declaration = binding.path.parentPath;
    return (
      (binding.path.isImportDefaultSpecifier() || binding.path.isImportNamespaceSpecifier()) &&
      declaration !== null &&
      declaration.isImportDeclaration() &&
      declaration.node.source.value === "react"
    );
  }
  if (!t.isJSXIdentifier(name)) return false;
  const binding = path.scope.getBinding(name.name);
  if (!binding || !binding.path.isImportSpecifier()) return false;
  const imported = binding.path.node.imported;
  const importedName = t.isIdentifier(imported) ? imported.name : imported.value;
  const declaration = binding.path.parentPath;
  return (
    importedName === "Fragment" &&
    declaration !== null &&
    declaration.isImportDeclaration() &&
    declaration.node.source.value === "react"
  );
}

function canonicalJsxName(
  name: t.JSXIdentifier | t.JSXMemberExpression | t.JSXNamespacedName,
): string {
  if (t.isJSXIdentifier(name)) return name.name;
  if (t.isJSXMemberExpression(name))
    return `${canonicalJsxName(name.object)}.${name.property.name}`;
  return `${name.namespace.name}:${name.name.name}`;
}

function extractMeta(
  attributes: readonly t.JSXAttribute[],
  includeMeta: boolean,
): DebugMeta | undefined {
  const debugName = attributes.find((attr) => attributeName(attr) === "debugName");
  const debugMeta = attributes.find((attr) => attributeName(attr) === "debugMeta");
  if (
    attributes.filter((attr) => attributeName(attr) === "debugName").length > 1 ||
    attributes.filter((attr) => attributeName(attr) === "debugMeta").length > 1
  ) {
    throw new Error("Duplicate debug annotation");
  }
  let name: string | undefined;
  if (debugName) name = readStringValue(debugName.value, "debugName");
  if (debugMeta) {
    const parsed = readMetaObject(debugMeta.value);
    if (name !== undefined && parsed.name !== undefined && name !== parsed.name)
      throw new Error("debugName conflicts with debugMeta.name");
    name = parsed.name ?? name;
    if (includeMeta) {
      return {
        ...(name === undefined ? {} : { name }),
        ...(parsed.role === undefined ? {} : { role: parsed.role }),
        ...(parsed.domain === undefined ? {} : { domain: parsed.domain }),
        ...(parsed.tags === undefined ? {} : { tags: parsed.tags }),
      };
    }
  }
  if (!includeMeta) return undefined;
  return name === undefined ? undefined : { name };
}

function readStringValue(value: t.JSXAttribute["value"], field: string): string {
  let result: string | undefined;
  if (t.isStringLiteral(value)) result = value.value;
  else if (t.isJSXExpressionContainer(value)) {
    const expression = unwrapExpression(value.expression);
    if (t.isStringLiteral(expression)) result = expression.value;
  }
  if (result === undefined || result.trim().length === 0) {
    throw new Error(`${field} must be a non-empty string literal`);
  }
  const normalized = result.trim();
  if (normalized.length > 256) throw new Error(`${field} exceeds 256 UTF-16 code units`);
  return normalized;
}

function readMetaObject(value: t.JSXAttribute["value"]): DebugMeta {
  if (!t.isJSXExpressionContainer(value)) {
    throw new Error("debugMeta must be an inline object literal");
  }
  const expression = unwrapExpression(value.expression);
  if (!t.isObjectExpression(expression)) {
    throw new Error("debugMeta must be an inline object literal");
  }
  const out: DebugMeta = {};
  const seen = new Set<string>();
  for (const property of expression.properties) {
    if (
      !t.isObjectProperty(property) ||
      property.computed ||
      (!t.isIdentifier(property.key) && !t.isStringLiteral(property.key))
    ) {
      throw new Error("debugMeta contains unsupported property");
    }
    const key = t.isIdentifier(property.key) ? property.key.name : property.key.value;
    if (key !== "name" && key !== "role" && key !== "domain" && key !== "tags") {
      throw new Error(`Unknown debugMeta key: ${key}`);
    }
    if (seen.has(key)) throw new Error(`Duplicate debugMeta key: ${key}`);
    seen.add(key);
    const propertyValue = unwrapExpression(property.value);
    if (key === "tags") {
      if (!t.isArrayExpression(propertyValue)) {
        throw new Error("debugMeta.tags must be an array of string literals");
      }
      const tags: string[] = [];
      for (const element of propertyValue.elements) {
        const tagExpression = unwrapExpression(element);
        if (!t.isStringLiteral(tagExpression)) {
          throw new Error("debugMeta.tags must be an array of string literals");
        }
        const tag = tagExpression.value.trim();
        if (!tag || tag.length > 64)
          throw new Error("debugMeta tag must be non-empty and <= 64 UTF-16 code units");
        if (!tags.includes(tag)) tags.push(tag);
      }
      if (tags.length > 32) throw new Error("debugMeta.tags cannot contain more than 32 values");
      out.tags = tags;
    } else {
      if (!t.isStringLiteral(propertyValue)) {
        throw new Error(`debugMeta.${key} must be a string literal`);
      }
      const stringValue = propertyValue.value.trim();
      if (!stringValue || stringValue.length > 256)
        throw new Error(`debugMeta.${key} must be non-empty and <= 256 UTF-16 code units`);
      if (key === "name") out.name = stringValue;
      else if (key === "role") out.role = stringValue;
      else out.domain = stringValue;
    }
  }
  return out;
}

function unwrapExpression(value: t.Node | null | undefined): t.Expression | undefined {
  let current = value;
  while (
    t.isParenthesizedExpression(current) ||
    t.isTSAsExpression(current) ||
    t.isTSTypeAssertion(current) ||
    t.isTSSatisfiesExpression(current) ||
    t.isTypeCastExpression(current)
  ) {
    current = current.expression;
  }
  return t.isExpression(current) ? current : undefined;
}

function diagnostic(options: AnalyzeOptions, index: number, message: string): Error {
  const before = options.source.slice(0, index);
  const line = before.split("\n").length;
  const lineStart = before.lastIndexOf("\n") + 1;
  const lineText = options.source.slice(
    lineStart,
    options.source.indexOf("\n", index) < 0 ? undefined : options.source.indexOf("\n", index),
  );
  const column = index - lineStart;
  return new Error(
    `${message} at ${options.file}:${line}:${column}\n${lineText}\n${" ".repeat(column)}^`,
  );
}
