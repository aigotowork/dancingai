/** @aiPurpose Use the component integration and mount the complete service on Reading Room's own listener. */
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {dancingAI} from '@dancingai/vite-plugin';

const buildId = process.env.DANCINGAI_EXAMPLE_BUILD_ID;
const endpoint = process.env.DANCINGAI_EXAMPLE_ENDPOINT;
if (Boolean(buildId) !== Boolean(endpoint)) throw new Error('Set both DANCINGAI_EXAMPLE_BUILD_ID and DANCINGAI_EXAMPLE_ENDPOINT for a hosted release.');
export default defineConfig({
  plugins: [
    ...(!buildId ? [dancingAI({service: {projectId: 'reading-room', name: 'Reading Room', dataDirectory: process.env.DANCINGAI_EXAMPLE_DATA ?? '../.local/reading-room/dancingai'}, includeInBuild: true})] : []),
    react(),
  ],
  ...(buildId ? {build: {sourcemap: 'hidden'}} : {}),
  define: {'__DANCINGAI_RELEASE__': JSON.stringify(buildId ? {endpoint, sourceBuild: {projectId: 'reading-room', buildId}} : null)},
  optimizeDeps: {exclude: ['@dancingai/inspection-page']},
  server: {host: process.env.DANCINGAI_DEV_HOST ?? '127.0.0.1', port: Number(process.env.EXAMPLE_READING_PORT ?? 5432), strictPort: true},
  resolve: {dedupe: ['react', 'react-dom']},
});
