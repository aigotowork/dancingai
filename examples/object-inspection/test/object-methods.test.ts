/** @aiPurpose Verify object-owned descriptions, actual method calls and stable returned handles. */
import {it,expect} from 'vitest';
import {createInspector} from '../core/inspector.js';
import {createObjectProvider} from '../core/object-protocol.js';
import {Character} from '../character.js';
import type {ObjectRef} from '../core/contracts.js';
it('walks Character → Inventory → Potion, reads state and invokes actual object behavior',async()=>{
 let position={x:1,y:2};const character=new Character(()=>position,value=>{position=value;}),inspector=createInspector();
 const lease=inspector.register(createObjectProvider({id:'game',label:'game',roots:[character],reference:id=>inspector.reference('game',id)}));
 const hero=inspector.query('game').items[0].ref;
 expect(inspector.describe(hero).methods.find(method=>method.id==='getInventory')).toMatchObject({effect:'read',outputSchema:{type:'native-object'}});
 const call=async(ref:ObjectRef,id:string)=>inspector.invoke(ref,id,{},inspector.read(ref).revision);
 const first=await call(hero,'getInventory') as unknown as {kind:string;handle:ObjectRef},again=await call(hero,'getInventory') as unknown as {handle:ObjectRef};
 expect(first.kind).toBe('object');expect(first.handle).toEqual(again.handle);expect(inspector.read(first.handle).type).toBe('Inventory');
 const item=await call(first.handle,'getItem') as unknown as {handle:ObjectRef};expect(inspector.read(item.handle).data).toMatchObject({quantity:3});
 expect(await call(item.handle,'use')).toEqual({remaining:2,restoredHealth:20});expect(character.inventory.potion.quantity).toBe(2);expect(inspector.read(item.handle).data).toMatchObject({quantity:2});
 expect(position).toEqual({x:1,y:2});await inspector.invoke(hero,'moveTo',{x:180,y:100},inspector.read(hero).revision);expect(position).toEqual({x:180,y:100});
 lease.dispose();expect(()=>inspector.read(first.handle)).toThrow('结束');expect(()=>inspector.read(item.handle)).toThrow('结束');
});
it('keeps original input validation and rejects undisclosed functions',async()=>{
 const inspector=createInspector(),character=new Character(()=>({x:1,y:2}),()=>{});
 inspector.register(createObjectProvider({id:'game',label:'game',roots:[character],reference:id=>inspector.reference('game',id)}));const ref=inspector.query('game').items[0].ref;
 await expect(inspector.invoke(ref,'getInventory',{arbitrary:1},inspector.read(ref).revision)).rejects.toMatchObject({code:'INVALID'});
 await expect(inspector.invoke(ref,'constructor',{},inspector.read(ref).revision)).rejects.toMatchObject({code:'UNAVAILABLE'});
});
