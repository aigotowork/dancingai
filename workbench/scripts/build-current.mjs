/** Build the selected current entry and verify both runtime and declaration closure. */
import {mkdir, readdir, lstat, rename, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import ts from 'typescript';
import {build} from 'vite';
const root = fileURLToPath(new URL('..', import.meta.url));
const {values} = parseArgs({options: {out: {type: 'string'}, help: {type: 'boolean'}}});
if (values.help) {console.log('Build the default product Workbench into an empty absolute output directory.\nUses prepared workspace dependencies; no installs or API startup.'); process.exit(0);}
if (!values.out || !path.isAbsolute(values.out)) throw Error('--out must name a new or empty absolute directory');
const out = path.resolve(values.out);
try {const stat = await lstat(out); if (!stat.isDirectory() || stat.isSymbolicLink() || (await readdir(out)).length) throw Error('Output must be an empty ordinary directory');}
catch (error) {if (error.code !== 'ENOENT') throw error; await mkdir(out, {recursive: true});}
const forbidden = /(?:^|\/)(?:capabilities|tools)\/journey(?:x)?(?:\/|$)|(?:^|\/)@harness\/journey(?:x)?(?:-local|-ui)?(?:\/|$)|(?:^|\/)work-continuity(?:\/|$)|(?:^|\/)api\/(?:dist|src)\/(?:journeyx?|local-workspace|design-materials|material-feedback)(?:\/|$)/;
const check = id => {if (forbidden.test(id.replaceAll('\\', '/')) || /(?:^|\/)\.archived\//.test(id.replaceAll('\\', '/'))) throw Error(`Selected closure contains retired scenario code: ${id}`);};
const checkBrowser = id => {check(id); if (/^node:|__vite-browser-external/.test(id)) throw Error(`Selected browser closure contains a Node dependency: ${id}`);};
const configPath = path.join(root, 'tsconfig.product.json');
const config = ts.readConfigFile(configPath, ts.sys.readFile);
if (config.error) throw Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root, undefined, configPath);
const compiler = ts.createCompilerHost(parsed.options), read = compiler.readFile;
compiler.getCurrentDirectory = () => root;
compiler.readFile = filename => {check(filename); return read(filename);};
const program = ts.createProgram(parsed.fileNames, parsed.options, compiler);
for (const source of program.getSourceFiles()) check(source.fileName);
const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
if (diagnostics.length) throw Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {getCurrentDirectory: () => root, getCanonicalFileName: value => value, getNewLine: () => '\n'}));
const modules = new Set();
await build({root, configFile: path.join(root, 'vite.config.ts'), cacheDir: path.join(out, '.vite'), plugins: [{name: 'product-closure', moduleParsed(info) {checkBrowser(info.id); modules.add(info.id); for (const id of info.importedIds) checkBrowser(id);}}], build: {outDir: out, emptyOutDir: false, rollupOptions: {input: path.join(root, 'product.html')}}});
await rename(path.join(out, 'product.html'), path.join(out, 'index.html'));
await writeFile(path.join(out, 'closure.json'), JSON.stringify({entry: 'src/main-product.tsx', node: process.version, declarations: program.getSourceFiles().map(source => path.relative(root, source.fileName)).sort(), modules: [...modules].map(id => path.relative(root, id)).sort()}, null, 2) + '\n');
console.log(`Product Workbench: ${out}`);
