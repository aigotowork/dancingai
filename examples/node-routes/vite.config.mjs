/** @aiPurpose Instrument frontend assets; this application's existing Node listener owns its service. */
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {dancingAI} from '@dancingai/vite-plugin';
export default defineConfig({plugins:[dancingAI({endpoint:'/dancingai/',includeInBuild:true}),react()],resolve:{dedupe:['react','react-dom']}});
