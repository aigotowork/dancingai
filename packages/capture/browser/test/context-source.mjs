import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const requireCapture = createRequire(new URL('../../package.json', import.meta.url));
const ts = requireCapture('typescript');
const bases = {
  capture: new URL('../src/context/', import.meta.url),
  context: new URL('../../../inspection-contracts/src/context/', import.meta.url),
  library: new URL('../../node_modules/dom-accessibility-api/dist/', import.meta.url),
};

/** Serve current source as ESM, including library cycles; no shared dist/build writes. */
export async function installContextSource(page) {
  await page.route('https://context-source.test/**', async route => {
    const [owner, ...parts] = new URL(route.request().url()).pathname.slice(1).split('/');
    if (!bases[owner] || parts.some(part => !part || part === '..')) throw Error('Invalid source test module');
    const file = new URL(parts.join('/'), bases[owner]);
    let source = await readFile(file, 'utf8');
    if (file.pathname.endsWith('.ts')) source = ts.transpileModule(source, {compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022}}).outputText;
    source = source.replace(/(from\s*['"])([^'"]+)(['"])/g, (match, before, specifier, after) => {
      if (specifier === '@dancingai/inspection-contracts/context') return `${before}https://context-source.test/context/index.ts${after}`;
      if (specifier === 'dom-accessibility-api') return `${before}https://context-source.test/library/index.mjs${after}`;
      if (owner !== 'library' && specifier.startsWith('.')) return `${before}${specifier.replace(/\.js$/, '.ts')}${after}`;
      return match;
    });
    await route.fulfill({contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}, body: source});
  });
  await page.addScriptTag({type: 'module', content: 'import {readElementContext,createHtmlInspectionProvider} from "https://context-source.test/capture/index.ts"; window.readElementContext=readElementContext; window.createProvider=createHtmlInspectionProvider;'});
  await page.waitForFunction(() => window.readElementContext && window.createProvider);
}
