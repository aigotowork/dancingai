import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {objectSources} from '@dancingai/vite-plugin';

export default defineConfig({
  plugins: [objectSources({reactComponents: true, includeInBuild: true}), react()],
  resolve: {dedupe: ['react', 'react-dom']},
  server: {hmr: false},
});
