/** @aiPurpose Build one browser runtime from shared feedback features and host clients. */
import {fileURLToPath} from 'node:url';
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
      dancingAI({includeInBuild: true, projectId: 'workbench-self', ...(command === 'serve' && endpoint ? {endpoint} : {})}),
      objectSources({reactDefinitionRoots: ['packages/ui/src'], sourceRoot: '..', reactComponents: true, htmlElements: true, includeInBuild: true}),
      react(),
      tailwindcss(),
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      // Preserve the authored shared UI definitions in this inspectable build.
      alias: [
        {find: /^@dancingai\/ui$/, replacement: fileURLToPath(new URL('../packages/ui/src/index.ts', import.meta.url))},
        {find: /^@dancingai\/ui\/dom$/, replacement: fileURLToPath(new URL('../packages/ui/src/dom/index.ts', import.meta.url))},
        {find: /^@dancingai\/ui\/styles$/, replacement: fileURLToPath(new URL('../packages/ui/src/styles/install.ts', import.meta.url))},
      ],
    },
    server: {proxy: {
      '/api': {target, changeOrigin: true, ws: true},
      '/service.json': {target, changeOrigin: true},
      '/.well-known': {target, changeOrigin: true},
    }},
    build: {target: 'es2022', ...(buildId ? {sourcemap: 'hidden' as const} : {})},
  };
});
