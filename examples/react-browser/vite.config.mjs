import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(async () => {
  // Keep the default example uninstrumented, with a selectable source-only recipe.
  const plugins = [];
  if (process.env.EXAMPLE_OBJECT_SOURCES === '1') {
    const {objectSources} = await import('@dancingai/vite-plugin/object-sources');
    plugins.push(objectSources({reactComponents:true, htmlElements:true}));
  }
  return {plugins:[...plugins, react()], server:{host:process.env.EXAMPLE_HOST ?? '127.0.0.1',
    port:5439, strictPort:true}, resolve:{dedupe:['react','react-dom']}};
});
