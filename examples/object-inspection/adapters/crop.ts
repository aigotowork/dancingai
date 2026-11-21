/** @aiPurpose Crop original scene pixels to the selected object's viewport bounds with explicit clipping semantics. */
import {InspectionError,type Bounds} from '../core/contracts.js';
/** @aiPurpose Preserve visible scene pixels inside an object's axis-aligned bounds. @aiUsage This is a region capture including background/occlusion, not an isolated transparent object render. */
export async function cropObjectImage(document:Document,dataUrl:string,element:HTMLElement,box:Bounds):Promise<string>{
  const surface=element.getBoundingClientRect();
  if(surface.width<=0||surface.height<=0)throw new InspectionError('UNAVAILABLE','画布没有可读取的显示范围。');
  const image=new document.defaultView!.Image();image.src=dataUrl;await image.decode();
  const scaleX=image.naturalWidth/surface.width,scaleY=image.naturalHeight/surface.height;
  const left=Math.max(0,Math.floor((box.x-surface.x)*scaleX)),top=Math.max(0,Math.floor((box.y-surface.y)*scaleY));
  const right=Math.min(image.naturalWidth,Math.ceil((box.x+box.width-surface.x)*scaleX)),bottom=Math.min(image.naturalHeight,Math.ceil((box.y+box.height-surface.y)*scaleY));
  if(![left,top,right,bottom].every(Number.isFinite)||right<=left||bottom<=top)throw new InspectionError('UNAVAILABLE','对象位于画布范围之外，无法截图。');
  const canvas=document.createElement('canvas');canvas.width=right-left;canvas.height=bottom-top;
  try{const context=canvas.getContext('2d');if(!context)throw new InspectionError('UNAVAILABLE','浏览器无法创建截图。');context.drawImage(image,left,top,canvas.width,canvas.height,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/png');}
  finally{canvas.width=0;canvas.height=0;}
}
