/** Root owns the local profile's Node lifetime and browser assets; no separate package/install. */
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
for (const args of [
 ['exec', 'tsc', '-p', 'workbench/local/tsconfig.json'],
 ['exec', 'tsc', '-p', 'workbench/local/ui/tsconfig.json', '--noEmit'],
 ['exec', 'vite', 'build', 'workbench/local/ui', '--config', 'workbench/local/ui/vite.config.ts'],
]) {
 const result = spawnSync('pnpm', args, {cwd: root, stdio: 'inherit'});
 if (result.status !== 0) process.exit(result.status ?? 1);
}
