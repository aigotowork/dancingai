// @vitest-environment jsdom
/** @aiPurpose Verify early renderer observation and component lease cleanup without opening sockets. */
import {afterEach, expect, it, vi} from 'vitest';
import {rendererBootstrapSource} from '../src/client-entry/renderer-bootstrap-source.js';
import {createComponentRuntimeSource} from '../src/client-entry/component-runtime-source.js';
import {validateDebugToolsPluginOptions} from '../src/plugin-options.js';

const slot = Symbol.for('@dancingai/component-runtime/v1');
afterEach(() => {Reflect.deleteProperty(globalThis, slot); document.head.replaceChildren(); vi.restoreAllMocks();});

it('installs before the component, shares concurrent leases and disposes only after the last release', () => {
  const instances: {dispose: ReturnType<typeof vi.fn>}[] = [];
  const install = vi.fn((_options: unknown) => {const runtime = {dispose: vi.fn()}; instances.push(runtime); return runtime;});
  const authority = {register: vi.fn(), dispose: vi.fn()};
  const listen = vi.spyOn(globalThis, 'addEventListener');
  const code = createComponentRuntimeSource({endpoint: '/mounted/', projectId: 'workbench-self'})
    .replace(/^import .*;$/gm, '').replace('import.meta.hot?.dispose(dispose);', '');
  new Function('installDebugTools', 'createClientScreenshotProviderAuthority', 'screenshotProvider', 'screenshotHost', 'definitionSource', 'getHookSourceMap', 'styleHintSource', code)(install, () => authority, () => {}, {}, {}, () => {}, {});
  expect(install).toHaveBeenCalledTimes(1);
  expect(install.mock.calls[0]?.[0]).toMatchObject({serverUrl: 'ws://localhost:3000/mounted/runtime', projectId: 'workbench-self'});
  const source = Reflect.get(globalThis, slot);
  expect(source.inspectionClientUrl).toBe('ws://localhost:3000/mounted/client');
  const first = source.acquire(), second = source.acquire();
  expect(first.runtime).toBe(second.runtime);
  first.release(); first.release(); expect(instances[0]!.dispose).not.toHaveBeenCalled();
  second.release(); expect(instances[0]!.dispose).toHaveBeenCalledTimes(1);
  const third = source.acquire(); expect(install).toHaveBeenCalledTimes(2); third.release();
  const callback = listen.mock.calls.find(([name]) => name === 'pagehide')![1] as EventListener;
  callback(new PageTransitionEvent('pagehide', {persisted: false}));
  expect(Reflect.get(globalThis, slot)).toBeUndefined(); expect(authority.dispose).toHaveBeenCalledOnce();
  globalThis.removeEventListener('pagehide', callback);
});

it('rejects two competing bootstrap owners and keeps ordinary build defaults unchanged', () => {
  expect(() => validateDebugToolsPluginOptions({}, 'build')).not.toThrow();
  expect(() => validateDebugToolsPluginOptions({componentRuntime: {includeInBuild: true}}, 'build')).not.toThrow();
  expect(() => validateDebugToolsPluginOptions({componentRuntime: {}, reviewPageHostEntry: '/host.ts'}, 'serve')).toThrow(/owns Runtime bootstrap/);
});


it('registers the renderer before ESM dependencies and preserves its identity across repeated bootstraps', () => {
  const previous = Reflect.get(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
  try {
    Reflect.deleteProperty(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
    new Function(rendererBootstrapSource)();
    const hook = Reflect.get(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
    const renderer = {version: '19.1.1', rendererPackageName: 'react-dom'};
    const id = hook.inject(renderer);
    new Function(rendererBootstrapSource)();
    expect(Reflect.get(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__')).toBe(hook);
    expect(hook.supportsFiber).toBe(true);
    expect(hook.renderers.get(id)).toBe(renderer);
  } finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
    else Reflect.set(globalThis, '__REACT_DEVTOOLS_GLOBAL_HOOK__', previous);
  }
});
