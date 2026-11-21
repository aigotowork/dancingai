/** Execute the published recipe's literal module and discovery code in a real Document. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';

const guide = await readFile(new URL('../../docs/guides/custom-adapters.md', import.meta.url), 'utf8');
const blocks = [...guide.matchAll(/```(?:ts|js)\n([\s\S]*?)```/g)].map(match => match[1]);
const source = blocks.find(code => code.includes('export function connectExample'));
const discovery = blocks.find(code => code.includes('const inspection = window.dancingai?.inspection'));
assert.ok(source && discovery, 'Complete module and verification recipe must remain discoverable');
const compiled = await build({stdin: {contents: source, loader: 'ts', resolveDir: process.cwd()}, bundle: true, write: false, format: 'iife', globalName: 'AdapterRecipe', platform: 'browser'});
const server = createServer((request, response) => {
  if (request.url === '/adapter.js') response.writeHead(200, {'content-type': 'text/javascript'}).end(compiled.outputFiles[0].text);
  else response.writeHead(200, {'content-type': 'text/html'}).end('<!doctype html><title>Adapter docs verification</title><script src="/adapter.js"></script>');
});
let browser;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome', args: ['--no-proxy-server']});
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(() => {window.connection = AdapterRecipe.connectExample(document);});
  // Run the documentation's literal discovery sequence, then verify its returned objects.
  const discovered = await page.evaluate(discovery + '\n;({count: object.getState().count, type: inspection.objects.describe(object).type})');
  assert.deepEqual(discovered, {count: 0, type: 'ExampleService'});
  const result = await page.evaluate(() => {
    const inspection = window.dancingai.inspection;
    const handle = inspection.objects.find({source: 'my-app', name: 'service'});
    const object = inspection.objects.get(handle);
    const metadata = inspection.objects.describe(object);
    object.increment(1);
    const count = inspection.inspect(handle).data.count;
    let invalid;
    try {object.increment(NaN);} catch (error) {invalid = error.message;}
    window.connection.dispose(); window.connection.dispose();
    let stale;
    try {inspection.objects.get(handle);} catch (error) {stale = error.code;}
    return {count, invalid, stale, parameters: metadata.methods.find(method => method.name === 'increment').parameters,
      removed: !window.dancingai?.inspection?.sources().some(source => source.id === 'my-app'), stillAlive: object.getState().count};
  });
  assert.equal(result.count, 1); assert.equal(result.invalid, 'step must be finite');
  assert.ok(['STALE', 'NOT_FOUND'].includes(result.stale));
  assert.deepEqual(result.parameters, [{name: 'step', type: 'number', required: true}]);
  assert.equal(result.removed, true); assert.equal(result.stillAlive, 1); assert.deepEqual(errors, []);
  console.log('Passed: literal docs adapter + discovery + native metadata/write/validation + unregister/stale identity + business object survives cleanup.');
} finally {await browser?.close(); await new Promise(resolve => server.close(resolve));}
