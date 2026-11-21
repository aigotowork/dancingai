/** Disposable acceptance wrapper: only picker/dialog answers are substituted; the original extension and all data/process/editor APIs run. */
const vscode = require('vscode');
const fs = require('node:fs');
const cp = require('node:child_process');
const Module = require('node:module');
const { syncBuiltinESMExports } = require('node:module');
let terminal, host;
exports.activate = async context => {
  const ui = { picks: [], dialogs: [], seams: [], messages: [] };
  const resources = { hostPid: process.pid, children: [], cli: [] };
  const persist = () => fs.writeFileSync(process.env.ICOMMENT_FILE_RESOURCES, JSON.stringify(resources, null, 2));
  persist();
  const originalFork = cp.fork;
  cp.fork = function(entry, args, options) {
    const owned = String(entry).endsWith('/file-feedback/child.js');
    const child = originalFork.call(this, entry, args, owned ? { ...options, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] } : options);
    if (owned) {
      const record = { pid: child.pid, entry: String(entry), exited: false }; resources.children.push(record); persist();
      child.stdout.on('data', bytes => { record.stdout = (record.stdout ?? '') + bytes; persist(); });
      child.stderr.on('data', bytes => { record.stderr = (record.stderr ?? '') + bytes; persist(); });
      child.once('exit', (code, signal) => { Object.assign(record, { exited: true, code, signal }); persist(); });
    }
    return child;
  };
  syncBuiltinESMExports();
  const cache = new WeakMap();
  function observe(object, path = 'vscode') {
    if (cache.has(object)) return cache.get(object);
    const result = new Proxy({}, { get(_target, key) {
      const value = object[key], name = `${path}.${String(key)}`;
      if (['window', 'workspace', 'commands'].includes(key)) return observe(value, name);
      if (name === 'vscode.window.showQuickPick') return async (choices, options) => {
        ui.seams.push({ kind: 'QuickPick', title: options?.title });
        if (!ui.picks.length) throw new Error(`Unscripted picker: ${options?.title}`);
        return ui.picks.shift()(await choices);
      };
      if (name === 'vscode.window.showOpenDialog') return async options => {
        ui.seams.push({ kind: 'OpenDialog', title: options?.title });
        if (!ui.dialogs.length) throw new Error(`Unscripted dialog: ${options?.title}`);
        return ui.dialogs.shift();
      };
      if (/^vscode.window.show(Information|Warning|Error)Message$/.test(name)) return async message => { ui.messages.push({ kind: key, message }); };
      return typeof value === 'function' && !/^[A-Z]/.test(String(key)) ? value.bind(object) : value;
    } }); cache.set(object, result); return result;
  }
  const load = Module._load;
  try { Module._load = function(name, ...args) { return name === 'vscode' ? observe(vscode) : load.call(this, name, ...args); }; terminal = require(process.env.ICOMMENT_FILE_EXTENSION); }
  finally { Module._load = load; }
  host = await terminal.activate(context);
  return { ui, resources, close: host.close, recordCli: entry => { resources.cli.push(entry); persist(); } };
};
exports.deactivate = async () => { if (terminal) await terminal.deactivate(); };
