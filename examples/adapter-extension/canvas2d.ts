/** Application model for the example's immediate-mode rectangle drawing. */
import {defineObjectDescription,defineObjectSource} from '@dancingai/inspection/objects';
import {registerSceneObjects} from './scene-provider';

export class Rectangle {
 readonly children:Rectangle[]=[];
 constructor(public name:string,public x:number,public y:number,public width:number,public height:number,public color:string){defineObjectDescription<Rectangle>(this,{type:'CanvasRectangle',methods:[{name:'move',effect:'write',parameters:[{name:'dx',type:'number'},{name:'dy',type:'number'}],description:'移动应用模型；之后调用应用 render 刷新画布。'}]});}
 move(dx:number,dy:number){this.x+=dx;this.y+=dy;}
}

function viewport(canvas:HTMLCanvasElement) {
 const view=canvas.ownerDocument.defaultView,rect=canvas.getBoundingClientRect();
 if(!view||!canvas.isConnected||!canvas.width||!canvas.height||!rect.width||!rect.height)return;
 // This recipe supports ordinary positive, axis-aligned CSS sizing only.
 for(let element:Element|null=canvas;element;element=element.parentElement){
  const css=view.getComputedStyle(element);
  if(css.transform!=='none'||css.rotate!=='none'||css.scale!=='none'||css.translate!=='none'||css.perspective!=='none')return;
  if(element===canvas&&[css.borderTopWidth,css.borderRightWidth,css.borderBottomWidth,css.borderLeftWidth,css.paddingTop,css.paddingRight,css.paddingBottom,css.paddingLeft].some(value=>parseFloat(value)>0))return;
 }
 return rect;
}

export function inspectCanvas2D(canvas:HTMLCanvasElement,objects:Rectangle[]) {
 const context=canvas.getContext('2d');
 if(!context)throw Error('Canvas 2D context is unavailable');
 const painter=context;
 let drawn: {object:Rectangle;x:number;y:number;width:number;height:number}[]=[];
 function render(){
  painter.clearRect(0,0,canvas.width,canvas.height);
  drawn=objects.flatMap(object=>{
   const {x,y,width,height,color}=object;
   if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)return [];
   defineObjectSource(object,{kind:'render',name:'Canvas rectangle draw'});
   painter.fillStyle=color;
   painter.fillRect(x,y,width,height);
   return [{object,x,y,width,height}];
  });
 }
 function hitTest({x,y}:{x:number;y:number}){
  const rect=viewport(canvas);
  if(!rect||canvas.ownerDocument.elementFromPoint(x,y)!==canvas)return;
  const px=(x-rect.x)*canvas.width/rect.width,py=(y-rect.y)*canvas.height/rect.height;
  if(px<0||py<0||px>=canvas.width||py>=canvas.height)return;
  for(let index=drawn.length-1;index>=0;index--){
   const item=drawn[index]!;
   if(px>=item.x&&px<item.x+item.width&&py>=item.y&&py<item.y+item.height)return item.object;
  }
 }
 const lease=registerSceneObjects({
  document:canvas.ownerDocument,id:'example-canvas2d',label:'原生Canvas 2D',roots:()=>objects,children:node=>node.children,
  name:node=>node.name,type:()=> 'CanvasRectangle',data:node=>({x:node.x,y:node.y,width:node.width,height:node.height,color:node.color}),
  current:()=>canvas.isConnected,hitTest,
  bounds(node){
   const rect=viewport(canvas),item=drawn.find(entry=>entry.object===node);
   if(!rect||!item)return;
   return {x:rect.x+item.x*rect.width/canvas.width,y:rect.y+item.y*rect.height/canvas.height,
    width:item.width*rect.width/canvas.width,height:item.height*rect.height/canvas.height};
  },
  captureScene:()=>canvas.toDataURL('image/png'),
 });
 return {...lease,render};
}
