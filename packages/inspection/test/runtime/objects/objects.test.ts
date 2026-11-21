import {describe, expect, it, vi} from 'vitest';
import {createObjectInspection, createNativeObjectAccess, createNativeObjectProvider, createPublicApiObjectProvider, describeObject, describeInspectionObject, type ObjectInspectionProvider} from '../../../src/runtime/objects/index.js';

function fixture() {
 const inventory={potion:{quantity:3,use(){return --this.quantity;}},getItem(){return this.potion;}};
 const character={getInventory(){return inventory;}};
 const inspection=createObjectInspection(),lease=inspection.register(createNativeObjectProvider({id:'game',label:'Game',objects:[{id:'hero',label:'Hero',type:'Character',object:character}]}));
 const native=createNativeObjectAccess(inspection),handle=native.find({type:'Character'})!;
 return {inspection,lease,native,handle,character,inventory};
}
describe('formal native object inspection',()=>{
 it('does not create standardized property snapshots when returning a native object',()=>{
  const inspection=createObjectInspection(),object={},inspect=vi.fn(()=>{throw Error('must not serialize');});
  inspection.register({id:'raw',label:'Raw',isCurrent:()=>true,list:()=>({items:[{id:'a',label:'A',type:'A'}],truncated:false}),inspect,getObject:()=>object});
  const handle=inspection.list('raw').items[0]!.handle;expect(inspection.getObject(handle)).toBe(object);expect(inspect).not.toHaveBeenCalled();
 });
 it('uses actual native objects, direct method chains and explicit retention without deep serialization',()=>{
  const {native,handle,character,inventory}=fixture();expect(native.get(handle)).toBe(character);expect(native).not.toHaveProperty('read');expect(native).not.toHaveProperty('invoke');
  const bag=(native.get(handle) as typeof character).getInventory();expect(bag.getItem().use()).toBe(2);expect(native.list('game').items).toHaveLength(1);
  const retained=native.retain(bag,handle);expect(native.retain(bag,handle)).toEqual(retained);expect(native.get(retained)).toBe(inventory);
  native.release(retained);expect(()=>native.get(retained)).toThrow();expect(inventory.getItem().quantity).toBe(2);
  const callable=()=>inventory.getItem(),callback=native.retain(callable,handle);expect(native.get(callback)).toBe(callable);expect((native.get(callback) as typeof callable)()).toBe(inventory.potion);native.release(callback);
 });
 it('rejects foreign scopes, withdrawn and re-registered owners while delivered JS references remain native',()=>{
  const {inspection,lease,native,handle,character,inventory}=fixture(),raw=native.get(handle),retained=native.retain(inventory,handle);
  expect(()=>createObjectInspection().getObject(handle)).toThrow();lease.dispose();
  inspection.register(createNativeObjectProvider({id:'game',label:'New game',objects:[{id:'hero',label:'Hero',type:'Character',object:character}]}));
  expect(()=>native.get(handle)).toThrow();expect(()=>native.get(retained)).toThrow();expect(raw).toBe(character);
 });
 it('does not call getters, recurse cycles, or invoke discovered methods to describe an object',()=>{
  const getter=vi.fn(()=>{throw Error('getter');}),method=vi.fn(),object:{self?:object;ping():void}={ping:method};object.self=object;
  Object.defineProperty(object,'danger',{get:getter});const result=describeObject(object);
  expect(result.fields).toContainEqual(expect.objectContaining({name:'danger',kind:'accessor',readable:false}));expect(result.methods).toContainEqual({name:'ping'});expect(getter).not.toHaveBeenCalled();expect(method).not.toHaveBeenCalled();
  const described={[describeInspectionObject](){return {type:'Character',methods:[{name:'move',effect:'write' as const,parameters:{type:'object'}}]};}};
  expect(describeObject(described)).toMatchObject({basis:'object-described',type:'Character',methods:[{name:'move',effect:'write'}]});
 });
 it('rejects ambiguous/truncated discovery and duplicate provider ownership',()=>{
  const {inspection,native}=fixture();expect(()=>inspection.register(createNativeObjectProvider({id:'game',label:'duplicate',objects:[]}))).toThrow();
  inspection.register(createNativeObjectProvider({id:'second',label:'Second',objects:[{id:'hero',label:'Hero',type:'Character',object:{}}]}));expect(()=>native.find({type:'Character'})).toThrow();
  inspection.register({id:'limited',label:'Limited',isCurrent:()=>true,list:()=>({items:[],truncated:true}),inspect:()=>undefined});expect(()=>native.find({source:'limited'})).toThrow();
 });
 it('rejects async images after withdrawal and cleans owned highlights without destroying a business object',async()=>{
  const inspection=createObjectInspection(),dispose=vi.fn();let finish!:(value:any)=>void;
  const provider:ObjectInspectionProvider={id:'visual',label:'Visual',isCurrent:()=>true,list:()=>({items:[{id:'a',label:'A',type:'A'}],truncated:false}),inspect:()=>({id:'a',label:'A',type:'A',data:null,relations:[],gaps:[],capabilities:{highlight:()=>({dispose}),capture:()=>new Promise(resolve=>{finish=resolve;})}})};
  const lease=inspection.register(provider),handle=inspection.reference('visual','a');inspection.highlight(handle);const pending=inspection.capture(handle);lease.dispose();expect(dispose).toHaveBeenCalledOnce();finish({dataUrl:'data:image/png;base64,AA==',scope:'object',capturedAt:'now',gaps:[]});await expect(pending).rejects.toThrow();
 });
 it('borrows existing extension public APIs and retires a handle when its native instance changes',()=>{
  const inspection=createObjectInspection(),first={},second={};let publicApis=[{id:'store',kind:'zustand',handle:first}];
  inspection.register(createPublicApiObjectProvider({getPublicApis:()=>publicApis,isCurrent:()=>true}));const native=createNativeObjectAccess(inspection),handle=native.find({type:'zustand'})!;
  expect(native.get(handle)).toBe(first);publicApis=[{id:'store',kind:'zustand',handle:second}];expect(()=>native.get(handle)).toThrow();expect(native.get(native.find({type:'zustand'})!)).toBe(second);
 });
});
