/** @aiPurpose Project exactly the inspected view into a frozen context material with recoverable provenance. */
import {subjects,subjectOrder,subjectParents,subjectAncestors,type SubjectId,type Material,type ContextOrigin,type StructureDepth} from './fixtures';
import {cssSelection,type CssValues} from './css-workspace';

export const htmlClassNames:Record<SubjectId,string>={room:'reading-room',pageHeader:'reading-header',pageIntro:'reading-intro',shelf:'essay-shelf',pageFooter:'reading-footer',article:'article-reader',heading:'article-heading',title:'article-title',titleTypography:'title-typography',titleLine:'title-line',titleText:'title-text',note:'note-composer',noteInput:'note-input',noteSave:'save-note'};
export const viewNames={overview:'概览',state:'属性与状态',structure:'结构',tokens:'Tokens',classes:'样式类'};
/** @aiPurpose Name descendant scope consistently in the reader and frozen material. @aiUsage The selected component is level zero. */
export function depthName(depth:StructureDepth){return depth==='all'?'全部后代':depth===0?'仅当前':`向下 ${depth} 层`;}
/** @aiPurpose Share the exact visible state sections with the context projection. @aiUsage Long mode adds deterministic sections, not hidden attachment-only fields. */
export function stateSections(id:SubjectId,long:boolean){const subject=subjects[id];return [{label:'Props',value:subject.props},{label:'Hooks / State',value:subject.state},...(long?Array.from({length:12},(_,index)=>({label:`关联状态 · ${String(index+1).padStart(2,'0')}`,value:{key:`reading-session-${index+1}`,selectedArticle:'notice-small-things',readHistory:['make-room-for-focus','share-work-in-progress'],lastUpdated:'2026-11-16T14:32:08Z',metadata:{source:'ReadingRoom',persisted:false}}})):[])];}
/** @aiPurpose Supply the HTML attributes shown in the state view. @aiUsage Prototype fields are local samples. */
export function htmlAttributes(id:SubjectId){return {tagName:subjects[id].tag,class:htmlClassNames[id],ownerDocument:'Reading Room','data-article-id':'notice-small-things'};}
/** @aiPurpose Bound the selected subtree for both rendering and attachment. @aiUsage Depth counts descendants from the current selected root. */
export function structureRows(root:SubjectId,depth:StructureDepth){const base=subjectAncestors(root).length;return subjectOrder.filter(id=>subjectAncestors(id).includes(root)).map(id=>({id,depth:subjectAncestors(id).length-base})).filter(row=>depth==='all'||row.depth<=depth);}
/** @aiPurpose Freeze only the active panel projection and its source, with one replaceable slot per object/panel. @aiUsage A subsequent changed snapshot updates that slot; different panels never deduplicate together. */
export function contextMaterial(origin:ContextOrigin,values:CssValues,long:boolean):{material:Material;count:number;scope:string}{
 const structureRoot=origin.view==='structure'&&origin.structureScope==='page'?'room':origin.subject;
 const subject=subjects[structureRoot];let payload:unknown,count=1;let scope:string=viewNames[origin.view];
 if(origin.view==='structure'){
  const depth=origin.depth??2,rows=structureRows(structureRoot,depth);count=rows.length;scope=`${origin.structureScope==='page'?'整页 · ':''}${depthName(depth)} · ${count} 节点`;
  const node=(id:SubjectId):unknown=>({component:subjects[id].name,...(origin.mode==='html'?{tag:subjects[id].tag}:{}),children:rows.filter(row=>subjectParents[row.id]===id).map(row=>node(row.id)),omittedChildren:subjectOrder.filter(child=>subjectParents[child]===id&&!rows.some(row=>row.id===child)).length});payload=node(structureRoot);
 }else if(origin.view==='state'){
  if(origin.mode==='html'){payload={attributes:htmlAttributes(origin.subject),component:{name:subject.name,source:subject.source}};count=Object.keys(htmlAttributes(origin.subject)).length;}
  else{const sections=stateSections(origin.subject,long);payload=Object.fromEntries(sections.map(section=>[section.label,section.value]));count=sections.reduce((total,section)=>total+Object.keys(section.value).length,0);}scope=`${count} 项字段`;
 }else if(origin.view==='tokens'||origin.view==='classes'){
  const css=origin.css!,selection=cssSelection(values,css.search,css.modifiedOnly);
  payload=origin.view==='tokens'?selection.tokens.map(token=>({token:token.id,label:token.label,value:values[token.id]??token.value,baseline:token.value,affected:token.selector})):selection.classes.map(item=>({selector:item.id,label:item.label}));count=(payload as unknown[]).length;scope=`${origin.view==='tokens'&&css.modifiedOnly?'已修改 · ':''}${count} ${origin.view==='tokens'?'Tokens':'样式类'}`;
 }else{const currentState=origin.mode==='html'?{tagName:subject.tag,className:htmlClassNames[origin.subject]}:subject.state;payload={type:origin.mode==='html'?'HTML 元素':'React 组件',size:subject.size,path:subject.path,currentState};count=3+Object.keys(currentState).length;scope=`${count} 项信息`;}
 const pageScope=origin.mode==='css'||origin.view==='structure'&&origin.structureScope==='page';
 const material:Material={id:`context-${pageScope?'page':origin.subject}-${origin.mode}-${origin.view}`,kind:'component',subject:origin.subject,origin:structuredClone(origin),name:`${pageScope?'Reading Room':subject.name} · ${origin.mode==='html'?'HTML ':''}${viewNames[origin.view]}`,detail:`${origin.mode==='runtime'?'Runtime':origin.mode.toUpperCase()} / ${viewNames[origin.view]} · ${scope}`,content:JSON.stringify({source:{page:'Reading Room',scope:pageScope?'page':'component',...(pageScope?{selectedComponent:subjects[origin.subject].name}:{component:subject.name,location:subject.source}),...origin},content:payload},null,2)};
 return {material,count,scope};
}
