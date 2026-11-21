/** Keep open pages stable while document navigation reads current workspace modules. */
export function manualRefresh() {
  return {
    name: 'dancingai-manual-refresh',
    enforce: 'pre',
    configureServer(server) {
      if (server.config.server.hmr !== false) return;
      server.middlewares.use((request, _response, next) => {
        const documentRequest = request.headers['sec-fetch-dest'] === 'document' || request.headers.accept?.includes('text/html');
        if (request.method === 'GET' && documentRequest) {
          // Rebuilt packages can disappear and reappear without a Vite change event.
          // Invalidate server transforms only; never send a browser reload/update.
          for (const environment of Object.values(server.environments)) environment.moduleGraph.invalidateAll();
        }
        next();
      });
    },
  };
}
