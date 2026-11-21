import {describeInspectionObject, type NativeObjectDescription} from '../../packages/inspection/src/runtime/objects/index.js';
/** @aiPurpose Demonstrate application-owned inspectable methods and a live Character → Inventory → Potion chain. */
import {inspectObject,type InspectableObject,type ObjectDescription} from './core/object-protocol.js';
import {InspectionError,type Json} from './core/contracts.js';
const emptySchema={type:'object',properties:{},additionalProperties:false} as const;
function noArgs(input:Json){if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length)throw new InspectionError('INVALID','此方法不接受参数。');}
class Potion implements InspectableObject {
 [describeInspectionObject](){return nativeDescription(this[inspectObject]());}
 quantity=3;
 use(){if(this.quantity<=0)throw new InspectionError('UNAVAILABLE','药水已用尽。');this.quantity--;return {remaining:this.quantity,restoredHealth:20};}
 [inspectObject]():ObjectDescription{return {label:'物品 · 生命药水',type:'Potion',description:'背包中的可使用物品，调用use消耗一瓶。',revision:String(this.quantity),data:{quantity:this.quantity,healthPerUse:20},methods:[{id:'use',label:'使用药水',description:'消耗一瓶药水。',effect:'write',inputSchema:emptySchema,outputSchema:{type:'object',properties:{remaining:{type:'number'},restoredHealth:{type:'number'}}},execute:input=>{noArgs(input);return this.use();}}]};}
}
class Inventory implements InspectableObject {
 [describeInspectionObject](){return nativeDescription(this[inspectObject]());}
 readonly potion=new Potion();
 getItem(){return this.potion;}
 [inspectObject]():ObjectDescription{return {label:'背包 · 探索者',type:'Inventory',description:'角色持有的背包，getItem返回同一原生物品对象。',revision:'1',data:{capacity:12,itemTypes:1},methods:[{id:'getItem',label:'获取生命药水',description:'返回原生药水对象，可describe并直接读取或调用。',effect:'read',inputSchema:emptySchema,outputSchema:{type:'native-object',objectType:'Potion'},execute:input=>{noArgs(input);return this.getItem();}}]};}
}
/** @aiPurpose Own gameplay methods and expose their descriptions on the same application object. @aiUsage The provider borrows metadata; it never recreates these methods or reflects arbitrary functions. */
export class Character implements InspectableObject {
 [describeInspectionObject](){return nativeDescription(this[inspectObject]());}
 readonly inventory=new Inventory();
 constructor(private readonly position:()=>{x:number;y:number},private readonly move:(point:{x:number;y:number})=>void){}
 getInventory(){return this.inventory;}
 moveTo(input:Json){if(!input||typeof input!=='object'||Array.isArray(input))throw new InspectionError('INVALID','位置必须是对象。');const point=input as Record<string,Json>;if(typeof point.x!=='number'||typeof point.y!=='number'||!Number.isFinite(point.x)||!Number.isFinite(point.y)||point.x<0||point.x>380||point.y<0||point.y>180||Object.keys(point).some(key=>key!=='x'&&key!=='y'))throw new InspectionError('INVALID','位置范围：x 0–380，y 0–180。');this.move({x:point.x,y:point.y});return this.position();}
 [inspectObject]():ObjectDescription{const position=this.position();return {label:'角色对象 · 探索者',type:'Character',description:'业务角色对象；与画布节点分开检查。',revision:JSON.stringify(position),data:{position,health:80},methods:[
 {id:'getInventory',label:'获取背包',description:'返回角色持有的原生背包对象，可继续直接读取或调用。',effect:'read',inputSchema:emptySchema,outputSchema:{type:'native-object',objectType:'Inventory'},execute:input=>{noArgs(input);return this.getInventory();}},
 {id:'moveTo',label:'移动业务角色',description:'调用角色自身moveTo并更新原Konva节点。',effect:'write',inputSchema:{type:'object',properties:{x:{type:'number',minimum:0,maximum:380},y:{type:'number',minimum:0,maximum:180}},required:['x','y'],additionalProperties:false},outputSchema:{type:'object',properties:{x:{type:'number'},y:{type:'number'}}},execute:input=>this.moveTo(input)}]};}
}

function nativeDescription(description:ObjectDescription):NativeObjectDescription {return {label:description.label,type:description.type,description:description.description,methods:description.methods.map(method=>({name:method.id,description:method.description,effect:method.effect,parameters:method.inputSchema,returns:method.outputSchema}))};}
