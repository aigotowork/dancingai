/** Legacy experiment shape only; all native-access behavior belongs to the formal Inspection core. */
import {createNativeObjectAccess, describeObject} from '../../../packages/inspection/src/runtime/objects/index.js';
import type {Inspector} from './inspector.js';
export {describeObject};
export function createNativeAccess(inspector: Inspector) {
 const api=createNativeObjectAccess({
  sources:()=>inspector.sources(),
  getObject:handle=>inspector.getObject(handle),
  list(source,limit=100){const result=inspector.query(source,Math.min(limit,200));return {...result,items:result.items.map(({ref,...item})=>({...item,handle:ref}))};},
 });
 return {...api,list(source:string,limit=100){const result=api.list(source,limit);return {...result,items:result.items.map(({handle,...item})=>({...item,ref:handle}))};}};
}
