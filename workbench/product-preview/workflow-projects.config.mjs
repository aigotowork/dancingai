/** Existing example applications, isolated production outputs and explicit Runtime project identity. */
import {defineConfig} from 'vite';import react from '@vitejs/plugin-react';import {dancingAI} from '@dancingai/vite-plugin';import{fileURLToPath}from'node:url';
const kind=process.env.WORKFLOW_PROJECT??'reading',port=kind==='reading'?6241:6242,projectId='workflow-'+kind;
export default defineConfig({root:fileURLToPath(new URL('../../examples/'+(kind==='reading'?'reading-room':'react-browser')+'/',import.meta.url)),base:'./',plugins:[dancingAI({includeInBuild:true,endpoint:`http://192.168.2.178:${port}/dancingai/`,projectId}),react()],resolve:{dedupe:['react','react-dom']},build:{outDir:`/tmp/zelamo-workflow-cLfF23/${kind}-dist`,emptyOutDir:false,target:'es2022'}});
