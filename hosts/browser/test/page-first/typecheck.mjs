/** Typecheck actual Browser entry graphs and reject retired Journey/Story implementation inputs. */
import ts from 'typescript';
import {resolve} from 'node:path';
const root = resolve(import.meta.dirname, '../..');
const config = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile);
if (config.error) throw Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
const parsed = ts.parseJsonConfigFileContent({...config.config, include: ['src/chrome.d.ts', 'src/entry.ts', 'src/v2/index.tsx', 'src/content/script.ts', 'src/feedback/content.ts']}, ts.sys, root);
const host = ts.createCompilerHost({...parsed.options, noEmit: true}), read = host.readFile.bind(host);
host.readFile = file => {
  if (/\/(?:tools|capabilities)\/(?:journeyx?|ui-preview)\/|\/\.archive\//.test(resolve(file))) throw Error('Retired dependency in active Browser graph: ' + file);
  return read(file);
};
const program = ts.createProgram(parsed.fileNames, {...parsed.options, noEmit: true}, host);
const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
console.log(ts.formatDiagnosticsWithColorAndContext(diagnostics, {getCurrentDirectory: () => root, getCanonicalFileName: file => file, getNewLine: () => '\n'}));
console.log(JSON.stringify({rootFiles: parsed.fileNames, sourceCount: program.getSourceFiles().length, diagnostics: diagnostics.length}));
process.exitCode = diagnostics.length ? 1 : 0;
