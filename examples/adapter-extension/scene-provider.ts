/** Example-only dynamic scene adapter. Identity belongs to native objects, never array indexes. */
import {defineObjectInspectionProvider,type ObjectData,type ObjectBounds} from '@dancingai/inspection/objects';
import {registerObjectInspectionProvider} from '@dancingai/inspection/objects/browser';
export function registerSceneObjects<T extends object>(options:{document:Document;id:string;label:string;roots():readonly T[];children(node:T):readonly T[];name(node:T):string;type(node:T):string;data(node:T):ObjectData;current():boolean;bounds?(node:T):ObjectBounds|undefined;hitTest?(point:{x:number;y:number}):T|undefined;captureScene?():string|Promise<string>}){
 const ids=new WeakMap<T,string>();let next=0,active=true;
 function inventory(){const found=new Map<string,T>(),pending=[...options.roots()].reverse(),seen=new Set<T>();while(pending.length&&found.size<2000){const node=pending.pop()!;if(seen.has(node))continue;seen.add(node);let id=ids.get(node);if(!id){id='node-'+ ++next;ids.set(node,id);}found.set(id,node);pending.push(...[...options.children(node)].reverse());}return {found,truncated:pending.length>0};}
 const provider=defineObjectInspectionProvider({id:options.id,label:options.label,isCurrent:()=>active&&options.current(),
 list(limit){const {found,truncated}=inventory();return {items:[...found].slice(0,limit).map(([id,node])=>({id,label:options.name(node),type:options.type(node)})),truncated:truncated||found.size>limit};},
 getObject(id){return inventory().found.get(id);},
 ...(options.hitTest?{hitTest(point:{x:number;y:number}){
  const node=options.hitTest!(point); if(!node)return;
  const {found}=inventory(),id=ids.get(node);
  return id&&found.get(id)===node?id:undefined;
 }}:{}),
 inspect(id){const {found}=inventory(),node=found.get(id);if(!node)return;return {id,label:options.name(node),type:options.type(node),data:options.data(node),relations:options.children(node).flatMap(child=>{const id=ids.get(child);return id&&found.has(id)?[{type:'contains',target:{source:options.id,id}}]:[];}),gaps:['结构由应用提供；边界为当前Document的CSS像素，不推断像素中的业务对象。'],capabilities:{...(options.bounds?{bounds:()=>options.bounds!(node)}:{}),...(options.captureScene?{captureScene:async()=>({dataUrl:await options.captureScene!(),scope:'scene' as const,capturedAt:new Date().toISOString(),gaps:['整场景截图，包含其他对象。']})}:{})}};},
 });
 const registration=registerObjectInspectionProvider(provider,{document:options.document});return {dispose(){active=false;registration.dispose();}};
}
