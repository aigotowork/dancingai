/** Snapshot actual consumer artifacts; source/build equivalence is established by the build receipt. */
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

export const contextPackage = new URL('../../../../capabilities/xschema/', import.meta.url);
export async function readingCodeIdentity() {
  const trees = {contextSource: new URL('src/', contextPackage), contextBuild: new URL('dist/', contextPackage),
    feedback: new URL('./', import.meta.resolve('@dancingai/feedback/node')), editor: new URL('../../dist/file-feedback/', import.meta.url)};
  const hash = bytes => createHash('sha256').update(bytes).digest('hex'), result = {};
  for (const [name, root] of Object.entries(trees)) {
    const entries = await readdir(root, {recursive: true, withFileTypes: true}), files = {};
    for (const entry of entries.filter(item => item.isFile()).sort((a, b) => (a.parentPath + '/' + a.name).localeCompare(b.parentPath + '/' + b.name))) {
      const path = join(entry.parentPath, entry.name), relative = path.slice(root.pathname.length);
      files[relative] = hash(await readFile(path));
    }
    result[name] = {sha256: hash(JSON.stringify(files)), files};
  }
  return result;
}
