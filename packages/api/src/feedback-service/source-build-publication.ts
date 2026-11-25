/** @aiPurpose Publish a Vite build's private maps without deploying source text or collecting maps in the browser. */
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {dirname, isAbsolute, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {sourceBuildPublicationSchema, sourceBuildReceiptSchema, sourcePublicationPath, type SourceBuildPublication} from './source-position.js';

export async function collectSourceBuild({projectId, buildId, commit, output, sourceRoot, assetsBase, sourcePaths = 'map-relative'}: {projectId: string; buildId: string; commit?: string | undefined; output: string; sourceRoot: string; assetsBase: string; sourcePaths?: string | undefined}) {
  const root = resolve(sourceRoot), dist = resolve(output), base = new URL(assetsBase);
  if (!base.pathname.endsWith('/') || base.search || base.hash) throw new TypeError('assetsBase must be the deployed output directory URL ending in /');
  if (!['map-relative', 'project-relative'].includes(sourcePaths)) throw new TypeError('Unknown source path mode');
  const scripts = [];
  for (const entry of (await readdir(dist, {recursive: true, withFileTypes: true})).filter(item => item.isFile() && /\.[cm]?js\.map$/.test(item.name))) {
    const filename = resolve(entry.parentPath, entry.name), js = filename.slice(0, -4);
    const map = JSON.parse(await readFile(filename, 'utf8'));
    if (map.version !== 3 || !Array.isArray(map.sources) || map.sections) throw new Error(`Expected a regular Vite v3 map: ${entry.name}`);
    const sources = map.sources.map((value: unknown) => projectSourcePath(value, map.sourceRoot, filename, root, sourcePaths));
    if (!sources.some(Boolean)) continue;
    const asset = relative(dist, js).split(sep).map(encodeURIComponent).join('/');
    const sha256 = createHash('sha256').update(await readFile(js)).digest('hex');
    scripts.push({url: new URL(asset, base).href, sha256, map: {version: 3, sources, names: map.names ?? [], mappings: map.mappings}});
  }
  return sourceBuildPublicationSchema.parse({projectId, buildId, ...(commit ? {commit} : {}), scripts});
}

function projectSourcePath(source: unknown, sourceRoot: string | undefined, mapFile: string, projectRoot: string, sourcePaths: string) {
  if (typeof source !== 'string' || source.includes('\0')) return null;
  try {
    if (sourcePaths === 'project-relative' && source.startsWith('external/')) return null;
    const mapDirectory = pathToFileURL((sourcePaths === 'project-relative' ? projectRoot : dirname(mapFile)) + sep);
    const root = sourceRoot ? new URL(sourceRoot.replace(/\/?$/, '/'), mapDirectory) : mapDirectory;
    const url = new URL(source, root);
    if (url.protocol !== 'file:' || url.search || url.hash) return null;
    const path = relative(projectRoot, fileURLToPath(url));
    if (!path || path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path) || path.split(sep).includes('node_modules')) return null;
    return path.split(sep).join('/');
  } catch {return null;}
}

export async function publishSourceBuild({endpoint, token, publication}: {endpoint: string; token: string | undefined; publication: SourceBuildPublication}) {
  const base = new URL(endpoint);
  if (!base.pathname.endsWith('/') || base.search || base.hash || base.username || base.password) throw new TypeError('Use the exact service endpoint ending in /');
  if (!token) throw new Error('Set DANCINGAI_TOKEN to the project manage credential in CI');
  const response = await fetch(new URL(sourcePublicationPath, base), {method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45_000),
    headers: {'content-type': 'application/json', authorization: `Bearer ${token}`}, body: JSON.stringify(publication)});
  if (!response.ok) throw new Error(`Source build publication refused (HTTP ${response.status})`);
  const receipt = sourceBuildReceiptSchema.parse(await response.json());
  if (receipt.projectId !== publication.projectId || receipt.buildId !== publication.buildId || receipt.scripts !== publication.scripts.length) throw new Error('Source build receipt identity changed');
  return receipt;
}
