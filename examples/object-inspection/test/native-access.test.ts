/** @aiPurpose Verify native object access is identity preserving and requires no RPC-style data/method wrapping. */
import {it,expect,vi} from 'vitest';
import {createInspector} from '../core/inspector.js';
import {createObjectProvider} from '../core/object-protocol.js';
import {createNativeAccess,describeObject} from '../core/native-access.js';
import {Character} from '../character.js';
function fixture(){const inspector=createInspector(),hero=new Character(()=>({x:1,y:2}),()=>{}),lease=inspector.register(createObjectProvider({id:'game',label:'game',roots:[hero],reference:id=>inspector.reference('game',id)})),api=createNativeAccess(inspector);return {hero,lease,api,handle:api.find({type:'Character'})!};}
it('returns the actual object and leaves intermediate native values untouched',()=>{
 const {hero,api,handle}=fixture();expect(api.get(handle)).toBe(hero);expect(api).not.toHaveProperty('invoke');expect(api).not.toHaveProperty('read');
 const object=api.get(handle) as Character,bag=object.getInventory(),potion=bag.getItem();potion.use();expect(potion.quantity).toBe(2);expect(api.list('game').items).toHaveLength(1);
 expect(api.describe(bag).methods.map(method=>method.name)).toContain('getItem');
 const bagRef=api.retain(bag,handle);expect(api.get(bagRef)).toBe(bag);expect(api.retain(bag,handle)).toEqual(bagRef);api.release(bagRef);expect(()=>api.get(bagRef)).toThrow('Retained');expect(bag.getItem()).toBe(potion);
});
it('rejects retained lookup after owner withdrawal but cannot revoke a JS reference already delivered',()=>{
 const {hero,api,handle,lease}=fixture(),raw=api.get(handle),ref=api.retain(hero.getInventory(),handle);lease.dispose();expect(()=>api.get(handle)).toThrow('结束');expect(()=>api.get(ref)).toThrow('结束');expect(raw).toBe(hero);expect((raw as Character).getInventory()).toBe(hero.inventory);
});
it('describes shallow cyclic plain objects without executing getters or requiring the inspection protocol',()=>{
 const getter=vi.fn(()=>{throw Error('must not read');}),object:{self?:object;value?:unknown;ping():string}={ping(){return 'ok';}};object.self=object;Object.defineProperty(object,'value',{enumerable:true,get:getter});
 const description=describeObject(object);expect(description.basis).toBe('shallow-reflection');expect(description.fields).toContainEqual(expect.objectContaining({name:'value',kind:'accessor',readable:false}));expect(description.methods.map(method=>method.name)).toContain('ping');expect(getter).not.toHaveBeenCalled();
});
