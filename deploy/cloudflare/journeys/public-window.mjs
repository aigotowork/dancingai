import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {servePublicWindowFixture} from './public-window-fixture.mjs';

const subject = '#window-subject';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function step(t, name, work) {
  try {
    const result = await work();
    t.diagnostic('B1 ' + name + ' verified');
    return result;
  } catch (cause) {
    throw new Error(name + ': ' + cause.message, {cause});
  }
}

async function verifyScript(responses, scope, expected) {
  const response = responses.find(item => item.frame() === scope);
  assert.ok(response, 'Chrome did not request the candidate project script for ' + scope.url());
  assert.equal(response.status(), 200);
  assert.match(response.headers()['content-type'] ?? '', /(?:javascript|ecmascript)/i);
  assert.equal(hash(await response.body()), expected, 'Chrome loaded different bytes from the staged candidate');
}

async function mount(scope) {
  return scope.evaluateHandle(async () => {
    const lease = window.DancingAI.mount({service: false, frames: false});
    try {await lease.ready; return lease;} catch (error) {lease.dispose(); throw error;}
  });
}

async function discoverNative(scope, name) {
  const found = await scope.evaluate(label => {
    const inspection = window.dancingai.inspection;
    const methods = inspection.describe().methods.map(method => method.name);
    const nativeMethods = inspection.objects.describe().methods.map(method => method.name);
    const sources = inspection.sources().filter(source => source.label === 'DOM');
    if (sources.length !== 1) throw Error('Expected exactly one DOM source, got ' + sources.length);
    const {items, truncated} = inspection.list(sources[0].id, 100);
    const matches = items.filter(item => item.label === label);
    if (truncated || matches.length !== 1) throw Error('DOM discovery did not yield one complete match for ' + label);
    const {handle} = matches[0];
    const value = inspection.inspect(handle), object = inspection.objects.get(handle);
    return {handle, version: inspection.protocolVersion, methods, nativeMethods, tag: value.data.tagName,
      marker: value.data.attributes['data-document'], actualDocument: object.ownerDocument === document};
  }, 'details' + subject);
  assert.equal(found.version, 1);
  for (const method of ['sources', 'list', 'inspect', 'capture']) assert.ok(found.methods.includes(method), 'Undiscoverable Inspection method: ' + method);
  for (const method of ['get', 'retain', 'release']) assert.ok(found.nativeMethods.includes(method), 'Undiscoverable native access method: ' + method);
  assert.equal(found.tag, 'details');
  assert.equal(found.marker, name);
  assert.equal(found.actualDocument, true);
  return found.handle;
}

async function openThroughNativeHandle(scope, handle, name) {
  const content = scope.locator(subject + ' p');
  assert.equal(await content.count(), 1);
  assert.equal(await content.isVisible(), false, 'Reservation detail was already visible before the operation');
  const retained = await scope.evaluate(handle => {
    const {objects} = window.dancingai.inspection;
    const target = objects.get(handle);
    if (!(target instanceof HTMLDetailsElement) || target.open) throw Error('Expected the original closed details element');
    target.open = true;
    return objects.retain(target.querySelector('summary'), handle);
  }, handle);
  await content.waitFor({state: 'visible', timeout: 5000});
  assert.equal(await content.innerText(), name + ' reservation is ready', 'Native operation revealed the wrong business result');
  assert.equal(await scope.evaluate(handle => window.dancingai.inspection.objects.get(handle).textContent, retained), name + ' reservation');
  const afterRelease = await scope.evaluate(async ({handle, retained}) => {
    const inspection = window.dancingai.inspection;
    inspection.objects.release(retained);
    let retainedError, captureError;
    try {inspection.objects.get(retained);} catch (error) {retainedError = error.code;}
    try {await inspection.capture(handle);} catch (error) {captureError = error.code;}
    return {retainedError, captureError, ownerOpen: inspection.objects.get(handle).open};
  }, {handle, retained});
  assert.deepEqual(afterRelease, {retainedError: 'STALE', captureError: 'UNAVAILABLE', ownerOpen: true});
}

function assertHtmlObservation(observation, name, url, parentUrl) {
  assert.equal(observation.kind, 'html');
  assert.equal(observation.value.element.tag, 'details');
  assert.ok(observation.value.element.text.includes(name + ' reservation is ready'), 'HTML observation omitted the original reservation');
  assert.equal(observation.value.page.url, url);
  if (parentUrl) {
    assert.equal(observation.value.page.frame?.complete, true);
    assert.deepEqual(observation.value.page.frame.path.map(page => page.url), [parentUrl, url]);
    assert.equal(observation.value.page.frame.path.at(-1).frameElement?.id, 'window-child');
  }
}

async function discoverPage(scope, name, parentUrl) {
  const result = await scope.evaluate(async selector => {
    const api = window.dancingai.page;
    const {items, truncated} = await api.objects.listSources({});
    const sources = items.filter(item => item.source.kind === 'html');
    if (truncated || sources.length !== 1) throw Error('Expected one complete Page HTML source');
    const query = await api.objects.query({source: sources[0].source, selector, limit: 5});
    if (query.truncated || query.items.length !== 1) throw Error('Expected one complete Page HTML match for ' + selector);
    const {handle} = query.items[0];
    const descriptor = await api.objects.describe({handle});
    const excluded = await api.html.query({selector: 'head, style, script'});
    return {handle, descriptor, excluded, read: await api.objects.read({handle})};
  }, subject);
  assert.deepEqual(result.descriptor.handle, result.handle);
  assert.deepEqual(result.excluded, {items: [], truncated: false}, 'Page exposed nodes excluded by the HTML provider');
  assert.deepEqual(result.read.handle, result.handle);
  for (const method of ['objects.read', 'objects.capture', 'objects.captureImage']) {
    assert.ok(result.descriptor.methods.includes(method), 'Undiscoverable Page method: ' + method);
  }
  assertHtmlObservation(result.read, name, scope.url(), parentUrl);
  return result.handle;
}

async function captureAndSave(page, handle) {
  const {frozen, image} = await page.evaluate(async handle => {
    const {objects} = window.dancingai.page;
    return {frozen: await objects.capture({handle, screenshot: false}), image: await objects.captureImage({handle})};
  }, handle);
  assert.equal(frozen.mediaType, 'application/json');
  const material = JSON.parse(Buffer.from(frozen.base64, 'base64').toString('utf8'));
  assert.deepEqual(material.handle, handle);
  assertHtmlObservation(material.observation, 'Parent', page.url());
  assert.equal(image.source, 'file');
  assert.equal(image.mediaType, 'image/png');
  assert.equal(image.page.url, page.url());
  const rendered = await page.evaluate(async ({mediaType, base64}) => {
    const decoded = new Image();
    decoded.src = 'data:' + mediaType + ';base64,' + base64;
    await decoded.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    context.drawImage(decoded, 3, 3, 1, 1, 0, 0, 1, 1);
    return {width: decoded.naturalWidth, height: decoded.naturalHeight, pixel: [...context.getImageData(0, 0, 1, 1).data]};
  }, image);
  const {width, height} = await page.locator(subject).boundingBox();
  assert.deepEqual(rendered, {width, height, pixel: [28, 72, 111, 255]}, 'The selected PNG did not capture the visible reservation');
  const result = await page.evaluate(async resource => {
    const {notes} = window.dancingai.page;
    const added = await notes.addResource({requestId: crypto.randomUUID(), resource});
    return {added: added.state, saved: added.state === 'accepted' ? (await notes.flush({requestId: crypto.randomUUID()})).state : null};
  }, image);
  assert.deepEqual(result, {added: 'accepted', saved: 'saved'});
  const png = Buffer.from(image.base64, 'base64');
  return {name: image.name, size: png.length, sha256: hash(png)};
}

async function verifySavedImage(page, expected) {
  const restored = await page.evaluate(async name => {
    const {resources} = window.dancingai.page;
    const {items, nextOffset} = await resources.list({});
    const matches = items.filter(item => item.name === name && item.mediaType === 'image/png');
    if (nextOffset !== null || matches.length !== 1) throw Error('Expected one saved PNG after remount');
    return resources.readBytes({id: matches[0].id, maxBytes: 1 << 20});
  }, expected.name);
  assert.equal(restored.nextOffset, null);
  assert.equal(restored.mediaType, 'image/png');
  const bytes = Buffer.from(restored.base64, 'base64');
  assert.equal(restored.totalBytes, expected.size);
  assert.equal(bytes.length, expected.size);
  assert.equal(hash(bytes), expected.sha256, 'Remount did not recover the original PNG bytes');
}

async function rejectForeign(scope, native, page) {
  const failures = await scope.evaluate(async ({native, page}) => {
    const api = window.dancingai;
    let inspectionError, pageError;
    try {api.inspection.objects.get(native);} catch (error) {inspectionError = error.code;}
    try {await api.page.objects.read({handle: page});} catch (error) {pageError = error.code;}
    return {inspectionError, pageError};
  }, {native, page});
  assert.deepEqual(failures, {inspectionError: 'STALE', pageError: 'STALE_SCOPE'});
}

async function revoke(scope, lease, native, page) {
  const old = await scope.evaluateHandle(() => ({inspection: window.dancingai.inspection, page: window.dancingai.page}));
  try {
    await lease.evaluate(value => value.dispose());
    await scope.waitForFunction(() => !window.dancingai?.inspection && !window.dancingai?.page, null, {timeout: 5000});
    const failures = await old.evaluate(async (api, {native, page}) => {
      let inspectionError, pageError;
      try {api.inspection.objects.get(native);} catch (error) {inspectionError = error.code;}
      try {await api.page.objects.read({handle: page});} catch (error) {pageError = error.code;}
      return {inspectionError, pageError, pageCurrent: api.page.getStatus().current};
    }, {native, page});
    assert.deepEqual(failures, {inspectionError: 'STALE', pageError: 'UNAVAILABLE', pageCurrent: false});
  } finally {await old.dispose();}
}

export default async function run({t, check, fixture, candidate}) {
  await check('B1', async () => {
    const project = new URL(fixture.defaultEndpoint);
    assert.equal(project.origin, fixture.origin);
    assert.ok(project.protocol === 'http:' && project.hostname === '127.0.0.1' && project.pathname.endsWith('/'), 'B1 requires a local project URL');
    const scriptURL = new URL('dancingai.js', project).href;
    const documentFixture = await servePublicWindowFixture(scriptURL);
    let browser;
    t.after(async () => {
      try {await browser?.close();} finally {await documentFixture.close();}
    });
    browser = await chromium.launch({headless: false, executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox']});
    const context = await browser.newContext({deviceScaleFactor: 1, viewport: {width: 1000, height: 760}});
    const page = await context.newPage(), top = page.mainFrame();
    const responses = [], pageErrors = [];
    page.on('response', response => {if (response.url() === scriptURL) responses.push(response);});
    page.on('pageerror', error => pageErrors.push(error.message));

    const {child, parentLease, scriptHash} = await step(t, 'artifact/mount', async () => {
      const scriptHash = hash(await readFile(join(candidate.assetsDir, 'dancingai.js')));
      await page.goto(documentFixture.origin + '/');
      const child = page.frame({url: documentFixture.origin + '/frame'});
      assert.ok(child);
      await verifyScript(responses, top, scriptHash);
      await verifyScript(responses, child, scriptHash);
      const parentLease = await mount(top);
      await (await mount(child)).dispose(); // Drop the Playwright handle; the in-page lease lives through navigation.
      t.diagnostic('B1 staged and Chrome JS SHA-256 ' + scriptHash);
      return {child, parentLease, scriptHash};
    });
    const [parentNative, childNative] = await step(t, 'native/UI', async () => {
      const parent = await discoverNative(top, 'Parent'), embedded = await discoverNative(child, 'Child');
      await openThroughNativeHandle(top, parent, 'Parent');
      await openThroughNativeHandle(child, embedded, 'Child');
      return [parent, embedded];
    });
    const {parentPage, childPage, png} = await step(t, 'page/read/capture/save', async () => {
      const parentPage = await discoverPage(top, 'Parent');
      const childPage = await discoverPage(child, 'Child', top.url());
      const png = await captureAndSave(page, parentPage);
      t.diagnostic('B1 saved PNG: ' + png.size + ' bytes, SHA-256 ' + png.sha256);
      return {parentPage, childPage, png};
    });
    await step(t, 'foreign/stale/recovery', async () => {
      await rejectForeign(top, childNative, childPage);
      await rejectForeign(child, parentNative, parentPage);
      await revoke(top, parentLease, parentNative, parentPage);
      await parentLease.dispose();
      const replacement = await mount(top);
      try {
        await rejectForeign(top, parentNative, parentPage);
        const freshNative = await discoverNative(top, 'Parent'), freshPage = await discoverPage(top, 'Parent');
        await verifySavedImage(page, png);

        const beforeNavigation = responses.length;
        await child.goto(documentFixture.origin + '/replacement');
        await verifyScript(responses.slice(beforeNavigation), child, scriptHash);
        const reloaded = await mount(child);
        try {
          await rejectForeign(child, childNative, childPage);
          const native = await discoverNative(child, 'Replacement');
          await openThroughNativeHandle(child, native, 'Replacement');
          await discoverPage(child, 'Replacement', top.url());
          assert.deepEqual(await top.evaluate(async ({native, page}) => {
            const api = window.dancingai;
            return [api.inspection.objects.get(native).open, (await api.page.objects.read({handle: page})).value.page.url];
          }, {native: freshNative, page: freshPage}), [true, top.url()], 'Child navigation invalidated the parent scope');
        } finally {await reloaded.evaluate(lease => lease.dispose()); await reloaded.dispose();}
      } finally {await replacement.evaluate(lease => lease.dispose()); await replacement.dispose();}
    });
    assert.deepEqual(pageErrors, [], 'Unexpected page errors');
  });
}
