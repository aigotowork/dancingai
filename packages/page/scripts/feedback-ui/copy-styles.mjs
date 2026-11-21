/** @aiPurpose Copy only active presentation resources and remove retired generated features from development builds. */
import { readdir, mkdir, copyFile, rm } from 'node:fs/promises';
import { join, dirname } from 'node:path';
async function copy(directory) {
  for (const entry of await readdir(join('src', directory), { withFileTypes: true })) {
    const relative = join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== '.archive') await copy(relative);
    else if (entry.name.endsWith('.css')) { await mkdir(dirname(join('dist', relative)), { recursive: true }); await copyFile(join('src', relative), join('dist', relative)); }
  }
}
for (const feature of ['annotations', 'discussion', 'reviews', 'packets', 'resources', 'verification']) await rm(join('dist', 'features', feature), {recursive: true, force: true});
for (const name of ['testing.js', 'testing.d.ts']) await rm(join('dist', name), {force: true});
for (const root of ['design-system', 'query', 'features/current-files', 'features/history-reading']) await copy(root);
