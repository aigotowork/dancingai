/** Full-workbench controlled display host, isolated from all running service instances. */
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({plugins:[react()],resolve:{dedupe:['react','react-dom']},server:{host:'0.0.0.0',port:6267,hmr:false,strictPort:true},build:{outDir:'build',target:'es2022'}});
