/** Immediate-mode Canvas has no native object tree: use the application's actual drawing model. */
import {defineObjectDescription} from '@dancingai/inspection/objects';
import {registerSceneObjects} from './scene-provider';
export class Rectangle {
 readonly children:Rectangle[]=[];
 constructor(public name:string,public x:number,public y:number,public width:number,public height:number,public color:string){defineObjectDescription<Rectangle>(this,{type:'CanvasRectangle',methods:[{name:'move',effect:'write',parameters:[{name:'dx',type:'number'},{name:'dy',type:'number'}],description:'移动应用模型；之后调用应用render刷新画布。'}]});}
 move(dx:number,dy:number){this.x+=dx;this.y+=dy;}
}
export function inspectCanvas2D(canvas:HTMLCanvasElement,objects:Rectangle[]){return registerSceneObjects({document:canvas.ownerDocument,id:'example-canvas2d',label:'原生Canvas 2D',roots:()=>objects,children:node=>node.children,name:node=>node.name,type:()=> 'CanvasRectangle',data:node=>({x:node.x,y:node.y,width:node.width,height:node.height,color:node.color}),current:()=>canvas.isConnected,
 bounds(node){const rect=canvas.getBoundingClientRect();return {x:rect.x+node.x*rect.width/canvas.width,y:rect.y+node.y*rect.height/canvas.height,width:node.width*rect.width/canvas.width,height:node.height*rect.height/canvas.height};},captureScene:()=>canvas.toDataURL('image/png')});}
