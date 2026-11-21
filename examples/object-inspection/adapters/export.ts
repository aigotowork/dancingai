/** @aiPurpose Export an explicitly supplied Konva node without modifying its scene or siblings. */
import {InspectionError,type ImageObservation} from '../core/contracts.js';
export interface ExportableNode {
  getClientRect():{x:number;y:number;width:number;height:number};
  toDataURL(options:{x:number;y:number;width:number;height:number;pixelRatio:number}):string;
}
/** @aiPurpose Render one native node subtree into transparent PNG. @aiUsage Node resolution belongs to the application; includes its own fills, children, filters and node rendering semantics, not surrounding siblings. */
export function exportKonvaNode(node:ExportableNode):ImageObservation {
  const box=node.getClientRect();
  const x=Math.floor(box.x),y=Math.floor(box.y),width=Math.ceil(box.x+box.width)-x,height=Math.ceil(box.y+box.height)-y;
  if(![x,y,width,height].every(Number.isFinite)||width<=0||height<=0)throw new InspectionError('UNAVAILABLE','对象没有可导出的绘制范围。');
  if(width*height>16_000_000)throw new InspectionError('LIMIT','对象导出超过像素预算。');
  return {dataUrl:node.toDataURL({x,y,width,height,pixelRatio:1}),scope:'object',purpose:'object-export',capturedAt:new Date().toISOString(),gaps:['独立渲染选中节点及其子节点，空白区域透明；自身填充和子节点背景仍保留，不包含兄弟节点的遮挡。']};
}
