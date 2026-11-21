import {createServer} from 'vite';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('.', import.meta.url));
const artifact = process.env.DANCINGAI_BROWSER_ARTIFACT ?? fileURLToPath(new URL('../../packages/page/dist/browser/dancingai.global.js', import.meta.url));
for (const port of [5446,5447]) {
  const server = await createServer({plugins:[{name:'dancingai-browser-artifact',configureServer(server){server.middlewares.use('/dancingai.js', async (_request,response) => {try {response.setHeader('Content-Type','text/javascript');response.end(await readFile(artifact));}catch{response.statusCode=503;response.end('Browser artifact unavailable');}});}}],configFile:false, root, cacheDir:`/tmp/dancingai-iframe-vite-${port}`, server:{host:'0.0.0.0',port,strictPort:true},resolve:{dedupe:['react','react-dom']}});
  await server.listen(); console.log(`iframe example: http://127.0.0.1:${port}`);
}
