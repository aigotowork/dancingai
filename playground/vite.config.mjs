/** @aiPurpose Develop the real Page source and its observer on one Vite/API listener. */
import {fileURLToPath} from 'node:url';
import {networkInterfaces} from 'node:os';
import {defineConfig, loadEnv} from 'vite';
import react from '@vitejs/plugin-react';
import {dancingAI} from '@dancingai/vite-plugin';
import {isPrivateNetworkOrigin} from '@dancingai/inspection-contracts/protocol';

const repository = fileURLToPath(new URL('../', import.meta.url));
const host = process.env.DANCINGAI_DEV_HOST ?? '0.0.0.0', port = Number(process.env.DANCINGAI_DEV_PORT ?? 5432);
const publicHost = ['0.0.0.0', '::'].includes(host)
  ? Object.values(networkInterfaces()).flat().find(address => address?.family === 'IPv4' && !address.internal && isPrivateNetworkOrigin(`http://${address.address}`))?.address ?? '127.0.0.1'
  : host;
const publicOrigin = process.env.DANCINGAI_DEV_ORIGIN ?? `http://${publicHost.includes(':') ? `[${publicHost}]` : publicHost}:${port}`;
export default defineConfig(({mode}) => ({
  // Each running listener owns its optimizer output; concurrent previews must
  // not replace the dependency hashes of this source-backed Workbench.
  cacheDir: repository + `node_modules/.vite/playground-${port}`,
  plugins: [dancingAI({
    service: {workbenchDevelopment: {html: '../workbench/product.html', entry: '../workbench/src/main-product.tsx'}, publicOrigin, projectId: 'dancingai-development', name: 'DancingAI Development', dataDirectory: process.env.DANCINGAI_PLAYGROUND_DATA ?? '../.local/playground/dancingai', sourceBuildToken: loadEnv(mode, repository + 'playground', 'DANCINGAI_SOURCE_BUILD_TOKEN').DANCINGAI_SOURCE_BUILD_TOKEN},
    sourceRoot: repository,
    include: ['playground/src/**/*.tsx', 'workbench/src/**/*.tsx', 'packages/page/src/**/*.tsx', 'packages/ui/src/**/*.tsx'],
    includeInBuild: true,
  }), react(), {
    name: 'dancingai-workbench-source-watch',
    configureServer(server) {
      // Workbench is served from outside the Playground root. Watch new modules
      // too, so a refresh can resolve files added after a failed import.
      server.watcher.add(repository + 'workbench/src');
    },
  }],
  resolve: {dedupe: ['react', 'react-dom'], alias: [
    {find: /^@dancingai\/inspection-page\/feedback-ui\/model$/, replacement: repository + 'packages/page/src/feedback-ui/features/current-files/experience-model.ts'},
    {find: /^@dancingai\/inspection-page\/feedback-ui\/agent-handoff$/, replacement: repository + 'packages/page/src/feedback-ui/agent-handoff.ts'},
    {find: /^@dancingai\/ui$/, replacement: repository + 'packages/ui/src/index.ts'},
    {find: /^@dancingai\/ui\/dom$/, replacement: repository + 'packages/ui/src/dom/index.ts'},
    {find: /^@dancingai\/ui\/styles$/, replacement: repository + 'packages/ui/src/styles/install.ts'},
    {find: /^@dancingai\/inspection\/overlay$/, replacement: repository + 'packages/inspection/src/overlay/index.ts'},
    {find: /^@dancingai\/inspection\/react$/, replacement: repository + 'packages/inspection/src/runtime/react/index.ts'},
    {find: /^@dancingai\/inspection-page\/react$/, replacement: repository + 'packages/page/src/react/index.tsx'},
    {find: /^@dancingai\/inspection-page\/feedback-ui$/, replacement: repository + 'packages/page/src/feedback-ui/index.ts'},
    {find: /^@dancingai\/inspection-page\/inspection-ui\/workspace\/authenticated-history$/, replacement: repository + 'packages/page/src/inspection-ui/workspace/authenticated-history/index.ts'},
    {find: /^@dancingai\/inspection-page\/screenshot-provider$/, replacement: '@dancingai/inspection-page/screenshot-provider-source'},
  ]},
  // Linked workspace ESM changes without a version change. Serve it directly;
  // prebundle its external dependencies before the first document is opened.
  optimizeDeps: {
    entries: [repository + 'playground/index.html', repository + 'workbench/src/main-product.tsx'],
    exclude: ['@dancingai/api', '@dancingai/feedback', '@dancingai/service-contract', '@dancingai/inspection-contracts',
      '@dancingai/inspection', '@dancingai/inspection-page', '@dancingai/ui', '@dancingai/cli', '@icomment/sources'],
    include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'lucide-react',
      '@dancingai/api > @orpc/client', '@dancingai/api > @orpc/client/fetch', '@dancingai/api > @orpc/contract',
      '@dancingai/api > @orpc/server', '@dancingai/api > zod', '@dancingai/ui > @radix-ui/react-tabs',
      '@dancingai/ui > @radix-ui/react-tooltip', '@dancingai/inspection-page > html2canvas-pro',
      '@dancingai/inspection-page > lucide', '@icomment/sources > dom-accessibility-api'],
  },
  server: {
    host, origin: publicOrigin, port, hmr: process.env.DANCINGAI_DEV_HMR === '1', strictPort: true,
    fs: {allow: [repository], deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/source-builds/**']},
  },
}));
