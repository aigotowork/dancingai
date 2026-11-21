/** Actual public extension + Runtime, with the real Page publication boundary and no UI mount. */
import {installDebugTools} from '@dancingai/inspection/client';
import {registerObjectInspectionProvider} from '@dancingai/inspection/objects/browser';
import {createNativeObjectProvider} from '@dancingai/inspection/objects';
import {injectExampleAdapter} from '../injected-adapter.js';
import {publishPageCapabilityClient} from '../../../packages/page/src/client/publication.js';
import type {PageCapabilityHost} from '../../../packages/page/src/client/host.js';
const pageObjects = {describe: () => ({kind: 'page-json'})};
const pageHost = {apiVersion: '1', client: {objects: pageObjects}, describe: () => [], invoke: async () => undefined, getStatus: () => ({}), whenReady: async () => ({}), subscribe: () => () => {}} as unknown as PageCapabilityHost;
const pageFirst = new URL(location.href).searchParams.get('order') === 'page-first';
let releasePage = pageFirst ? publishPageCapabilityClient(document, pageHost) : undefined;
const injected = injectExampleAdapter(document), facade = window.dancingai!.inspection!;
const beforeRuntime = {native: facade.objects.get(facade.objects.find({source: 'example-injected', type: 'InjectedService'})!) === injected.service, runtimeAbsent: !window.dancingai!.runtime};
const earlyEvents: string[] = [];
const releaseEarly = facade.subscribe(event => earlyEvents.push(`${event.type}:${event.source ?? ''}`));
releasePage ??= publishPageCapabilityClient(document, pageHost);
const store = {value: 7}, runtime = installDebugTools({appName: 'global-registration', serverUrl: 'ws://127.0.0.1:1', definitionSource: {getSnapshot: () => ({generation: 1, definitions: []}), subscribe: () => () => {}}, adapterContext: {publicApis: [{id: 'store', kind: 'test-store', handle: store}]}});
Reflect.set(window, 'globalRegistration', {facade, injected, beforeRuntime, earlyEvents, releaseEarly, pageObjects, releasePage, runtime, store, register: () => registerObjectInspectionProvider(createNativeObjectProvider({id: 'later', label: 'Later', objects: [{id: 'root', label: 'Later root', type: 'Later', object: store}]}), {document})});
