/** @aiPurpose Preload finite regular UI assets before acquiring any current or historical service. */
import {lstat, readdir, readFile, realpath} from 'node:fs/promises';
import {isAbsolute, join} from 'node:path';
export async function loadFocusedAssets(directory: string) {
  if (!isAbsolute(directory)) throw new TypeError('UI directory must be absolute.');
  const root = await realpath(directory), assets = new Map<string, {contentType: string; body: Uint8Array}>();
  const types: Record<string, string> = {html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', woff2: 'font/woff2'};
  let total = 0, count = 0;
  async function visit(path: string, prefix: string) {
    for (const entry of await readdir(path, {withFileTypes: true})) {
      if (++count > 512 || entry.isSymbolicLink()) throw new Error('UI contains too many files or symbolic links.');
      const next = join(path, entry.name), route = prefix + '/' + entry.name;
      if (entry.isDirectory()) {await visit(next, route); continue;}
      const info = await lstat(next); total += info.size;
      if (!info.isFile() || info.size > 8 * 1024 * 1024 || total > 32 * 1024 * 1024) throw new Error('UI asset exceeds its finite file budget.');
      const contentType = types[entry.name.split('.').pop() ?? ''];
      if (contentType) assets.set(route, {contentType, body: await readFile(next)});
    }
  }
  await visit(root, ''); if (!assets.has('/index.html')) throw new Error('Built UI index.html is required.');
  return assets;
}
