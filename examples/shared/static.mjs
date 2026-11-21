/** @aiPurpose Serve exact example build paths with correct MIME; unknown chunks never receive the document fallback. */
import {readFile} from 'node:fs/promises';
import {resolve, sep, extname} from 'node:path';
export function staticFiles(directory) {
  const root=resolve(directory), types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};
  return async (request,response) => {
    const path=new URL(request.url,'http://localhost').pathname;
    let decoded;try {decoded=decodeURIComponent(path);}catch {response.writeHead(400).end();return;}
    const file=resolve(root,'.'+(decoded==='/'?'/index.html':decoded));
    if (!file.startsWith(root+sep)||decoded.includes('\\')||decoded.includes('\0')) {response.writeHead(404).end();return;}
    try {const bytes=await readFile(file);response.writeHead(200,{'content-type':types[extname(file)]??'application/octet-stream'}).end(bytes);}
    catch(error) {if(!['ENOENT','EISDIR','ENOTDIR'].includes(error.code))throw error;response.writeHead(404).end();}
  };
}
