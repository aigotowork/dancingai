import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {fileURLToPath} from 'node:url';
export default defineConfig({plugins:[react()],resolve:{dedupe:['react','react-dom'],alias:[{find:'@dancingai/inspection/canvas',replacement:fileURLToPath(new URL('../../packages/inspection/src/runtime/canvas/index.ts',import.meta.url))}]},server:{host:'0.0.0.0',port:5462,strictPort:true}});
