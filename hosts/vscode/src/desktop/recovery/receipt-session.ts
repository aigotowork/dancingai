/** @aiPurpose Own a finite read-only receipt process; no historical project Client or writable provider is acquired. */
import {fork, type ChildProcess} from 'node:child_process';
import {desktopProcessEnvironment} from '../runtime-policy.js';

export class ReceiptSession {
  private stopped = false;
  private readonly children = new Map<ChildProcess, Promise<void>>();
  read(executable: string, input: {digest: string; copy: string} & ({plan: string} | {queue: string; reference: string})): Promise<unknown> {
    if (this.stopped) return Promise.reject(new Error('原回执读取已关闭。'));
    const child = fork(new URL('./receipt-child.js', import.meta.url), [], {execPath: executable, execArgv: [], env: desktopProcessEnvironment(), stdio: ['ignore', 'ignore', 'pipe', 'ipc'], serialization: 'json'});
    const exited = new Promise<void>(resolve => {
      child.once('exit', () => {this.children.delete(child); resolve();});
      child.once('error', () => {if (!child.pid) {this.children.delete(child); resolve();}});
    });
    this.children.set(child, exited);
    return new Promise((resolve, reject) => {
      let settled = false, observed: unknown, error: Error | undefined;
      const timer = setTimeout(() => {error = new Error('原回执读取超时；执行结果仍未知。'); child.kill('SIGKILL');}, 22_000);
      child.stderr?.resume();
      child.once('message', value => {observed = value;});
      child.once('error', value => {error = value; if (!child.pid) {clearTimeout(timer); this.children.delete(child); reject(value);}});
      child.once('exit', (code, signal) => {
        if (settled) return; settled = true; clearTimeout(timer);
        if (error || code !== 0 || signal || observed === undefined) reject(error ?? new Error('原回执读取进程未返回完整结果。'));
        else resolve(observed);
      });
      child.send(input, value => {if (value) {error = value; child.kill('SIGKILL');}});
    });
  }
  async close(): Promise<void> {
    this.stopped = true;
    for (const child of this.children.keys()) child.kill('SIGTERM');
    await Promise.all(this.children.values());
  }
}
