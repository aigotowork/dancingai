/** Current API scenarios; old write-runtime cases remain exact historical files pending owner archive. */
import {readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const historical = new Set(['application.test.mjs','browser.test.mjs','page-review.test.mjs','screenshot-retention.test.mjs','retained-marker-history.test.mjs','project-comments-admission.test.mjs','project-comments.test.mjs']);
const tests=(await readdir(new URL('../test/',import.meta.url))).filter(name=>name.endsWith('.test.mjs')&&!historical.has(name)).sort().map(name=>new URL('../test/'+name,import.meta.url).pathname);
tests.push(new URL('../test/sdk/connection.test.mjs', import.meta.url).pathname);
const result=spawnSync(process.execPath,['--test',...tests],{stdio:'inherit'});process.exitCode=result.status??1;
