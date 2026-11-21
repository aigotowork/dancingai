import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute = promisify(execFile);
test('current and recovery public leaves import with old runtime/journal/host writers forbidden', async () => {
  const result = await execute(process.execPath, ['--loader', new URL('./forbid-writers.mjs',import.meta.url).href, '--input-type=module', '--eval', "await import('@dancingai/editor/current'); await import('@dancingai/editor/recovery'); console.log('isolated')"], {cwd:new URL('../..',import.meta.url)});
  assert.match(result.stdout,/isolated/);
});
