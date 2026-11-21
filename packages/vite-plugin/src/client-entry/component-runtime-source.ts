/** @aiPurpose Bootstrap instrumented React observation before the application renderer and lease it to DancingAI components. */
/** @aiPurpose Generate the component-owned Runtime integration. @aiUsage Full build instrumentation is selected by the owning plugin, never inferred from NODE_ENV. */
export function createComponentRuntimeSource(options: {endpoint?: string; adapterContextEntry?: string; projectId?: string}): string {
  const adapterImport = options.adapterContextEntry ? `import getAdapterContext from ${JSON.stringify(options.adapterContextEntry)};` : '';
  const adapterSource = options.adapterContextEntry ? `
const adapterContext = createClientAdapterContextAuthority();
const readAdapterContext = provider => {if (typeof provider !== 'function') throw TypeError('adapterContextEntry must default-export a synchronous provider'); const context = provider(); if (!context || typeof context !== 'object' || Array.isArray(context) || typeof context.then === 'function') throw TypeError('adapterContextEntry must return synchronous ClientAdapterContext'); return context;};
const adapterRegistration = adapterContext.register(readAdapterContext(getAdapterContext));
import.meta.hot?.accept(${JSON.stringify(options.adapterContextEntry)}, next => {if (next) adapterRegistration.update(readAdapterContext(next.default));});
` : '';
  return `
import {installDebugTools, createClientScreenshotProviderAuthority, createClientAdapterContextAuthority} from '@dancingai/inspection/client';
import screenshotProvider from '@dancingai/inspection-page/screenshot-provider';
${adapterImport}
import {definitionSource} from 'virtual:dancingai-definitions';
import {getHookSourceMap} from 'virtual:dancingai-hook-source-maps';
import {styleHintSource} from 'virtual:dancingai-style-hints';
const bootstrap = document.getElementById('inspection-service-bootstrap');
const serviceBootstrap = bootstrap ? JSON.parse(bootstrap.textContent) : undefined;
const endpoint = new URL(${JSON.stringify(options.endpoint ?? null)} ?? serviceBootstrap?.endpoint ?? location.origin + '/', location.href).href;
const runtimeUrl = new URL('runtime', endpoint); runtimeUrl.protocol = runtimeUrl.protocol === 'https:' ? 'wss:' : 'ws:';
const clientUrl = new URL('client', endpoint); clientUrl.protocol = runtimeUrl.protocol;
const screenshots = createClientScreenshotProviderAuthority();
screenshots.register(screenshotProvider);
${adapterSource}
let runtime;
let leases = 0;
const install = () => runtime ??= installDebugTools({serverUrl: runtimeUrl.href, appName: document.title${options.projectId ? ', projectId: ' + JSON.stringify(options.projectId) : ''}, definitionSource, hookSourceMapLookup: getHookSourceMap, styleHintSource, screenshotProviderSource: screenshots${options.adapterContextEntry ? ', adapterContextSource: adapterContext' : ''}});
// Install before React DOM evaluates; waiting for a component effect misses its commit hook.
if (!serviceBootstrap?.managedBase) install();
const source = {endpoint, serverUrl: runtimeUrl.href, inspectionClientUrl: clientUrl.href, acquire() {
  const value = install(); leases++; let released = false;
  return {runtime: value, release() {if (released) return; released = true; if (--leases === 0) {runtime?.dispose(); runtime = undefined;}}};
}};
const slot = Symbol.for('@dancingai/component-runtime/v1');
if (globalThis[slot]) throw new Error('DancingAI component Runtime is already installed');
globalThis[slot] = source;
const dispose = () => {runtime?.dispose(); runtime = undefined; screenshots.dispose(); ${options.adapterContextEntry ? 'adapterRegistration.dispose(); adapterContext.dispose();' : ''} if (globalThis[slot] === source) delete globalThis[slot];};
globalThis.addEventListener('pagehide', event => {if (!event.persisted) dispose();});
import.meta.hot?.dispose(dispose);
`;
}
