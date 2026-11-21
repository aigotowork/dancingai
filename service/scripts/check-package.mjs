/** Verify the production lock, native ABI and version-matched public assets. */
import assert from 'node:assert/strict';
import {readFile, access} from 'node:fs/promises';
import {join} from 'node:path';
import Database from 'better-sqlite3';
import {bundledWorkbenchDirectory} from '@dancingai/api/workbench/assets';
import {createHostedApi} from '@dancingai/api/hosted';
const manifest=JSON.parse(await readFile('package.json','utf8'));
const lock=JSON.parse(await readFile('package-lock.json','utf8'));
assert.equal(manifest.overrides['better-sqlite3'],'13.0.3');
assert.equal(lock.packages['node_modules/better-sqlite3'].version,'13.0.3');
assert.deepEqual(lock.packages[''].dependencies,manifest.dependencies);
assert.equal(typeof createHostedApi,'function');
await access(join(bundledWorkbenchDirectory(),'index.html'));
const db = new Database(':memory:');
assert.equal(db.prepare('select 1 as value').get().value,1); db.close();
console.log('Production public closure, SQLite13 ABI and Workbench assets passed.');
