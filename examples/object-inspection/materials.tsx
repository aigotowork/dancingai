/** @aiPurpose Keep immutable object observations attached to distinct image materials for preview and portable handoff. */
import {Button,Badge} from '@dancingai/ui';
import type {ImageObservation,Observation} from './core/contracts.js';
export interface Material {readonly id:string;readonly observation:Observation;readonly image:ImageObservation;readonly page:{readonly url:string;readonly title:string};}
export function materialLabel(image:ImageObservation){return image.purpose==='object-export'?'对象独立 PNG':image.scope==='scene'?'整张画布':'选中对象范围';}
export function downloadJson(name:string,value:unknown){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
/** @aiPurpose Show retained images with exact capture identity and scope. @aiUsage Materials remain frozen; parent chooses preview/removal and original Notes is not replaced. */
export function MaterialGallery({materials,selected,choose,preview,remove}:{materials:readonly Material[];selected?:string;choose(id:string):void;preview():void;remove(id:string):void}){
 const active=materials.find(item=>item.id===selected)??materials.at(-1);
 if(!active)return null;
 return <section className="capture-evidence" aria-label="截图材料"><header><h3>已采集材料 · {materials.length}</h3><Badge>冻结材料</Badge></header>
  <div className="material-switcher" aria-label="材料列表">{materials.map((item,index)=><Button key={item.id} variant="quiet" aria-pressed={active.id===item.id} onClick={()=>choose(item.id)}>{index+1} · {materialLabel(item.image)}</Button>)}</div>
  <button type="button" className={`image-preview ${active.image.purpose==='object-export'?'transparent-preview':''}`} aria-label="预览截图" onClick={preview}><img src={active.image.dataUrl} alt="对象截图"/></button>
  <small>{materialLabel(active.image)} · {active.image.capturedAt}</small><small>采集对象：{active.observation.label} · 代次 {active.observation.ref.generation}</small>
  <div className="material-actions"><a href={active.image.dataUrl} download={`${active.image.purpose==='object-export'?'object-transparent':active.image.scope==='scene'?'whole-scene':'object-region'}.png`}>下载原图</a><Button variant="quiet" onClick={()=>downloadJson('inspection-materials.json',{format:'dancingai-object-materials/experimental-1',materials})}>下载材料包</Button><Button variant="quiet" onClick={()=>remove(active.id)}>移除此材料</Button></div>
  {active.image.gaps.map(gap=><p key={gap}>{gap}</p>)}<p className="muted">材料包保留对象观察与原图字节，未自动上传或发送到反馈。</p>
 </section>;
}
