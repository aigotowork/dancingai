/** Optional, framework-neutral build instrumentation for explicit object source markers. */
import {parse} from '@babel/parser';
import traverseModule from '@babel/traverse';
import * as t from '@babel/types';
import MagicString from 'magic-string';
import path from 'node:path';
import type {Plugin} from 'vite';
const traverse = ((traverseModule as unknown as {default?: typeof traverseModule}).default ?? traverseModule) as typeof traverseModule;
export interface ObjectSourcesOptions {
  /** Default: Vite root. Paths are recorded relative to this directory. */
  sourceRoot?: string;
  /** Record named top-level React definitions for the existing browser observer. */
  reactComponents?: boolean;
  /** Record original JSX locations on intrinsic elements for HTML feedback. */
  htmlElements?: boolean;
  /** Explicitly retain source associations in an inspectable build. Default: dev only. */
  includeInBuild?: boolean;
}
/** Recognizes imported defineObjectSource calls, including aliases, without matching shadowed names. */
export function transformObjectSources(source: string, id: string, root: string, reactComponents = false, htmlElements = false) {
  if ((!reactComponents && !htmlElements && !source.includes('defineObjectSource')) || !/\.[cm]?[jt]sx?$/.test(id) || id.includes('/node_modules/')) return null;
  const relative = path.relative(root, id).split(path.sep).join('/');
  if (relative.startsWith('../') || path.isAbsolute(relative)) return null;
  const ast = parse(source, {sourceType: 'module', plugins: ['typescript', 'jsx']}), magic = new MagicString(source);
  let changed = false;
  if (reactComponents) {
    const registrations: string[] = [];
    function record(name: string, node: t.Node) {
      if (!/^[A-Z]/.test(name) || !node.loc) return;
      registrations.push(`__dancingaiSourceDefinition(${name}, ${JSON.stringify({file:relative,line:node.loc.start.line,column:node.loc.start.column,kind:'definition',name})});`);
    }
    for (const statement of ast.program.body) {
      const node = t.isExportNamedDeclaration(statement) || t.isExportDefaultDeclaration(statement) ? statement.declaration : statement;
      if (!node) continue;
      if ((t.isFunctionDeclaration(node) || t.isClassDeclaration(node)) && node.id) record(node.id.name,node);
      if (t.isVariableDeclaration(node)) for (const declaration of node.declarations) {
        if (t.isIdentifier(declaration.id) && declaration.init && (t.isArrowFunctionExpression(declaration.init) || t.isFunctionExpression(declaration.init) || t.isCallExpression(declaration.init))) record(declaration.id.name,declaration);
      }
    }
    if (registrations.length) {
      // A virtual helper shares the existing source WeakMap across bundle copies.
      let binding = '__dancingaiSourceDefinition'; while (source.includes(binding)) binding += '_';
      magic.prepend(`import {defineObjectSource as ${binding}} from 'virtual:dancingai-object-source-runtime';\n`);
      magic.append('\n'+registrations.join('\n').replaceAll('__dancingaiSourceDefinition',binding));
      changed = true;
    }
  }
  traverse(ast, {
    JSXOpeningElement({node}) {
      if (!htmlElements || !t.isJSXIdentifier(node.name) || !/^[a-z]/.test(node.name.name) || !node.loc || node.end == null) return;
      const attribute = 'data-dancingai-source';
      if (node.attributes.some(item => t.isJSXAttribute(item) && t.isJSXIdentifier(item.name, {name: attribute}))) return;
      const {line, column} = node.loc.start;
      const location = JSON.stringify({file: relative, line, column});
      magic.prependLeft(node.end - (node.selfClosing ? 2 : 1), ` ${attribute}={${JSON.stringify(location)}}`);
      changed = true;
    },
    CallExpression(site) {
      const node = site.node;
      if (!t.isIdentifier(node.callee) || node.arguments.length < 1 || node.arguments.length > 2 || !node.loc) return;
      const binding = site.scope.getBinding(node.callee.name);
      if (!binding?.path.isImportSpecifier()) return;
      const specifier = binding.path.node, declaration = binding.path.parent;
      if (!t.isImportDeclaration(declaration) || declaration.source.value !== '@dancingai/inspection/objects' || !t.isIdentifier(specifier.imported, {name: 'defineObjectSource'})) return;
      const first = node.arguments[0]!, second = node.arguments[1];
      if (t.isSpreadElement(first) || second && t.isSpreadElement(second)) return;
      const location = JSON.stringify({file: relative, line: node.loc.start.line, column: node.loc.start.column, kind: 'create'});
      if (second?.start != null && second.end != null) {
        magic.prependLeft(second.start, `{...${location}, ...(`);
        magic.appendLeft(second.end, ')}');
      } else if (first.end != null) magic.appendLeft(first.end, `, ${location}`);
      changed = true;
    },
  });
  return changed ? {code: magic.toString(), map: magic.generateMap({hires: true, source: id, includeContent: true})} : null;
}
/** Use alongside any framework plugin; no React, Runtime service or HTML injection is required. */
export function objectSources(options: ObjectSourcesOptions = {}): Plugin {
  let root = '', application = '', active = false;
  return {name: 'dancingai:object-sources', enforce: 'pre',
    configResolved(config) {
      application = path.resolve(config.root) + path.sep;
      root = path.resolve(config.root, options.sourceRoot ?? '.');
      active = config.command === 'serve' || options.includeInBuild === true;
    },
    resolveId(id) {if (id === 'virtual:dancingai-object-source-runtime') return '\0'+id;},
    load(id) {if (id === '\0virtual:dancingai-object-source-runtime') return `export {defineObjectSource} from ${JSON.stringify(new URL('../../inspection/dist/runtime/objects/index.js',import.meta.url).pathname)};`;},
    transform: {order: 'pre', handler(source, id) {
      if (!active || id.includes('?')) return null;
      const htmlElements = options.htmlElements && id.startsWith(application) && /\.[jt]sx$/.test(id);
      return transformObjectSources(source, id, root, options.reactComponents, htmlElements);
    }},
  };
}
