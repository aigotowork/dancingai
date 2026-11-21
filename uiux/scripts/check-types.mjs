/** Check authoring files against this installed tool's actual public types; no copied schema. */
import ts from 'typescript';
import { execFileSync } from 'node:child_process';
import { realpathSync, readdirSync } from 'node:fs';
import path from 'node:path';
const cli = realpathSync(execFileSync('which', ['uiux'], { encoding: 'utf8' }).trim());
const toolRoot = path.dirname(path.dirname(cli));
const root = process.cwd();
const files = readdirSync(path.join(root, 'uiux/systems/product')).filter(file => /\.(ts|tsx)$/.test(file)).map(file => path.join(root, 'uiux/systems/product', file));
files.push(path.join(root, 'uiux/uiux.config.tsx'));
const options = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.ReactJSX, strict: true, noUncheckedIndexedAccess: true, skipLibCheck: true, noEmit: true, baseUrl: root, paths: { '@longwork/uiux': [path.join(toolRoot, 'framework/framework.public.ts')], react: [path.join(root, 'node_modules/@types/react/index.d.ts')] } };
const program = ts.createProgram(files, options);
// Check the consumer boundary; the tool's private implementation has its own compiler options.
const diagnostics = ts.getPreEmitDiagnostics(program).filter(diagnostic => !diagnostic.file || diagnostic.file.fileName.startsWith(path.join(root, 'uiux')));
if (diagnostics.length) { console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, { getCanonicalFileName: file => file, getCurrentDirectory: () => root, getNewLine: () => '\n' })); process.exitCode = 1; }
else console.log('Product UIUX authoring types match installed @longwork/uiux.');
