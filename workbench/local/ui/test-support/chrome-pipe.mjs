import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { open, appendFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

/** Owns one recorded Chrome process and its CDP pipe; opens no listener. */
export class ChromePipe extends EventEmitter {
  constructor(child, record) {
    super(); this.child = child; this.record = record; this.next = 0; this.pending = new Map(); this.buffer = ''; this.contexts = new Map();
    child.stdio[4].setEncoding('utf8');
    child.stdio[4].on('data', text => {
      this.buffer += text;
      for (let end; (end = this.buffer.indexOf('\0')) >= 0;) {
        const text = this.buffer.slice(0, end); this.buffer = this.buffer.slice(end + 1);
        if (!text) continue;
        const message = JSON.parse(text), pending = this.pending.get(message.id);
        if (pending) { this.pending.delete(message.id); clearTimeout(pending.timer); message.error ? pending.reject(new Error(JSON.stringify(message.error))) : pending.resolve(message.result); }
        else {
          if (message.method === 'Runtime.executionContextCreated' && message.params.context.auxData?.isDefault !== false) this.contexts.set(message.sessionId, message.params.context);
          if (message.method === 'Runtime.executionContextsCleared' || message.method === 'Runtime.executionContextDestroyed' && this.contexts.get(message.sessionId)?.id === message.params.executionContextId) this.contexts.delete(message.sessionId);
          this.emit('event', message);
        }
      }
    });
    this.exited = once(child, 'exit').then(async ([code, signal]) => {
      await record({ kind: 'browser-exit', pid: child.pid, code, signal });
      for (const value of this.pending.values()) { clearTimeout(value.timer); value.reject(new Error('Owned Chrome exited')); }
      this.pending.clear(); return { code, signal };
    });
  }
  static async launch({ executable, profile, evidence }) {
    const args = [`--user-data-dir=${profile}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--enable-automation', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--headless=new', '--window-size=1280,960', 'about:blank'];
    const stderr = await open(`${evidence}/chrome-stderr.log`, 'a'), stdout = await open(`${evidence}/chrome-stdout.log`, 'a');
    const child = spawn(executable, args, { stdio: ['ignore', stdout.fd, stderr.fd, 'pipe', 'pipe'], detached: true });
    const record = value => appendFile(`${evidence}/processes.jsonl`, JSON.stringify({ time: new Date().toISOString(), ...value }) + '\n');
    const instance = new ChromePipe(child, record);
    await record({ kind: 'browser-launch', pid: child.pid, ppid: process.pid, executable, args });
    await stdout.close(); await stderr.close();
    return instance;
  }
  call(method, params = {}, sessionId, timeout = 15000) {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} exceeded ${timeout} ms`)); }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
  }
  async evaluate(sessionId, expression) {
    const contextId = this.contexts.get(sessionId)?.id;
    const result = await this.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) }, sessionId, 30000);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }
  async attach(targetId) { return (await this.call('Target.attachToTarget', { targetId, flatten: true })).sessionId; }
  async replacePausedLocal(session, frame, name, value) {
    for (let index = 0; index < frame.scopeChain.length; index++) {
      const scope = frame.scopeChain[index]; if (!['local', 'block'].includes(scope.type)) continue;
      const properties = await this.call('Runtime.getProperties', { objectId: scope.object.objectId, ownProperties: true }, session);
      if (!properties.result.some(property => property.name === name)) continue;
      await this.call('Debugger.setVariableValue', { scopeNumber: index, variableName: name, newValue: { value }, callFrameId: frame.callFrameId }, session);
      return (await this.call('Debugger.evaluateOnCallFrame', { callFrameId: frame.callFrameId, expression: name, returnByValue: true }, session)).result.value;
    }
    throw new Error(`No exact paused local named ${name}`);
  }
  async target(predicate) {
    const end = Date.now() + 15000;
    do {
      const target = (await this.call('Target.getTargets')).targetInfos.find(predicate);
      if (target) return target;
      await delay(50);
    } while (Date.now() < end);
    throw new Error('Owned Chrome target did not become ready');
  }
  async close() {
    if (this.child.exitCode !== null || this.child.signalCode !== null) return this.exited;
    await this.call('Browser.close', {}, undefined, 5000).catch(() => {});
    const done = await Promise.race([this.exited, delay(5000).then(() => null)]);
    if (done) return done;
    this.child.kill('SIGTERM');
    const terminated = await Promise.race([this.exited, delay(3000).then(() => null)]);
    if (terminated) return terminated;
    this.child.kill('SIGKILL'); return this.exited;
  }
}

export async function observeExit(pid, timeout = 5000) {
  const end = Date.now() + timeout;
  do {
    try { process.kill(pid, 0); } catch (error) { if (error.code === 'ESRCH') return true; throw error; }
    await delay(50);
  } while (Date.now() < end);
  return false;
}
