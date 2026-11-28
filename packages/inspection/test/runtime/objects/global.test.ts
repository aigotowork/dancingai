import {JSDOM} from 'jsdom';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createObjectInspection, createNativeObjectProvider, defineObjectInspectionProvider, defineObjectDescription, describeObject, type ObjectInspectionProvider} from '../../../src/runtime/objects/index.js';
import {acquireGlobalObjectInspection, registerObjectInspectionProvider} from '../../../src/runtime/objects/browser.js';
import {publishDancingaiRuntime} from '../../../src/client/dancingai-namespace.js';
import type {InstalledDebugToolsInstance} from '../../../src/client/install-debug-tools.js';
const cleanups:(()=>void)[]=[];
afterEach(()=>{for(const cleanup of cleanups.splice(0).reverse())cleanup();vi.unstubAllGlobals();});
function documentFixture(){const dom=new JSDOM('<main>App</main>',{url:'http://localhost/app'});cleanups.push(()=>dom.window.close());return dom.window.document;}
function provider(object={value:1},id='custom'){return createNativeObjectProvider({id,label:'Custom',objects:[{id:'root',label:'Root',type:'Root',object}]});}
describe('unified object registration',()=>{
 it('validates version and method shape without evaluating getters; preserves class method this and immutable source identity',()=>{
  const getter=vi.fn(()=> 'bad');const invalid:any={...provider()};Object.defineProperty(invalid,'id',{get:getter});expect(()=>defineObjectInspectionProvider(invalid)).toThrow();expect(getter).not.toHaveBeenCalled();
  expect(()=>defineObjectInspectionProvider({...provider(),protocolVersion:2} as unknown as ObjectInspectionProvider)).toThrow('version');
  expect(()=>defineObjectInspectionProvider({...provider(),inspect:null} as unknown as ObjectInspectionProvider)).toThrow('inspect');
  class Adapter {id='class';label='Class';value={n:2};isCurrent(){return true;}list(){return {items:[{id:'root',label:'Root',type:'Root'}],truncated:false};}inspect(){return {id:'root',label:'Root',type:'Root',data:null,relations:[],gaps:[]};}getObject(){return this.value;}}
  const adapter=new Adapter(),inspection=createObjectInspection(),lease=inspection.register(adapter),handle=inspection.list('class').items[0]!.handle;adapter.id='renamed';expect(inspection.getObject(handle)).toBe(adapter.value);lease.dispose();expect(inspection.sources()).toEqual([]);
 });
 it('announces committed registration transitions and isolates observer failure/reentrant discovery',()=>{
  const inspection=createObjectInspection(),events:string[]=[],snapshots:string[][]=[];
  inspection.subscribe(event=>{events.push(event.type);snapshots.push(event.type==='disposed'?[]:inspection.sources().map(source=>source.id));});inspection.subscribe(()=>{throw Error('subscriber');});
  const lease=inspection.register(provider());lease.dispose();lease.dispose();inspection.dispose();expect(events).toEqual(['registered','unregistered','disposed']);expect(snapshots).toEqual([['custom'],[],[]]);
 });
 it('publishes a lazy self-described facade and keeps extension ownership independent of later Runtime publishers',()=>{
  const document=documentFixture(),view=document.defaultView!,object={value:1};
  const query=vi.spyOn(document,'querySelectorAll'),publication=acquireGlobalObjectInspection(document);
  expect(view.dancingai!.discover!()).toMatchObject({
    version: 1, document: {url: 'http://localhost/app'}, page: null,
    inspection: {protocolVersion: publication.inspection.protocolVersion}, legacyEntries: [],
  });
  expect(publication.inspection.describe().type).toBe('ObjectInspectionFacade');Object.entries(publication.inspection);expect(query).not.toHaveBeenCalled();
  const registration=registerObjectInspectionProvider(provider(object),{document});const facade=publication.inspection,handle=facade.objects.find({source:'custom'})!;expect(facade.objects.get(handle)).toBe(object);
  vi.stubGlobal('window',view);vi.stubGlobal('document',document);const runtime={} as InstalledDebugToolsInstance,unpublish=publishDancingaiRuntime(runtime);
  expect(view.dancingai!.inspection).toBe(facade);publication.dispose();unpublish();expect(view.dancingai!.runtime).toBeUndefined();expect(view.dancingai!.inspection!.objects.get(handle)).toBe(object);
  registration.dispose();expect(()=>facade.objects.get(handle)).toThrow();expect(object.value).toBe(1);expect(view.dancingai).toBeUndefined();
 });
 it('does not leave publication or registration after malformed and conflicting extensions',()=>{
  const document=documentFixture();expect(()=>registerObjectInspectionProvider({...provider(),protocolVersion:2} as any,{document})).toThrow();expect(document.defaultView!.dancingai).toBeUndefined();
  const lease=registerObjectInspectionProvider(provider(),{document}),facade=document.defaultView!.dancingai!.inspection!;
  expect(()=>registerObjectInspectionProvider(provider(),{document})).toThrow();expect(facade.sources().filter(source=>source.id==='custom')).toHaveLength(1);lease.dispose();expect(document.defaultView!.dancingai).toBeUndefined();
  expect(()=>registerObjectInspectionProvider(provider({},'canvas-1'),{document})).toThrow('reserved');expect(document.defaultView!.dancingai).toBeUndefined();
 });
 it('borrows the original Inspection lifecycle when it was installed by a version without discovery',()=>{
  const document=documentFixture(),view=document.defaultView!,inspection=Object.freeze({protocolVersion:1});
  const namespace={inspection};
  const oldState={facade:inspection,namespace,hooks:new Set(),borrowers:1,active:true,refreshIfActive:vi.fn(),dispose:vi.fn()};
  Object.seal(oldState);
  Reflect.set(view,'dancingai',namespace);
  Reflect.set(document, Symbol.for('@dancingai/objects/publication/v1'), oldState);
  const summary={apiVersion:'1',documentId:'original',current:true,catalog:[],webMcp:'unsupported'} as const;
  const lease=acquireGlobalObjectInspection(document,{describePage:()=>summary});
  expect(lease.inspection).toBe(inspection);
  const discover=view.dancingai!.discover!;
  expect(discover().page).toEqual(summary);
  lease.dispose();
  expect(view.dancingai?.discover).toBeUndefined();
  expect(view.dancingai?.inspection).toBe(inspection);
  expect(oldState.borrowers).toBe(1);
  expect(oldState.dispose).not.toHaveBeenCalled();
  expect(discover).toThrow('ended');
 });
 it('accepts extensions after a cold Runtime publication without eagerly starting object observation',()=>{
  const document=documentFixture(),view=document.defaultView!,prepare=vi.fn(),object={value:1};vi.stubGlobal('window',view);vi.stubGlobal('document',document);
  const releaseRuntime=publishDancingaiRuntime({} as InstalledDebugToolsInstance,prepare),facade=view.dancingai!.inspection!;
  facade.describe();Object.entries(facade);expect(prepare).not.toHaveBeenCalled();
  const extension=registerObjectInspectionProvider(provider(object),{document}),handle=facade.objects.find({source:'custom'})!;expect(prepare).toHaveBeenCalled();releaseRuntime();expect(facade.objects.get(handle)).toBe(object);extension.dispose();expect(view.dancingai?.inspection).toBeUndefined();expect(view.dancingai?.runtime).toBeUndefined();
 });
 it('releases every tool highlight and publisher ownership even when an extension cleanup throws',()=>{
  const document=documentFixture(),global=acquireGlobalObjectInspection(document),bad=vi.fn(()=>{throw Error('cleanup');}),good=vi.fn();let next=0;
  const registration=global.inspection.register({...provider(),inspect:()=>({id:'root',label:'Root',type:'Root',data:null,relations:[],gaps:[],capabilities:{highlight:()=>({dispose:++next===1?bad:good})}})}),handle=global.inspection.objects.find({source:'custom'})!;
  global.inspection.highlight(handle);global.inspection.highlight(handle);expect(()=>registration.dispose()).toThrow('cleanup');expect(bad).toHaveBeenCalledOnce();expect(good).toHaveBeenCalledOnce();expect(global.inspection.sources().map(source=>source.id)).not.toContain('custom');global.dispose();expect(document.defaultView!.dancingai).toBeUndefined();
 });
 it('notifies subscriptions, invalidates old scope on navigation and keeps new generations distinct',()=>{
  const document=documentFixture(),global=acquireGlobalObjectInspection(document),events:string[]=[];global.inspection.subscribe(event=>events.push(event.type));
  const first=global.inspection.register(provider()),handle=global.inspection.objects.find({source:'custom'})!;first.dispose();const second=global.inspection.register(provider());expect(()=>global.inspection.objects.get(handle)).toThrow();
  const raw=global.inspection.objects,newHandle=raw.find({source:'custom'})!;
  document.defaultView!.history.pushState({},'','/other');expect(()=>raw.get(newHandle)).toThrow();document.defaultView!.history.pushState({},'','/app');expect(()=>raw.get(newHandle)).toThrow();expect(global.inspection.sources().map(source=>source.id)).not.toContain('custom');expect(()=>global.inspection.objects.get(handle)).toThrow();second.dispose();global.dispose();expect(events).toContain('registered');expect(events).toContain('unregistered');expect(events).toContain('disposed');
 });
 it('preserves foreign slots and replacements and rolls back Runtime publication on inspection collisions',()=>{
  const document=documentFixture(),view=document.defaultView!,foreign={page:'external'};Reflect.set(view,'dancingai',foreign);const lease=acquireGlobalObjectInspection(document);lease.dispose();expect(view.dancingai).toBe(foreign);expect(foreign).toEqual({page:'external'});
  const next=acquireGlobalObjectInspection(document);Object.defineProperty(foreign,'inspection',{value:'replacement',configurable:true});next.dispose();expect(Reflect.get(foreign,'inspection')).toBe('replacement');
  vi.stubGlobal('window',view);vi.stubGlobal('document',document);expect(()=>publishDancingaiRuntime({} as InstalledDebugToolsInstance)).toThrow();expect(Reflect.get(foreign,'runtime')).toBeUndefined();
 });
 it('uses typed description metadata without replacing or invoking native methods',()=>{
  const call=vi.fn(()=>42),object={answer:call};expect(defineObjectDescription(object,{type:'Service',methods:[{name:'answer',effect:'read'}]})).toBe(object);expect(describeObject(object).methods).toEqual([{name:'answer',effect:'read'}]);expect(call).not.toHaveBeenCalled();expect(object.answer()).toBe(42);
  // @ts-expect-error Method names must exist on the native interface.
  defineObjectDescription(object,{methods:[{name:'missing'}]});
 });
});
