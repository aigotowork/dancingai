/** @aiPurpose Build one browser runtime from shared feedback features and host clients. */
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {dancingAI, objectSources} from '@dancingai/vite-plugin';

/** @aiPurpose Keep frontend bundling independent of Node capability providers and use the same Runtime in HMR and bundled Workbench. */
export default defineConfig(({command}) => {
  const endpoint = process.env.HARNESS_API_ORIGIN;
  const buildId = process.env.DANCINGAI_WORKBENCH_BUILD_ID;
  if (buildId && !/^[A-Za-z0-9_-]{1,128}$/.test(buildId)) throw new TypeError('Invalid Workbench build ID');
  const target = endpoint ?? 'http://127.0.0.1:8822';
  return {
    base: './',
    define: {'import.meta.env.DANCINGAI_ENDPOINT': JSON.stringify(endpoint ?? null), 'import.meta.env.DANCINGAI_WORKBENCH_BUILD_ID': JSON.stringify(buildId ?? null)},
    plugins: [
      // Capture original JSX before the Runtime transform inserts its preamble.
      objectSources({sourceRoot: '..', htmlElements: true, includeInBuild: true}),
      dancingAI({includeInBuild: true, projectId: 'workbench-self', ...(command === 'serve' && endpoint ? {endpoint} : {})}),
      react(),
      tailwindcss(),
    ],
    resolve: {dedupe: ['react', 'react-dom']},
    server: {proxy: {
      '/api': {target, changeOrigin: true, ws: true},
      '/service.json': {target, changeOrigin: true},
      '/.well-known': {target, changeOrigin: true},
    }},
    build: {target: 'es2022', ...(buildId ? {sourcemap: 'hidden' as const} : {})},
  };
});
