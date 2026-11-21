/** Isolated real service, WebSocket Runtime and instrumented application. */
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {dancingAI} from '@dancingai/vite-plugin';
import {fileURLToPath} from 'node:url';
const repository = process.env.DANCINGAI_AGENT_TEST_WORKSPACE;
const sourceRoot = fileURLToPath(new URL('./', import.meta.url));
const port = Number(process.env.DANCINGAI_AGENT_TEST_PORT);
if (!port || !process.env.DANCINGAI_AGENT_TEST_DATA) throw Error('Agent fixture requires its owned port and data directory');
export default defineConfig({
  plugins: [dancingAI({service: {publicOrigin: `http://127.0.0.1:${port}`, projectId: 'agent-exploration', name: 'Agent exploration', dataDirectory: process.env.DANCINGAI_AGENT_TEST_DATA}, sourceRoot, include: ['**/*.tsx'], exclude: ['**/node_modules/**'], adapterContextEntry: '/adapter-context.ts'}), react()],
  cacheDir: process.env.DANCINGAI_AGENT_TEST_DATA + '/vite-cache',
  resolve: {dedupe: ['react', 'react-dom']},
  optimizeDeps: {exclude: ['@dancingai/inspection-page']},
  server: {host: '127.0.0.1', port, strictPort: true, fs: {allow: [repository, sourceRoot]}},
});
