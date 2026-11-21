/** Publishes Browser output with a loadable closure of its accepted public dependencies. */
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';
import {isBuiltin} from 'node:module';
import {build} from 'esbuild';

const base = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(base, 'dist/browser');
const { values, positionals: requested } = parseArgs({
  options: { entry: { type: 'string' }, help: { type: 'boolean' } }, allowPositionals: true,
});
if (values.help) {
  console.log('Usage: node .tools/build-browser.mjs [--entry SOURCE] [OUTPUT ...]\nNo operands: publish changed files in the complete Browser closure.\n--entry SOURCE: compile one browser-relative src/ .ts entry and its imports; requires an explicit OUTPUT allowlist.\nOUTPUT: explicit dist/browser-relative .js/.d.ts allowlist; reject other changes before writing.\nExample: node .tools/build-browser.mjs src/resolve.js src/resolve.d.ts\nPublication scope is an invocation operand; no ENV/config fallback.');
  process.exit(0);
}
if (requested.some(file => !/^(?:(?:src|public)\/[\w./-]+\.(?:js|d\.ts))$/.test(file) || file.split('/').includes('..'))) {
  throw new Error('Pass explicit dist/browser-relative output files, or --help.');
}
if (values.entry !== undefined && (!requested.length || !/^(?:src)\/[\w./-]+\.ts$/.test(values.entry) || values.entry.split('/').includes('..'))) {
  throw new Error('--entry requires one browser-relative src/ .ts file and an explicit output allowlist.');
}
const allowed = new Set(requested.map(file => path.join(output, file)));
const hash = value => createHash('sha256').update(value).digest('hex');
const within = (root, file) => file.startsWith(root + path.sep);
const inputs = new Map();
const artifacts = new Map();
const queue = [];

function readStable(file) {
  const content = fs.readFileSync(file, 'utf8');
  inputs.set(file, hash(content));
  return content;
}

function unrelatedOutput(directory = path.join(base, 'dist'), result = {}) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(directory, entry.name);
    if (file === output) continue;
    if (entry.isDirectory()) unrelatedOutput(file, result);
    else result[path.relative(base, file)] = hash(fs.readFileSync(file));
  }
  return result;
}

const before = unrelatedOutput();
const configPath = path.join(base, 'tsconfig.browser.json');
const config = ts.readConfigFile(configPath, ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, base, {}, configPath);
const roots = values.entry ? [path.join(base, 'browser', values.entry)] : parsed.fileNames;
if (roots.some(file => !parsed.fileNames.includes(file))) throw new Error('The selected entry is outside the Browser TypeScript configuration.');
const host = ts.createCompilerHost(parsed.options);
const readFile = host.readFile.bind(host);
host.readFile = file => within(path.join(base, 'browser'), path.resolve(file)) && fs.existsSync(file) ? readStable(file) : readFile(file);
const program = ts.createProgram(roots, parsed.options, host);
const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
if (diagnostics.length) {
  console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: file => file, getCurrentDirectory: () => process.cwd(), getNewLine: () => '\n',
  }));
  process.exit(1);
}

const emitted = program.emit(undefined, (file, content) => {
  file = path.resolve(file);
  if (!within(output, file)) throw new Error('Browser emit escaped its output interval.');
  artifacts.set(file, content);
  if (file.endsWith('.js')) queue.push({ file, origin: file, published: false });
});
if (emitted.emitSkipped || emitted.diagnostics.length) throw new Error('Browser emit failed.');

const publicEntries = new Map([
  ['@dancingai/feedback/history-model', 'core'],
  ['@dancingai/feedback/clients', 'clients'],
  ['../src/index.js', 'sources'],
  ['../web-sdk/src/index.js', 'web-sdk'],
  ['../delivery/index.js', 'delivery'],
  ['@dancingai/inspection-contracts/context', 'inspection-context'],
].map(([specifier, name]) => {
  const entry = fileURLToPath(import.meta.resolve(specifier));
  return [specifier, { entry, root: path.dirname(entry), target: path.join(output, 'public', name) }];
}));

// Declared third-party packages resolve through this package's normal runtime
// dependencies. Keep their original modules and licenses with their npm owner.
const runtimeDependencies = new Set(['dom-accessibility-api', 'zod', '@orpc/contract', '@orpc/server']);
const manifest = JSON.parse(readStable(path.join(base, 'package.json')));
for (const name of runtimeDependencies) {
  if (!manifest.dependencies?.[name]) throw new Error(`Missing declared Browser dependency: ${name}`);
  import.meta.resolve(name);
}

// Context's public schemas/caller retain these bare imports. Resolve their actual
// installed browser graph before accepting them; platform adapters and Node APIs stay forbidden.
const runtimeClosure = await build({
  absWorkingDir: base,
  stdin: {contents: [...runtimeDependencies].map((name, index) => `export * as runtime${index} from ${JSON.stringify(name)};`).join('\n'), resolveDir: base},
  bundle: true, write: false, platform: 'browser', format: 'esm', target: 'es2022',
  treeShaking: false, metafile: true, logLevel: 'silent',
  plugins: [{name: 'browser-runtime-boundary', setup(builder) {
    builder.onResolve({filter: /.*/}, args => {
      if (isBuiltin(args.path) || /^(?:node:|vscode(?:\/|$)|electron(?:\/|$))/.test(args.path) ||
          /^@orpc\/server\/(?:node|fastify|aws-lambda|ws|bun-ws)(?:\/|$)/.test(args.path)) {
        return {errors: [{text: `Node or privileged host dependency in Browser runtime: ${args.path}`} ]};
      }
      return undefined;
    });
  }}],
});
if (runtimeClosure.warnings.length || Object.values(runtimeClosure.metafile.outputs).some(file => file.imports.some(entry => entry.external))) {
  throw new Error('Browser npm runtime dependency closure must resolve completely without unsupported imports.');
}

function includePublished(origin) {
  origin = fs.realpathSync(origin);
  const owner = [...publicEntries.values()].find(candidate => within(candidate.root, origin));
  if (!owner || path.extname(origin) !== '.js') throw new Error('Public runtime dependency escaped its published JS closure.');
  const file = path.join(owner.target, path.relative(owner.root, origin));
  if (!artifacts.has(file)) {
    artifacts.set(file, readStable(origin));
    queue.push({ file, origin, published: true });
  }
  return file;
}

// Rewrite parsed module specifiers only; page text, comments and runtime URLs are unchanged.
for (let index = 0; index < queue.length; index++) {
  const { file, origin, published } = queue[index];
  let content = artifacts.get(file);
  const source = ts.createSourceFile(file, content, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  const replacements = [];
  function visit(node) {
    let literal;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) literal = node.moduleSpecifier;
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      literal = node.arguments[0];
      if (published && (!literal || !ts.isStringLiteralLike(literal))) throw new Error('Unbounded dynamic public dependency.');
    }
    if (literal && ts.isStringLiteralLike(literal)) {
      const specifier = literal.text;
      let dependency;
      if (specifier.startsWith('./') || specifier.startsWith('../')) {
        dependency = published ? includePublished(path.resolve(path.dirname(origin), specifier)) : path.resolve(path.dirname(file), specifier);
        if (!within(output, dependency) || !artifacts.has(dependency)) throw new Error(`Missing Browser runtime dependency: ${specifier}`);
      } else {
        if (runtimeDependencies.has(specifier)) return;
        const entry = publicEntries.get(specifier);
        if (!entry) throw new Error(`Unsupported Browser public dependency: ${specifier}`);
        dependency = includePublished(entry.entry);
      }
      const relative = path.relative(path.dirname(file), dependency).split(path.sep).join('/');
      replacements.push({ start: literal.getStart(source), end: literal.end, text: JSON.stringify(relative.startsWith('.') ? relative : `./${relative}`) });
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
    content = content.slice(0, replacement.start) + replacement.text + content.slice(replacement.end);
  }
  artifacts.set(file, content);
}

if (![...inputs].every(([file, digest]) => hash(fs.readFileSync(file, 'utf8')) === digest)) {
  throw new Error('Browser source or public dependency changed during compilation; no output was written.');
}
const changed = [...artifacts].filter(([file, content]) => !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content);
if ([...allowed].some(file => !artifacts.has(file))) throw new Error('An explicit output is not part of the emitted Browser closure.');
if (allowed.size && changed.some(([file]) => !allowed.has(file))) {
  throw new Error(`Unexpected output changes; no output was written: ${changed.filter(([file]) => !allowed.has(file)).map(([file]) => path.relative(output, file)).join(', ')}`);
}
for (const [file, content] of changed) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  let created = false;
  try {
    fs.writeFileSync(temporary, content, { flag: 'wx' });
    created = true;
    fs.renameSync(temporary, file);
  } finally {
    if (created && fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
const otherOutputsUnchanged = JSON.stringify(before) === JSON.stringify(unrelatedOutput());
console.log(JSON.stringify({ compilerPid: process.pid, browserFiles: artifacts.size, writtenFiles: changed.map(([file]) => path.relative(output, file)), publicRuntimeFiles: queue.filter(item => item.published).length, sourceStable: true, otherOutputsUnchanged, preservedFiles: Object.keys(before).length }));
if (!otherOutputsUnchanged) process.exit(1);
