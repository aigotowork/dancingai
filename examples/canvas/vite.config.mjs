import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {objectSources} from '@dancingai/vite-plugin';
import {fileURLToPath} from 'node:url';

// Develop the public component from source; source-marker instrumentation needs no Runtime service.
export default defineConfig({plugins: [objectSources({sourceRoot:'../..'}),react()], resolve: {dedupe: ['react', 'react-dom'], alias: [
  {find: '@dancingai/inspection-page/react', replacement: fileURLToPath(new URL('../../packages/page/src/react/index.tsx', import.meta.url))},
  {find: '@dancingai/inspection/canvas', replacement: fileURLToPath(new URL('../../packages/inspection/src/runtime/canvas/index.ts', import.meta.url))},
]}, server: {host: process.env.EXAMPLE_HOST ?? '127.0.0.1', port: 5460, strictPort: true}});
