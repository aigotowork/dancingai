/** Check the repository Agent entry, local references and native Feedback projections without writes. */
import {readFile, readdir, stat} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {dirname, resolve} from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const check = spawnSync(process.execPath, [resolve(root, 'packages/api/scripts/generate-feedback-service.mjs'), '--check'], {cwd: root, stdio: 'inherit'});
if (check.status !== 0) process.exit(check.status ?? 1);
const bundle = spawnSync(process.execPath, [resolve(root, 'scripts/build-agent-docs.mjs'), '--check'], {cwd: root, stdio: 'inherit'});
if (bundle.status !== 0) process.exit(bundle.status ?? 1);

async function documents(directory) {
  const items = await readdir(directory, {withFileTypes: true});
  const nested = await Promise.all(items.map(item => item.isDirectory() ? documents(resolve(directory, item.name)) : Promise.resolve(/\.(md|txt)$/.test(item.name) ? [resolve(directory, item.name)] : [])));
  return nested.flat();
}
const files = [...await documents(resolve(root, 'docs')), ...['packages/page/docs/agents/global-inspection.md', 'packages/api/docs/agents/feedback-workflow.md'].map(name => resolve(root, name))];
let links = 0;
for (const file of files) {
  const content = await readFile(file, 'utf8');
  if ((content.match(/^```/gm)?.length ?? 0) % 2) throw Error(`Unbalanced code fences: ${file}`);
  for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const target = match[1];
    if (/^(?:[a-z][a-z\d+.-]*:|#)/i.test(target)) continue;
    const path = decodeURIComponent(target.split(/[?#]/, 1)[0]);
    const destination = resolve(dirname(file), path);
    if (!(await stat(destination).catch(() => undefined))?.isFile()) throw Error(`Broken documentation link: ${file} -> ${target}`);
    links++;
  }
}
console.log(`Agent documentation: ${files.length} documents, ${links} local references and Feedback generated projections are current.`);
