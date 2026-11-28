/** @aiPurpose Instrument supported objects with authored source coordinates in the configured project. */
import {parse} from '@babel/parser';
import traverseModule from '@babel/traverse';
import * as t from '@babel/types';
import {originalPositionFor, TraceMap} from '@jridgewell/trace-mapping';
import MagicString from 'magic-string';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import type {Plugin} from 'vite';
const traverse = ((traverseModule as unknown as {default?: typeof traverseModule}).default ?? traverseModule) as typeof traverseModule;
export interface ObjectSourcesOptions {
  /** Default: Vite root. Paths are recorded relative to this directory. */
  sourceRoot?: string;
  /** Record named top-level React definitions in the Vite application for the browser observer. */
  reactComponents?: boolean;
  /** Also mark React definitions in these authored directories, relative to sourceRoot. */
  reactDefinitionRoots?: readonly string[];
  /** Record original JSX locations on intrinsic elements for HTML feedback. */
  htmlElements?: boolean;
  /** Explicitly retain source associations in an inspectable build. Default: dev only. */
  includeInBuild?: boolean;
}
type SourcePoint = {line: number; column: number};
type SourceLocation = SourcePoint & {file: string};
type SourceLookup = (point: SourcePoint, file: string) => SourceLocation | undefined;

function projectSourceFile(id: string, root: string) {
  const relative = path.relative(root, id).split(path.sep).join('/');
  return relative && relative !== '..' && !relative.startsWith('../') && !path.isAbsolute(relative) &&
    !relative.split('/').includes('node_modules') ? relative : undefined;
}

const reactWrappers = new Set(['memo', 'forwardRef', 'lazy']);
function reactWrapperCalls(module: t.Program) {
  const named = new Set<string>(), namespaces = new Set<string>();
  for (const statement of module.body) {
    if (!t.isImportDeclaration(statement) || statement.source.value !== 'react' || statement.importKind === 'type') continue;
    for (const specifier of statement.specifiers) {
      if (t.isImportSpecifier(specifier)) {
        const imported = t.isIdentifier(specifier.imported) ? specifier.imported.name : specifier.imported.value;
        if (specifier.importKind !== 'type' && reactWrappers.has(imported)) named.add(specifier.local.name);
      } else namespaces.add(specifier.local.name);
    }
  }
  return (node: t.Node) => {
    if (!t.isCallExpression(node)) return false;
    const {callee} = node;
    if (t.isIdentifier(callee)) return named.has(callee.name);
    if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.object) || !namespaces.has(callee.object.name)) return false;
    const name = callee.computed ? t.isStringLiteral(callee.property) && callee.property.value : t.isIdentifier(callee.property) && callee.property.name;
    return typeof name === 'string' && reactWrappers.has(name);
  };
}

/** @aiPurpose Mark intrinsic JSX and recognized object definitions/calls. @aiUsage Pass a lookup when earlier transforms changed the input. */
export function transformObjectSources(source: string, id: string, root: string, reactComponents = false, htmlElements = false,
  sourceAt: SourceLookup = ({line, column}, file) => ({file, line, column})) {
  if ((!reactComponents && !htmlElements && !source.includes('defineObjectSource')) || !/\.[cm]?[jt]sx?$/.test(id) || id.includes('/node_modules/')) return null;
  const relative = projectSourceFile(id, root);
  if (!relative) return null;
  const ast = parse(source, {sourceType: 'module', plugins: ['typescript', 'jsx']}), magic = new MagicString(source);
  let changed = false;
  if (reactComponents) {
    const isReactWrapperCall = reactWrapperCalls(ast.program);
    const registrations: string[] = [];
    let binding = '__dancingaiSourceDefinition'; while (source.includes(binding)) binding += '_';
    const record = (name: string, node: t.Node) => {
      if (!/^[A-Z]/.test(name) || !node.loc) return;
      const position = sourceAt(node.loc.start, relative);
      if (position) registrations.push(`${binding}(${name}, ${JSON.stringify({...position, kind:'definition', name})});`);
    };
    for (const statement of ast.program.body) {
      const node = t.isExportNamedDeclaration(statement) || t.isExportDefaultDeclaration(statement) ? statement.declaration : statement;
      if (!node) continue;
      if ((t.isFunctionDeclaration(node) || t.isClassDeclaration(node)) && node.id && !node.declare) record(node.id.name,node);
      if (t.isVariableDeclaration(node)) for (const declaration of node.declarations) {
        const {id, init} = declaration;
        if (t.isIdentifier(id) && init && (t.isArrowFunctionExpression(init) || t.isFunctionExpression(init) || isReactWrapperCall(init))) record(id.name,declaration);
      }
    }
    if (registrations.length) {
      // A virtual helper shares the existing source WeakMap across bundle copies.
      magic.prepend(`import {defineObjectSource as ${binding}} from 'virtual:dancingai-object-source-runtime';\n`);
      magic.append('\n'+registrations.join('\n'));
      changed = true;
    }
  }
  traverse(ast, {
    JSXOpeningElement({node}) {
      if (!htmlElements || !t.isJSXIdentifier(node.name) || !/^[a-z]/.test(node.name.name) || !node.loc || node.end == null) return;
      const attribute = 'data-dancingai-source';
      if (node.attributes.some(item => t.isJSXAttribute(item) && t.isJSXIdentifier(item.name, {name: attribute}))) return;
      const position = sourceAt(node.loc.start, relative);
      if (!position) return;
      magic.prependLeft(node.end - (node.selfClosing ? 2 : 1), ` ${attribute}={${JSON.stringify(JSON.stringify(position))}}`);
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
      const position = sourceAt(node.loc.start, relative);
      if (!position) return;
      const location = JSON.stringify({...position, kind: 'create'});
      if (second?.start != null && second.end != null) {
        magic.prependLeft(second.start, `{...${location}, ...(`);
        magic.appendLeft(second.end, ')}');
      } else if (first.end != null) magic.appendLeft(first.end, `, ${location}`);
      changed = true;
    },
  });
  return changed ? {code: magic.toString(), map: magic.generateMap({hires: true, source: id, includeContent: true})} : null;
}
/** @aiPurpose Resolve authored positions through Vite's preceding transforms. @aiUsage Register before JSX lowering. */
export function objectSources(options: ObjectSourcesOptions = {}): Plugin {
  let root = '', application = '', active = false;
  let definitionRoots: readonly string[] = [];
  return {name: 'dancingai:object-sources', enforce: 'pre',
    configResolved(config) {
      application = path.resolve(config.root) + path.sep;
      root = path.resolve(config.root, options.sourceRoot ?? '.');
      definitionRoots = (options.reactDefinitionRoots ?? []).map(directory => path.resolve(root, directory) + path.sep);
      active = config.command === 'serve' || options.includeInBuild === true;
    },
    resolveId(id) {if (id === 'virtual:dancingai-object-source-runtime') return '\0'+id;},
    load(id) {if (id === '\0virtual:dancingai-object-source-runtime') return `export {defineObjectSource} from ${JSON.stringify(new URL('../../inspection/dist/runtime/objects/index.js',import.meta.url).pathname)};`;},
    transform: {order: 'pre', handler(source, id) {
      if (!active || id.includes('?')) return null;
      const applicationModule = id.startsWith(application);
      const reactComponents = options.reactComponents && (applicationModule || definitionRoots.some(directory => id.startsWith(directory)));
      const htmlElements = options.htmlElements && applicationModule && /\.[jt]sx$/.test(id);
      let upstream: TraceMap | undefined;
      return transformObjectSources(source, id, root, reactComponents, htmlElements, point => {
        if (!upstream) {
          const map = this.getCombinedSourcemap();
          const sourceRoot = 'sourceRoot' in map && typeof map.sourceRoot === 'string' ? map.sourceRoot : undefined;
          upstream = new TraceMap({version: 3, mappings: map.mappings, sources: map.sources, names: map.names, ...(sourceRoot ? {sourceRoot} : {})},
            pathToFileURL(id).href);
        }
        const location = originalPositionFor(upstream, point);
        if (!location.source?.startsWith('file:') || location.line === null) return;
        const file = projectSourceFile(fileURLToPath(location.source), root);
        if (file) return {file, line: location.line, column: location.column};
      });
    }},
  };
}
