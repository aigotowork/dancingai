/** @aiPurpose Bridge the existing Canvas adapter into the experimental object protocol without reimplementing Konva. */
import type {CanvasScene, CanvasDetail} from '@dancingai/inspection/canvas';
import {InspectionError,type Operation,type Provider,type Relation} from '../core/contracts.js';

import {exportKonvaNode,type ExportableNode} from './export.js';
import {cropObjectImage} from './crop.js';

/** @aiPurpose Borrow a registered Konva scene's original identity, tree, hit testing, properties and PNG. @aiUsage Dispose the original scene separately; optional domain relations/methods are supplied explicitly. */
export function createKonvaProvider(scene: CanvasScene, options: {id: string; getObject?(detail:CanvasDetail):object|undefined; exportNode?(detail:CanvasDetail):ExportableNode|undefined; relations?(detail: CanvasDetail): readonly Relation[]; operations?(detail: CanvasDetail): readonly Operation[]}): Provider {
  const adapter = scene.adapter;
  return {
    getObject:id=>{const detail=adapter.read(id);return detail?options.getObject?.(detail):undefined;},id:options.id,label:'Konva 场景（桥接原适配器）',isCurrent:()=>scene.isCurrent(),
    list(limit) {const inventory=adapter.inventory();return {items:inventory.nodes.slice(0,limit).map(({id,label,type})=>({id,label,type})),truncated:inventory.truncated||inventory.nodes.length>limit};},
    hitTest:point=>adapter.hitTest(point),
    read(id) {
      const detail=adapter.read(id); if (!detail) return;
      const inventory=adapter.inventory(), box=detail.node.box,exportNode=options.exportNode?.(detail);
      const relations: Relation[]=inventory.nodes.filter(node=>node.parentId===id).map(node=>({type:'contains',target:{source:options.id,id:node.id}}));
      relations.push(...(options.relations?.(detail) ?? []));
      return {id,label:detail.node.label,type:detail.node.type,revision:JSON.stringify(detail.properties),data:detail.properties,relations,gaps:[...detail.gaps.map(gap=>gap.replace('图片为整张画布','图像范围由所选采集操作决定')),...(inventory.truncated?['原场景清单已截断，contains关系可能不完整。']:[])],
        capabilities:{...(box?{bounds:()=>({...box,coordinateSpace:'viewport-css' as const}),highlight() {
          const document=adapter.element.ownerDocument, marker=document.createElement('div');marker.className='object-highlight';marker.setAttribute('aria-label','对象高亮');
          function paint() {const current=scene.isCurrent()&&adapter.read(id)?.node.box;if(!current){marker.hidden=true;return;}marker.hidden=false;for(const key of ['x','y','width','height'] as const) marker.style.setProperty(`--object-${key}`,`${current[key]}px`);}
          document.body.append(marker);paint();const timer=document.defaultView!.setInterval(paint,100);
          return {dispose(){document.defaultView!.clearInterval(timer);marker.remove();}};
        }}:{}),
        ...(box?{async capture() {
          const before=adapter.read(id),capturedAt=new Date().toISOString();
          if(!before?.node.box)throw new InspectionError('UNAVAILABLE','对象没有可截图的范围。');
          const dataUrl=await adapter.screenshot();
          const cropped=await cropObjectImage(adapter.element.ownerDocument,dataUrl,adapter.element,{...before.node.box,coordinateSpace:'viewport-css'});
          const after=adapter.read(id);
          if(!after?.node.box||JSON.stringify(after.node.box)!==JSON.stringify(before.node.box)||JSON.stringify(after.properties)!==JSON.stringify(before.properties))throw new InspectionError('STALE','截图期间对象已变化，请重新读取。');
          return {dataUrl:cropped,scope:'object' as const,capturedAt,gaps:['选中对象轴对齐外框内的实际画面，保留背景与重叠元素；超出画布部分裁去，不是透明独立对象导出。']};
        }}:{}),
        async captureScene() {const capturedAt=new Date().toISOString(),dataUrl=await adapter.screenshot();return {dataUrl,scope:'scene' as const,capturedAt,gaps:['整张画布，包含其他对象。']};},
        ...(exportNode?{exportObject(){
          const before=adapter.read(id);if(!before)throw new InspectionError('NOT_FOUND','原对象已删除。');
          const image=exportKonvaNode(exportNode),after=adapter.read(id);
          if(!after||JSON.stringify(after.properties)!==JSON.stringify(before.properties))throw new InspectionError('STALE','导出期间对象已变化。');
          return image;
        }}:{}),
        operations:options.operations?.(detail) ?? []},
      };
    },
  };
}
