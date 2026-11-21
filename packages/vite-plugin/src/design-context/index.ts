/** @aiPurpose Publish inert design context independently of development Runtime instrumentation. */
import {attachDesignSourceMapReference, validateDesignPublication, type DesignPublication} from '@dancingai/inspection-contracts/design-context';
import type {Plugin, ResolvedConfig} from 'vite';
import {posix} from 'node:path';

/** @aiPurpose Configure canonical publication and optional v3 map references. @aiUsage Supply author-owned data or an async supplier; invalid data fails the build and dev endpoint. */
export interface DesignContextPluginOptions {
  readonly publication: unknown | (() => unknown | Promise<unknown>);
  readonly fileName?: string;
  readonly sourceMapReference?: boolean;
}

/** @aiPurpose Emit validated design JSON and optional source-map references without installing Runtime. @aiUsage Compose with the debug plugin for its retained production stripping; root DOM context and element bindings remain explicit host inputs. */
export function designContextPlugin(options: DesignContextPluginOptions): Plugin {
  const fileName = options.fileName ?? 'inspection-design.json';
  if (!/^[\w.-]+(?:\/[\w.-]+)*\.json$/.test(fileName) || fileName.split('/').some(part => part === '.' || part === '..'))
    throw new TypeError('Design publication fileName must be a relative JSON asset path');
  let config: ResolvedConfig;
  let publication: DesignPublication;
  const assetUrl = () => `${config.base}${fileName}`;
  async function readPublication(): Promise<DesignPublication> {
    const input = typeof options.publication === 'function' ? await options.publication() : options.publication;
    const result = validateDesignPublication(input);
    if (result.status === 'invalid') throw new Error(`Invalid design publication: ${result.issues.map(issue => `${issue.path}: ${issue.message}`).join('; ')}`);
    return result.value;
  }
  return {
    name: './index.js',
    enforce: 'post',
    configResolved(value) {config = value;},
    async buildStart() {publication = await readPublication();},
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0];
        const basePath = new URL(assetUrl(), 'http://design.local').pathname;
        if (path !== basePath && path !== `/${fileName}`) {next(); return;}
        if (request.method !== 'GET' && request.method !== 'HEAD') {response.statusCode = 405; response.setHeader('Allow', 'GET, HEAD'); response.end(); return;}
        void readPublication().then(value => {
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          response.setHeader('Cache-Control', 'no-store');
          response.end(request.method === 'HEAD' ? undefined : JSON.stringify(value));
        }).catch(error => {response.statusCode = 500; response.setHeader('Content-Type', 'text/plain; charset=utf-8'); response.end(error instanceof Error ? error.message : 'Design publication unavailable');});
      });
    },
    transformIndexHtml() {return [{tag: 'link', attrs: {rel: 'inspection-design', href: assetUrl()}, injectTo: 'head'}];},
    generateBundle: {order: 'post', handler(_output, bundle) {
      this.emitFile({type: 'asset', fileName, source: JSON.stringify(publication, null, 2) + '\n'});
      if (!options.sourceMapReference) return;
      const referenceFor = (mapFileName: string) => ({schemaVersion: 1 as const, projectId: publication.manifest.projectId, revision: publication.manifest.revision,
        publicationUrl: config.base === './' || config.base === '' ? posix.relative(posix.dirname(mapFileName), fileName) : assetUrl()});
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk' && output.map) Object.assign(output.map, attachDesignSourceMapReference(output.map, referenceFor(output.fileName)));
        if (output.type !== 'asset' || !output.fileName.endsWith('.map')) continue;
        const map = JSON.parse(typeof output.source === 'string' ? output.source : new TextDecoder().decode(output.source)) as unknown;
        output.source = JSON.stringify(attachDesignSourceMapReference(map, referenceFor(output.fileName)));
      }
    }},
  };
}
