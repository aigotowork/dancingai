/** @aiPurpose Verify source associations on native and semantic objects through the real inspection boundary. */
import {describe, expect, it} from 'vitest';
import {defineObjectSource, readObjectSources, createObjectInspection, createNativeObjectProvider} from '../../../src/runtime/objects/index.js';
describe('object source associations', () => {
 it('keeps identity, coexists with render metadata, and does not leak to clones', () => {
  const object = Object.freeze({value: 1});
  expect(defineObjectSource(object, {file:'src/model.ts',line:5,kind:'create'})).toBe(object);
  const location = {file:'src/draw.ts',line:12,column:4,kind:'render' as const};
  defineObjectSource(object, location); const observed = readObjectSources(object);
  for(let frame=0;frame<100;frame++)defineObjectSource(object, location);
  expect(readObjectSources(object)).toBe(observed); expect(observed).toHaveLength(2);
  expect(readObjectSources({...object})).toEqual([]);
  expect(()=>defineObjectSource(object,{file:'bad.ts',line:0})).toThrow();
  expect(defineObjectSource(object)).toBe(object);
 });
 it('exposes associations in standardized observations and supports semantic providers', () => {
  const native=defineObjectSource({}, {file:'src/mesh.ts',line:2,kind:'create'}), core=createObjectInspection();
  const lease=core.register(createNativeObjectProvider({id:'scene',label:'Scene',objects:[{id:'mesh',label:'Mesh',type:'Mesh',object:native}]}));
  const handle=core.reference('scene','mesh');
  expect(core.inspect(handle).sources).toEqual([{file:'src/mesh.ts',line:2,kind:'create'}]);
  lease.dispose(); expect(()=>core.inspect(handle)).toThrow();
  core.register({id:'model',label:'Model',isCurrent:()=>true,list:()=>({items:[],truncated:false}),inspect:()=>({id:'a',label:'A',type:'A',sources:[{file:'src/model.ts',line:8}],data:null,relations:[],gaps:[]})});
  expect(core.inspect(core.reference('model','a')).sources?.[0]?.line).toBe(8);
 });
});
