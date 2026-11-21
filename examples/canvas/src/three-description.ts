/** Optional application-owned documentation; no method wrappers or runtime Three dependency. */
import type {Object3D} from 'three';
import {describeInspectionObject,describeObject,type NativeMethodDescription,type NativeObjectDescription} from '@dancingai/inspection/objects';
const methods:readonly NativeMethodDescription[]=[
 {name:'add',effect:'write',description:'将真实Object3D加入当前节点；已有父节点的对象会被移动。不会自动刷新按需渲染器。',parameters:[{name:'objects',type:'Object3D[]',rest:true,description:'一个或多个真实Object3D实例，不是JSON。'}],returns:{type:'this'}},
 {name:'clone',effect:'read',description:'创建未加入场景的副本。Mesh的geometry/material仍共享；不要为撤销副本而dispose共享资源。',parameters:[{name:'recursive',type:'boolean',optional:true,default:true}],returns:{type:'Object3D',description:'新对象；使用parent.add(copy)加入场景。'}},
 {name:'removeFromParent',effect:'write',description:'从父节点移除当前对象；不销毁geometry/material，可用于撤销本次新增。',parameters:[],returns:{type:'this'}},
];
export function documentThreeObject<T extends Object3D>(object:T):T {
 const reflected=describeObject(object);
 const description:NativeObjectDescription={type:object.type,description:'Three.js原生对象。参数依据项目使用的Three.js API，由本示例显式补充；其余方法保持反射结果。',methods:reflected.methods.map(method=>methods.find(known=>known.name===method.name)??method)};
 Object.defineProperty(object,describeInspectionObject,{configurable:true,value:()=>description});
 return object;
}
