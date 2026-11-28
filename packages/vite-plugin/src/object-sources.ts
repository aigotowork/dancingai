/** Record authored source coordinates through Vite's transform pipeline. */
import {originalPositionFor, TraceMap} from '@jridgewell/trace-mapping';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import type {Plugin} from 'vite';
import {projectSourceFile, transformObjectSources} from './object-source-transform.js';

export interface ObjectSourcesOptions {
  /** Default: Vite root. Paths are recorded relative to this directory. */
  sourceRoot?: string;
  /** Restrict instrumentation to selected files, using paths relative to Vite root. */
  include?(file: string): boolean;
  /** Record named top-level React definitions in the Vite application for the browser observer. */
  reactComponents?: boolean;
  /** Also mark React definitions in these authored directories, relative to sourceRoot. */
  reactDefinitionRoots?: readonly string[];
  /** Record original JSX locations on intrinsic elements for HTML feedback. */
  htmlElements?: boolean;
  /** Explicitly retain source associations in an inspectable build. Default: dev only. */
  includeInBuild?: boolean;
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
    load(id) {if (id === '\0virtual:dancingai-object-source-runtime') return `export {defineObjectSource} from ${JSON.stringify(fileURLToPath(new URL('./object-source-runtime.js', import.meta.url)))};`;},
    transform: {handler(source, request) {
      if (!active || request.startsWith('\0')) return null;
      const [id = '', query] = request.split('?', 2);
      // TanStack's earlier pre-transform owns these modules and supplies their original map.
      if (query && !new URLSearchParams(query).has('tsr-split') && !new URLSearchParams(query).has('tsr-shared')) return null;
      if (options.include) {
        const file = projectSourceFile(id, application);
        if (!file || !options.include(file)) return null;
      }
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
