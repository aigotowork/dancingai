/** @aiPurpose Own embedded local API/Runtime/UI setup so applications only select storage and mount configuration. */
import type {Server} from 'node:http';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {renderWorkbenchBootstrap} from '@dancingai/api/service';
import type {Plugin, ViteDevServer, PreviewServer} from 'vite';

export interface DancingAIServiceOptions {
  /** Exact browser-facing HTTP origin; required when the listener binds 0.0.0.0 or ::. */
  publicOrigin?: string;
  /** Relative to Vite root; defaults to .local/dancingai. */
  dataDirectory?: string;
  /** Default /dancingai/. */
  basePath?: string;
  /** Stable identity for this dedicated workspace; default local. */
  projectId?: string;
  name?: string;
  /** Optional CI-only credential; sourced from the server environment, never page config. */
  sourceBuildToken?: string;
  /** Optional source entry for developing Workbench itself; serve only, at the standard ui/ path. Paths are relative to Vite root. */
  workbenchDevelopment?: {html: string; entry: string};
}

/** @aiPurpose Mount one dedicated public private-network service on the existing Vite server and release it on restart/close. */
export function componentService(options: DancingAIServiceOptions, sourceRoot?: string): Plugin {
  async function mount(server: ViteDevServer | PreviewServer, preview = false) {
    const {createDancingAI} = await import('@dancingai/api/binding');
    const network = preview ? server.config.preview : server.config.server;
    const host = typeof network.host === 'string' ? network.host : 'localhost';
    if (network.https || !server.httpServer)
      throw new Error('Embedded DancingAI requires an HTTP server.');
    if ((network.host === true || ['0.0.0.0', '::'].includes(host)) && !options.publicOrigin)
      throw new Error('Embedded DancingAI requires service.publicOrigin when listening on all interfaces.');
    const publicOrigin = options.publicOrigin ?? `http://${host.includes(':') ? `[${host}]` : host}:${network.port}`;
    const dataDirectory = resolve(server.config.root, options.dataDirectory ?? '.local/dancingai');
    const projectId = options.projectId ?? 'local', name = options.name ?? 'DancingAI';
    const binding = await createDancingAI({publicOrigin, basePath: options.basePath ?? '/dancingai/', dataDirectory, projectId, name,
      ...(options.sourceBuildToken ? {sourceBuildToken: options.sourceBuildToken} : {}), ...(!preview ? {sourceDirectory: resolve(server.config.root, sourceRoot ?? '.')} : {})});
    if (!preview && options.workbenchDevelopment) {
      const development = options.workbenchDevelopment, vite = server as ViteDevServer;
      const htmlFile = resolve(server.config.root, development.html), entry = resolve(server.config.root, development.entry).replaceAll('\\', '/');
      const uiPath = binding.layout.uiPath;
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? '/', publicOrigin);
        if (url.pathname !== uiPath || !['GET', 'HEAD'].includes(request.method ?? '')) return next();
        void (async () => {
          const html = await readFile(htmlFile, 'utf8');
          const moduleScript = /<script\b(?=[^>]*\btype=["']module["'])[^>]*\bsrc=["'][^"']+["'][^>]*><\/script>/;
          if (!moduleScript.test(html)) throw new Error('Workbench development HTML must have a module script entry.');
          const entryHtml = html.replace(moduleScript, `<script type="module" src="/@fs/${entry}"></script>`);
          const bootstrap = renderWorkbenchBootstrap(binding.bootstrap);
          const source = entryHtml.replace(/<head(?:\s[^>]*)?>/i, match => match + bootstrap);
          const transformed = await vite.transformIndexHtml(request.url!, source);
          response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
          response.end(request.method === 'HEAD' ? undefined : transformed);
        })().catch(next);
      });
    }
    server.middlewares.use((request, response, next) => {
      void binding.handleRequest(request, response).then(handled => {if (!handled) next();}, next);
    });
    const upgrade = binding.handleUpgrade;
    server.httpServer.on('upgrade', upgrade);
    const httpServer = server.httpServer as Server;
    // Scope cleanup to this HTTP server. Vite creates its replacement before
    // closing the old server and may reuse the same plugin object on restart.
    const close = httpServer.close.bind(httpServer);
    httpServer.close = callback => {
      httpServer.off('upgrade', upgrade);
      void binding.close().then(() => close(callback), error => {close(); callback?.(error);});
      return httpServer;
    };
  }
  return {
    name: 'dancingai-embedded-service',
    // Exact origin includes the selected port; never silently move the application.
    config() {return {server: {strictPort: true}, preview: {strictPort: true}};},
    async configureServer(server) {await mount(server);},
    async configurePreviewServer(server) {await mount(server, true);},
  };
}
