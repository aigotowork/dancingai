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
  /** Record named top-level React definitions for the existing browser observer. */
  reactComponents?: boolean;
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

/** @aiPurpose Mark intrinsic JSX and recognized object definitions/calls. @aiUsage Pass a lookup when earlier transforms changed the input. */
export function transformObjectSources(source: string, id: string, root: string, reactComponents = false, htmlElements = false,
  sourceAt: SourceLookup = ({line, column}, file) => ({file, line, column})) {
  if ((!reactComponents && !htmlElements && !source.includes('defineObjectSource')) || !/\.[cm]?[jt]sx?$/.test(id) || id.includes('/node_modules/')) return null;
  const relative = projectSourceFile(id, root);
  if (!relative) return null;
  const ast = parse(source, {sourceType: 'module', plugins: ['typescript', 'jsx']}), magic = new MagicString(source);
  let changed = false;
  if (reactComponents) {
    const registrations: string[] = [];
    const record = (name: string, node: t.Node) => {
      if (!/^[A-Z]/.test(name) || !node.loc) return;
      const position = sourceAt(node.loc.start, relative);
      if (position) registrations.push(`__dancingaiSourceDefinition(${name}, ${JSON.stringify({...position, kind:'definition', name})});`);
    };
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
      let upstream: TraceMap | undefined;
      return transformObjectSources(source, id, root, options.reactComponents, htmlElements, point => {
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
