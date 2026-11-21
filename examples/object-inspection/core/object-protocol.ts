/** @aiPurpose Discover object-owned data and method definitions, exposing returned live objects through the original scoped provider. */
import {InspectionError,type Json,type ObjectRef,type Provider,type Operation} from './contracts.js';
import {ReturnedObject} from './returns.js';
export const inspectObject=Symbol.for('dancingai.experimental.inspect-object/1');
export interface MethodDefinition {
 readonly id:string;readonly label:string;readonly description:string;readonly effect:'read'|'write';readonly inputSchema:Json;readonly outputSchema:Json;
 execute(input:Json,expectedRevision:string):Json|InspectableObject|Promise<Json|InspectableObject>;
}
export interface ObjectDescription {readonly label:string;readonly type:string;readonly description:string;readonly revision:string;readonly data:Json;readonly methods:readonly MethodDefinition[];}
export interface InspectableObject {[inspectObject]():ObjectDescription;}
function inspectable(value:unknown):value is InspectableObject{return !!value&&typeof value==='object'&&typeof Reflect.get(value,inspectObject)==='function';}
/** @aiPurpose Borrow explicit object-owned inspection metadata without guessing prototype functions. @aiUsage Descriptions and actual methods live together on the object; returned objects share identity until provider disposal. */
export function createObjectProvider(options:{id:string;label:string;roots:readonly InspectableObject[];reference(id:string):ObjectRef}){
 const ids=new WeakMap<object,string>(),objects=new Map<string,InspectableObject>();let serial=0;
 function expose(object:InspectableObject){let id=ids.get(object);if(!id){if(objects.size>=200)throw new InspectionError('LIMIT','返回对象超过200个，请结束来源后重新接入。');id=`instance-${++serial}`;ids.set(object,id);objects.set(id,object);}return id;}
 options.roots.forEach(expose);
 const provider:Provider={getObject:id=>objects.get(id),id:options.id,label:options.label,isCurrent:()=>true,
  list(limit){return {items:[...objects].slice(0,limit).map(([id,object])=>{const description=object[inspectObject]();return{id,label:description.label,type:description.type};}),truncated:objects.size>limit};},
  read(id){const object=objects.get(id);if(!object)return;const description=object[inspectObject]();
   const operations:Operation[]=description.methods.map(method=>({...method,async execute(input,expectedRevision){
    if(object[inspectObject]().revision!==expectedRevision)throw new InspectionError('CONFLICT','对象方法执行前版本已变化。');
    const result=await method.execute(input,expectedRevision);
    if(inspectable(result)){const id=expose(result);return new ReturnedObject(options.reference(id));}return result;
   }}));
   return {id,label:description.label,type:description.type,description:description.description,revision:description.revision,data:description.data,relations:[],gaps:[],capabilities:{operations}};
  }};
 return provider;
}
