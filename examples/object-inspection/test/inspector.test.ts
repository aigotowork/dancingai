/** @aiPurpose Verify object graph semantics, revocation and asynchronous capability outcomes. */
import {describe,it,expect,vi} from 'vitest';
import {createInspector} from '../core/inspector.js';
import {freezeJson} from '../core/json.js';
import type {Provider, Subject} from '../core/contracts.js';
function fixture(id='maps') {
  const values=new Map<string,Subject>([['a',{id:'a',label:'地图',type:'Map',revision:'1',data:{width:40},relations:[{type:'uses',target:{source:id,id:'b'}}],gaps:[]}],['b',{id:'b',label:'规则',type:'Rules',revision:'1',data:{speed:3},relations:[{type:'applies-to',target:{source:id,id:'a'}}],gaps:[]}]]);
  const provider:Provider={id,label:id,isCurrent:()=>true,list:limit=>({items:[...values.values()].slice(0,limit).map(({id,label,type})=>({id,label,type})),truncated:values.size>limit}),read:id=>values.get(id)};
  const inspector=createInspector(),lease=inspector.register(provider),ref=inspector.query(id).items[0].ref;
  return {values,provider,inspector,lease,ref};
}
describe('isolated object/provider protocol',()=>{
  it('reads nonvisual objects and preserves cyclic typed relations without recursive serialization',()=>{
    const f=fixture(),a=f.inspector.read(f.ref);expect(a.capabilities).toEqual([]);expect(a.data).toEqual({width:40});
    const b=f.inspector.read(a.relations[0].target!);expect(b.relations[0].type).toBe('applies-to');expect(b.relations[0].target).toEqual(f.ref);
    expect(()=>f.inspector.highlight(f.ref)).toThrow('高亮');
  });
  it('freezes observations and resolves cross-provider links only in fresh reads',()=>{
    const f=fixture();
    f.values.set('a',{...f.values.get('a')!,relations:[{type:'uses',target:{source:'external',id:'a'}}]});
    expect(f.inspector.read(f.ref).relations[0].target).toBeNull();
    const external=fixture('external'),lease=f.inspector.register(external.provider),old=f.inspector.read(f.ref);
    expect(old.relations[0].target?.source).toBe('external');lease.dispose();f.inspector.register(external.provider);
    const current=f.inspector.read(f.ref);expect(current.relations[0].target?.generation).not.toBe(old.relations[0].target?.generation);
    expect(()=>f.inspector.read(old.relations[0].target!)).toThrow('代次');expect(Object.isFrozen(old.data)).toBe(true);
  });
  it('rejects foreign scopes, removed objects and old generations; old disposal does not revoke replacement',()=>{
    const f=fixture();expect(()=>createInspector().read(f.ref)).toThrow('其他');expect(()=>f.inspector.register(f.provider)).toThrow('同名');
    f.values.delete('a');expect(()=>f.inspector.read(f.ref)).toThrow('删除');
    f.lease.dispose();f.inspector.register(f.provider);f.lease.dispose();expect(f.inspector.sources()).toHaveLength(1);expect(()=>f.inspector.read(f.ref)).toThrow('代次');
  });
  it('bounds lists and refuses implicit getter invocation or unsafe payloads',()=>{
    const f=fixture(),getter=vi.fn(()=>5),data={};Object.defineProperty(data,'value',{enumerable:true,get:getter});
    expect(()=>freezeJson(data)).toThrow('访问器');expect(getter).not.toHaveBeenCalled();
    expect(()=>freezeJson({number:NaN})).toThrow('JSON');expect(()=>freezeJson(new Array(10001))).toThrow('预算');
    expect(f.inspector.query('maps',1)).toMatchObject({truncated:true,items:[{id:'a'}]});expect(()=>f.inspector.query('maps',201)).toThrow('1至200');
  });
  it('revokes highlight leases without touching application lifetime',()=>{
    const f=fixture(),dispose=vi.fn();f.values.set('a',{...f.values.get('a')!,capabilities:{highlight:()=>({dispose})}});
    const lease=f.inspector.highlight(f.ref);f.lease.dispose();lease.dispose();expect(dispose).toHaveBeenCalledOnce();expect(f.provider.isCurrent()).toBe(true);
  });
  it('discards pixels when the provider is unregistered while collection waits',async()=>{
    const f=fixture();let complete!:(value:any)=>void;f.values.set('a',{...f.values.get('a')!,capabilities:{capture:()=>new Promise(resolve=>{complete=resolve;})}});
    const pending=f.inspector.capture(f.ref);f.lease.dispose();complete({dataUrl:'data:image/png;base64,iVBORw0KGgo=',scope:'scene',capturedAt:new Date().toISOString(),gaps:[]});
    await expect(pending).rejects.toMatchObject({code:'STALE'});
  });
  it('rejects conflicting revisions before mutation and declares unknown effects after asynchronous source loss',async()=>{
    const f=fixture();let complete!:(value:null)=>void;const execute=vi.fn(()=>new Promise<null>(resolve=>{complete=resolve;}));
    f.values.set('a',{...f.values.get('a')!,capabilities:{operations:[{id:'update',label:'更新',effect:'write',inputSchema:{},execute}]}});
    await expect(f.inspector.invoke(f.ref,'update',{},'0')).rejects.toMatchObject({code:'CONFLICT'});expect(execute).not.toHaveBeenCalled();
    const pending=f.inspector.invoke(f.ref,'update',{},'1');f.lease.dispose();complete(null);
    await expect(pending).rejects.toMatchObject({code:'OUTCOME_UNKNOWN'});expect(execute).toHaveBeenCalledOnce();
  });
});

it('discovers independent export separately and rejects export results from revoked lifetimes',async()=>{
 const f=fixture();let complete!:(value:any)=>void;
 f.values.set('a',{...f.values.get('a')!,capabilities:{exportObject:()=>new Promise(resolve=>{complete=resolve;})}});
 expect(f.inspector.read(f.ref).capabilities).toEqual(['exportObject']);
 await expect(f.inspector.capture(f.ref)).rejects.toMatchObject({code:'UNAVAILABLE'});
 const pending=f.inspector.exportObject(f.ref);f.lease.dispose();complete({purpose:'object-export',scope:'object',dataUrl:'data:image/png;base64,iVBORw0KGgo=',capturedAt:new Date().toISOString(),gaps:[]});
 await expect(pending).rejects.toMatchObject({code:'STALE'});
});
it('does not relabel scene screenshots as independent object exports',async()=>{
 const f=fixture();f.values.set('a',{...f.values.get('a')!,capabilities:{exportObject:()=>({scope:'scene',dataUrl:'data:image/png;base64,iVBORw0KGgo=',capturedAt:new Date().toISOString(),gaps:[]})}});
 await expect(f.inspector.exportObject(f.ref)).rejects.toMatchObject({code:'INVALID'});
});
