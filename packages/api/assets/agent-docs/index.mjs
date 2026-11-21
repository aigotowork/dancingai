/** Load only packaged documentation; no runtime dependency on the source checkout. */
import {readFile} from 'node:fs/promises';
export async function readAgentDocumentation() {
  const manifest = JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8'));
  if (manifest.format !== 'dancingai.agent-docs/v1' || !Array.isArray(manifest.files)) throw Error('Invalid packaged Agent documentation');
  return new Map(manifest.files.map(file => {
    if (!/^(?:llms\.txt|docs\/[A-Za-z0-9_./-]+\.(?:md|json))$/.test(file.path) || file.path.split('/').some(part => part === '.' || part === '..') || typeof file.body !== 'string') throw Error('Invalid Agent documentation entry');
    return [file.path, {contentType: file.contentType, body: Buffer.from(file.body)}];
  }));
}
