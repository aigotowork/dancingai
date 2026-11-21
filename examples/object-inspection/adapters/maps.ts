/** @aiPurpose Supply nonvisual map/config objects through the same interface as rendered objects. */
import type {Address, Provider, Subject} from '../core/contracts.js';

/** @aiPurpose Expose application-owned map data and references without geometry or capture. @aiUsage renderedObject supplies an explicit cross-provider logical address; no object reflection or visual capability is invented. */
export function createMapProvider(renderedObject: () => Address | null): Provider {
  const records = () => new Map<string, Subject>([
    ['world',{id:'world',label:'地图数据 · 苔原',type:'MapData',revision:'1',data:{width:40,height:24,terrain:'tundra',spawn:{x:90,y:100}},relations:[{type:'uses',target:{source:'maps',id:'rules'}},...(renderedObject()?[{type:'represented-by',target:renderedObject()!}]:[])],gaps:[]}],
    ['rules',{id:'rules',label:'共享规则 · 行走',type:'GameRules',revision:'1',data:{speed:3,collision:true},relations:[{type:'applies-to',target:{source:'maps',id:'world'}},{type:'optional-resource',target:{source:'weather',id:'today'}}],gaps:['天气来源未接入，关系地址保留。']}],
  ]);
  return {id:'maps',label:'地图数据（无视觉）',isCurrent:()=>true,
    list(limit){const all=[...records().values()];return {items:all.slice(0,limit).map(({id,label,type})=>({id,label,type})),truncated:all.length>limit};},
    read:id=>records().get(id)};
}
