/** @aiPurpose Connect a separately hosted frontend to an explicit independent service endpoint. */
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {dancingAI} from '@dancingai/vite-plugin';
const host=process.env.EXAMPLE_HOST??'127.0.0.1';
export default defineConfig({plugins:[dancingAI({endpoint:process.env.DANCINGAI_ENDPOINT??`http://${host}:8834/dancingai/`,includeInBuild:true}),react()],server:{host,port:5434,strictPort:true},resolve:{dedupe:['react','react-dom']}});
