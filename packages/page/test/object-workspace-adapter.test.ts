import {JSDOM} from 'jsdom';
import {afterEach, expect, it, vi} from 'vitest';
import {defineObjectDescription, type ObjectInspectionProvider, type ObjectImage} from '@dancingai/inspection/objects';
import {acquireGlobalObjectInspection} from '@dancingai/inspection/objects/browser';
import {createObjectWorkspaceAdapter} from '../src/context-workspace/objects/adapter.js';

const cleanup: (() => void)[] = [];
afterEach(() => {for (const release of cleanup.splice(0).reverse()) release();});
function fixture() {
  const dom = new JSDOM('<main>Hello</main>', {url: 'http://localhost/app'});
  cleanup.push(() => dom.window.close());
  return dom.window.document;
}
function provider(id = 'game'): ObjectInspectionProvider {
  const state = {count: 1};
  const service = defineObjectDescription({state, increment() {return ++state.count;}}, {
    type: 'Game', methods: [{name: 'increment', effect: 'write'}],
  });
  return {id, label: 'Game objects', isCurrent: () => true,
    list: limit => ({items: [{id: 'actor', label: 'Actor', type: 'Game'}].slice(0, limit), truncated: false}),
    inspect: key => key === 'actor' ? {id: key, label: 'Actor', type: 'Game', data: {count: state.count},
      relations: [{type: 'owns-state', target: {source: id, id: 'state'}}], gaps: []} : undefined,
    getObject: key => key === 'actor' ? service : undefined,
  };
}
function installed(document = fixture()) {
  const publication = acquireGlobalObjectInspection(document); cleanup.push(() => publication.dispose());
  const adapter = createObjectWorkspaceAdapter(document); cleanup.push(() => adapter.dispose());
  return {document, core: publication.inspection, adapter};
}
const image: ObjectImage = {dataUrl: 'data:image/png;base64,aGVsbG8=', scope: 'scene', capturedAt: '2026-11-16T00:00:00.000Z', gaps: ['Scene only']};

it('recovers from a missing publication and discovers late sources without creating a registry', () => {
  const document = fixture(), adapter = createObjectWorkspaceAdapter(document); cleanup.push(() => adapter.dispose());
  expect(adapter.getSnapshot().error?.code).toBe('UNAVAILABLE');
  expect(document.defaultView!.dancingai).toBeUndefined();
  const publication = acquireGlobalObjectInspection(document); cleanup.push(() => publication.dispose());
  adapter.refresh(); const listener = vi.fn(), unsubscribe = adapter.subscribe(listener);
  const registration = publication.inspection.register(provider());
  expect(listener).toHaveBeenCalled();
  expect(adapter.getSnapshot().sources.some(source => source.id === 'game')).toBe(true);
  const snapshot = adapter.getSnapshot(); expect(adapter.getSnapshot()).toBe(snapshot);
  registration.dispose();
  expect(adapter.getSnapshot().sources.some(source => source.id === 'game')).toBe(false);
  unsubscribe();
});

it('inspects nonvisual objects and copies detached context without native objects or functions', () => {
  const {core, adapter} = installed(), registration = core.register(provider()); cleanup.push(() => registration.dispose());
  const handle = adapter.list('game').items[0]!.handle;
  const value = adapter.select(handle)!;
  expect(value.capabilities).toEqual({bounds: false, highlight: false, capture: false, captureScene: false, exportObject: false});
  expect(value.relations[0]!.type).toBe('owns-state');
  expect(value.description?.methods?.[0]?.name).toBe('increment');
  const context = adapter.context(handle), native = adapter.getNative(handle) as {increment(): number};
  native.increment();
  expect(context.object.data).toEqual({count: 1});
  expect(adapter.inspect(handle).data).toEqual({count: 2});
  expect(JSON.parse(JSON.stringify(context))).toEqual(context);
  expect(context.object.description?.fields.find(field => field.name === 'increment')?.kind).toBe('function');
  expect(context.object).not.toHaveProperty('increment');
  expect(context.source.id).toBe('game'); expect(context.pageUrl).toBe('http://localhost/app');
  expect(context.object.handle).toEqual(handle);
});

it('keeps inspect-only objects usable without native instances', () => {
  const {core, adapter} = installed(), original = provider();
  const {getObject: _getObject, ...observationOnly} = original;
  const registration = core.register(observationOnly); cleanup.push(() => registration.dispose());
  const handle = adapter.reference('game', 'actor');
  expect(adapter.inspect(handle).description).toBeUndefined();
  expect(adapter.context(handle).object.type).toBe('Game');
  expect(() => adapter.getNative(handle)).toThrowError(expect.objectContaining({code: 'UNAVAILABLE'}));
});

it('preserves actual capture scope and releases only tool highlights on selection and disposal', async () => {
  const {core, adapter} = installed(), release = vi.fn(), original = provider();
  const registration = core.register({...original, inspect(id) {
    const value = original.inspect(id); return value && {...value, capabilities: {
      bounds: () => ({x: 1, y: 2, width: 3, height: 4}), highlight: () => ({dispose: release}), captureScene: () => image,
    }};
  }}); cleanup.push(() => registration.dispose());
  const handle = adapter.reference('game', 'actor'); adapter.select(handle);
  expect(adapter.bounds(handle)?.width).toBe(3);
  expect(adapter.inspect(handle).capabilities.capture).toBe(false);
  expect(await adapter.capture(handle, 'captureScene')).toEqual(image);
  await expect(adapter.capture(handle)).rejects.toMatchObject({code: 'UNAVAILABLE'});
  const first = adapter.highlight(handle); adapter.select(null); first.dispose(); expect(release).toHaveBeenCalledTimes(1);
  adapter.highlight(handle); adapter.dispose(); adapter.dispose(); expect(release).toHaveBeenCalledTimes(2);
  expect(core.objects.get(handle)).toBeDefined();
});

it.each(['selection', 'unregister', 'dispose', 'navigation'] as const)('rejects a late capture after %s', async reason => {
  const {core, adapter, document} = installed(), original = provider();
  let finish!: (image: ObjectImage) => void;
  const registration = core.register({...original, inspect(id) {
    const value = original.inspect(id); return value && {...value, capabilities: {captureScene: () => new Promise<ObjectImage>(resolve => {finish = resolve;})}};
  }}); cleanup.push(() => registration.dispose());
  const handle = adapter.reference('game', 'actor'); adapter.select(handle);
  const pending = adapter.capture(handle, 'captureScene');
  if (reason === 'selection') adapter.select(null);
  if (reason === 'unregister') registration.dispose();
  if (reason === 'dispose') adapter.dispose();
  if (reason === 'navigation') document.defaultView!.history.pushState({}, '', '/other');
  finish(image); await expect(pending).rejects.toMatchObject({code: 'STALE'});
});

it('invalidates a removed generation and does not silently select its replacement', () => {
  const {core, adapter} = installed();
  const first = core.register(provider()); const handle = adapter.reference('game', 'actor'); adapter.select(handle);
  first.dispose(); expect(adapter.getSnapshot().selection).toBeNull();
  const second = core.register(provider()); cleanup.push(() => second.dispose());
  expect(() => adapter.inspect(handle)).toThrowError(expect.objectContaining({code: 'STALE'}));
  expect(adapter.getSnapshot().selection).toBeNull();
  expect(adapter.reference('game', 'actor').generation).not.toBe(handle.generation);
});

it('stops on pagehide and never disposes another publisher or a business object', () => {
  const {document, core, adapter} = installed(), registration = core.register(provider()); cleanup.push(() => registration.dispose());
  const handle = adapter.reference('game', 'actor'), native = adapter.getNative(handle);
  document.defaultView!.dispatchEvent(new document.defaultView!.Event('pagehide'));
  expect(adapter.getSnapshot().error?.code).toBe('STALE');
  expect(() => adapter.getNative(handle)).toThrowError(expect.objectContaining({code: 'STALE'}));
  expect((native as {increment(): number}).increment()).toBe(2);
});

it('preserves source associations in selected observations and frozen context', () => {
 const {core,adapter}=installed(),base=provider();
 core.register({...base,inspect(id){const value=base.inspect(id);return value?{...value,sources:[{file:'src/model.ts',line:12,column:2,kind:'create' as const}]}:undefined;}});
 const handle=adapter.reference('game','actor');
 expect(adapter.select(handle)?.sources).toEqual([{file:'src/model.ts',line:12,column:2,kind:'create'}]);
 expect(adapter.context(handle).object.sources?.[0]?.file).toBe('src/model.ts');
});
