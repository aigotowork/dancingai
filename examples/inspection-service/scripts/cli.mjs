/** Invoke the installed public executable from its canonical path, preserving caller argv and cwd. */
import {realpath} from 'node:fs/promises';
import {spawn} from 'node:child_process';
const executable = await realpath(new URL('../node_modules/.bin/dancingai', import.meta.url));
const child = spawn(process.execPath, [executable, ...process.argv.slice(2)], {stdio: 'inherit'});
const interrupt = () => child.kill('SIGINT');
const terminate = () => child.kill('SIGTERM');
process.once('SIGINT', interrupt);
process.once('SIGTERM', terminate);
child.once('error', error => {console.error(error); process.exitCode = 1;});
child.once('exit', (code, signal) => {process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', terminate); process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1);});
