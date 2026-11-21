/** Serve the live local Page and retained fixture prototype; manual navigation reads current workspace builds. */
import {defineConfig, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';

const currentWorkspace: Plugin = {
  name: 'studio-current-workspace',
  configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      // Public packages are built outside this Vite root; their dist changes can miss its watcher.
      // Invalidate server transforms on navigation without replacing an open browser document.
      if (request.headers.accept?.includes('text/html') && new URL(request.url ?? '/', 'http://localhost').pathname === '/') {
        server.moduleGraph.invalidateAll();
      }
      next();
    });
  },
};
export default defineConfig({
  plugins: [currentWorkspace, react()],
  server: {host: '0.0.0.0', port: 6216, strictPort: true, hmr: false},
  optimizeDeps: {exclude: ['@dancingai/inspection-page/local', '@dancingai/inspection-page/client']},
  resolve: {dedupe: ['react', 'react-dom']},
  build: {outDir: 'dist', target: 'es2022'},
});
