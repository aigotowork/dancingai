/** Isolated product candidate with its own native service and original prototype presentation. */
import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import react from '@vitejs/plugin-react';
import {dancingAI} from '@dancingai/vite-plugin';
const port=Number(process.env.WORKBENCH_PRODUCT_PORT??6215),origin=process.env.DANCINGAI_PUBLIC_ORIGIN??`http://192.168.2.178:${port}`;
export default defineConfig({root:fileURLToPath(new URL('.',import.meta.url)),base:'./',plugins:[dancingAI({includeInBuild:true,service:{publicOrigin:origin,dataDirectory:process.env.WORKBENCH_PRODUCT_DATA??'/tmp/dancingai-workbench-product-6215',projectId:process.env.WORKBENCH_PRODUCT_PROJECT??'workbench-product',name:'Workbench 新UI候选'}}),react()],resolve:{dedupe:['react','react-dom']},server:{host:'0.0.0.0',port,strictPort:true},preview:{host:'0.0.0.0',port,strictPort:true},build:{target:'es2022',outDir:process.env.WORKBENCH_PRODUCT_OUT??'/tmp/zelamo-workbench-product-candidate',emptyOutDir:false,rollupOptions:{input:{product:fileURLToPath(new URL('product.html',import.meta.url)),showcase:fileURLToPath(new URL('showcase.html',import.meta.url))}}}});
