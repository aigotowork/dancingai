/** Isolated display-only host; it never mounts service admission or proxies a live API. */
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({plugins:[react()],resolve:{dedupe:['react','react-dom']},server:{host:'0.0.0.0',port:6210,strictPort:true},build:{outDir:'build',target:'es2022'}});
