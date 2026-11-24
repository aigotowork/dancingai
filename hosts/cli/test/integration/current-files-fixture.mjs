import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const entry = fileURLToPath(new URL('../../src/cli.mjs', import.meta.url));
export const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:ICOMMENT_|DANCINGAI_|FEEDBACK_(?:ENDPOINT|TOKEN)$)/.test(key)));
export async function workspace(t) {
  const base = await mkdtemp(join(tmpdir(), 'feedback-current-cli-'));
  await mkdir(join(base, 'workspace'));
  const root = await realpath(join(base, 'workspace')); await writeFile(join(root, 'report.md'), 'Original report\n');
  t.after(() => rm(base, { recursive: true, force: true }));
  let sequence = 0;
  function run(args, { code = 0, cwd = root, env = {}, input, nodeArgs = [] } = {}) {
    const started = performance.now();
    const result = spawnSync(process.execPath, [...nodeArgs, entry, 'file', ...args], { cwd, env: { ...cleanEnv, ...env }, input, encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024 });
    const operation = args[0] === 'resource' && args[1] === 'attach' ? 'resource attach' : args[0] === 'reply' ? 'reply' : 'file CLI';
    const diagnostic = {operation, elapsedMs: Math.round(performance.now() - started),
      errorCode: typeof result.error?.code === 'string' ? result.error.code.slice(0, 64) : null,
      signal: result.signal, status: result.status, pid: result.pid ?? null,
      stdoutBytes: Buffer.byteLength(result.stdout ?? '', 'utf8'), stderrBytes: Buffer.byteLength(result.stderr ?? '', 'utf8')};
    assert.equal(result.status, code, JSON.stringify(diagnostic));
    return result.stdout.trimStart().startsWith('{') ? JSON.parse(result.stdout) : result.stdout;
  }
  async function create(path, metadata, content = 'A current opinion') {
    const input = join(base, `input-${++sequence}.json`); await writeFile(input, JSON.stringify({ metadata, content }));
    return run(['create', '--input', input, '--path', path]);
  }
  return { base, root, run, create };
}
