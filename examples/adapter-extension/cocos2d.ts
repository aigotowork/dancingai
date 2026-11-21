/** Cocos Creator 3.x browser example. The caller supplies engine-specific screen conversion. */
import type {ObjectData,ObjectBounds} from '@dancingai/inspection/objects';
import {registerSceneObjects} from './scene-provider';
export interface CocosNode {readonly name:string;readonly children:readonly CocosNode[];readonly isValid:boolean;readonly active:boolean;readonly activeInHierarchy:boolean;readonly position:{x:number;y:number;z:number};}
export function inspectCocos2D<T extends CocosNode>(options:{canvas:HTMLCanvasElement;root():T|null;isCurrent():boolean;bounds?(node:CocosNode):ObjectBounds|undefined;captureScene?():string|Promise<string>;data?(node:CocosNode):ObjectData}){
 return registerSceneObjects<CocosNode>({document:options.canvas.ownerDocument,id:'example-cocos2d',label:'Cocos 2D',roots:()=>{const root=options.root();return root?.isValid?[root]:[];},children:node=>node.children.filter(child=>child.isValid),name:node=>node.name,type:()=> 'CocosNode',data:node=>options.data?.(node)??({active:node.active,activeInHierarchy:node.activeInHierarchy,position:{x:node.position.x,y:node.position.y,z:node.position.z}}),current:()=>options.canvas.isConnected&&options.isCurrent(),...(options.bounds?{bounds:options.bounds}:{}),...(options.captureScene?{captureScene:options.captureScene}:{})});
}
