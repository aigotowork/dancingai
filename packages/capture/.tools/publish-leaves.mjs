/** Publishes explicitly named stable Sources leaves while verifying that every other parent output stays unchanged. */
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const base = fileURLToPath(new URL('../', import.meta.url));
const relativeFiles = [...new Set(process.argv.slice(2))];
if (!relativeFiles.length || relativeFiles.some(file =>
  !/^(?:src|cli\/src|browser\/src|web-sdk\/src|vscode\/src)\/.+\.ts$/.test(file) ||
  file.endsWith('.d.ts') || file.split('/').includes('..'))) {
  throw new Error('Pass explicit module-relative .ts source leaves, for example web-sdk/src/identity.ts.');
}
const files = relativeFiles.map(file => path.resolve(base, file));
if (files.some(file => !fs.realpathSync(file).startsWith(base))) throw new Error('A source resolved outside Sources.');
const allowed = new Set(relativeFiles.flatMap(file => ['.js', '.d.ts'].map(extension =>
  path.resolve(base, 'dist', file.replace(/\.ts$/, extension)))));
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function snapshot(directory, result = {}) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) snapshot(file, result);
    else if (!allowed.has(file)) result[path.relative(base, file)] = hash(file);
  }
  return result;
}

const before = snapshot(path.join(base, 'dist'));
const sourceHashes = files.map(hash);
const configPath = path.join(base, 'tsconfig.json');
const config = ts.readConfigFile(configPath, ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
// Keep public self-reference declarations as inputs; emitted paths exist only in memory.
const emitRoot = path.join(base, `.publish-leaves-${process.pid}`);
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, base, { paths: {}, outDir: emitRoot }, configPath);
const program = ts.createProgram(files, parsed.options);
const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
if (diagnostics.length) {
  console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: file => file, getCurrentDirectory: () => process.cwd(), getNewLine: () => '\n'
  }));
  process.exit(1);
}

const writes = [];
for (const file of files) {
  const source = program.getSourceFile(file);
  if (!source) throw new Error('An explicitly named source was not loaded.');
  const emitted = program.emit(source, (output, content) => {
    const target = path.resolve(base, 'dist', path.relative(emitRoot, path.resolve(output)));
    if (!allowed.has(target)) throw new Error('Emit escaped the explicitly named output interval.');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    writes.push(path.relative(base, target));
  });
  if (emitted.emitSkipped || emitted.diagnostics.length) throw new Error('Targeted emit failed.');
}
const sourceStable = files.every((file, index) => hash(file) === sourceHashes[index]);
const otherOutputsUnchanged = JSON.stringify(before) === JSON.stringify(snapshot(path.join(base, 'dist')));
console.log(JSON.stringify({ writes, sourceStable, otherOutputsUnchanged, preservedFiles: Object.keys(before).length }));
if (!sourceStable || !otherOutputsUnchanged || writes.length !== allowed.size) process.exit(1);
