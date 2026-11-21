import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
// Deliberately no DancingAI Vite plugin or service configuration.
export default defineConfig({plugins:[react()],server:{host:process.env.EXAMPLE_HOST??'127.0.0.1',port:5439,strictPort:true},resolve:{dedupe:['react','react-dom']}});
