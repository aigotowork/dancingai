import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import react from '@vitejs/plugin-react';
import {objectSources} from '@dancingai/vite-plugin';
export default defineConfig({plugins:[objectSources({sourceRoot:'../..',includeInBuild:true}),react()],resolve:{dedupe:['react','react-dom'],alias:[{find:'@dancingai/inspection-page/react',replacement:fileURLToPath(new URL('../../packages/page/src/react/index.tsx',import.meta.url))},{find:'@dancingai/inspection-page/client',replacement:fileURLToPath(new URL('../../packages/page/src/client/index.ts',import.meta.url))}]},server:{host:'0.0.0.0',port:5463,strictPort:true,hmr:false,watch:{usePolling:true,interval:1000}}});
