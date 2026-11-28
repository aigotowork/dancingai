/** @aiPurpose Prepare an Agent handoff that preserves original material bytes through service links. */
import type {PromptContent,ContextComposerOptions} from './contracts.js';
import {promptComments,getPromptResources} from './model.js';
import {formatPromptConversation, imageRole} from './format.js';
import {formatAgentHandoff} from '../agent-handoff.js';
export interface CopyMaterial {name:string;mediaType:string;bytesBase64:string}
export interface CopyMaterialLink {name:string;mediaType:string;readUrl:string}
export type MaterialPublisher=(materials:CopyMaterial[])=>Promise<CopyMaterialLink[]>;
/** @aiPurpose Freeze all comments and material associations before copying. @aiUsage Upload happens only after explicit copy; no link is invented for missing bytes. */
export async function prepareConversationCopy(content:PromptContent,options:{source:{url:string;title:string};formatText?:ContextComposerOptions['formatText'];publish?:MaterialPublisher;onOmitted?(count:number):void}):Promise<string>{
 const materials:CopyMaterial[]=[],labels:string[]=[],inline:string[]=[];
 let inlineBytes=0;
 function add(material:CopyMaterial,label:string){
  if(/^(?:text\/|application\/(?:json|[a-z0-9.+-]+\+json)(?:;|$))/i.test(material.mediaType)){
   try{
    const bytes=Uint8Array.from(atob(material.bytesBase64),char=>char.charCodeAt(0));
    if(bytes.length<=131072&&inlineBytes+bytes.length<=262144){
     const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);inlineBytes+=bytes.length;
     inline.push(`${label} (complete text)\n${text}`);return;
    }
   }catch{/* Non-text bytes retain their attachment identity. */}
  }
  materials.push(material);labels.push(label);
 }
 for(const [index,comment] of promptComments(content).entries()){
  for(const resource of getPromptResources(comment)){add({name:resource.name,mediaType:resource.mediaType,bytesBase64:resource.base64},`Comment ${index+1} · [#${resource.id}] ${resource.name}`);}
  for(const reference of comment.references){
   if(reference.retention?.state==='saved'&&reference.retention.reference.readUrl)continue;
   const data=JSON.stringify({snapshot:reference.context,...(reference.structure?{structure:reference.structure}:{}),...(reference.visual?{visual:reference.visual.map(({base64,...metadata})=>metadata)}:{})},null,2);
   const bytes=new TextEncoder().encode(data);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
   add({name:`context-${index+1}-${reference.id}.json`,mediaType:'application/json',bytesBase64:btoa(binary)},`Comment ${index+1} · [#${reference.id}] Full context`);
   for(const [imageIndex,image]of(reference.visual??[]).entries()){materials.push({name:`context-${index+1}-${reference.id}-${imageIndex+1}.${image.mediaType.split('/')[1]}`,mediaType:image.mediaType,bytesBase64:image.base64});labels.push(`Comment ${index+1} · [#${reference.id}] ${image.role ? imageRole(image.role) + ' screenshot' : 'Screenshot'}`);}
  }
 }
 let links: CopyMaterialLink[] = [], omitted: string[] = [];
 try {
  if(materials.length&&!options.publish)throw Error('带资源复制需要连接反馈服务；原图片和文件保留，可先连接服务或导出材料。');
  links=materials.length?await options.publish!(materials):[];
  if(links.length!==materials.length||links.some(link=>!/^https?:\/\//.test(link.readUrl)))throw Error('资源链接未完整取得，未复制缺失附件的内容。');
 } catch(error) {
  if(!inline.length || !options.onOmitted)throw error;
  links=[]; omitted=labels;
  options.onOmitted(omitted.length);
 }
 const text=options.formatText?options.formatText(content,!!links.length):formatPromptConversation(content,options.source,!!links.length);
 return formatAgentHandoff({source:options.source,text,inline,materials:links.map((link,index)=>({label:labels[index]!,readUrl:link.readUrl})),omitted});
}
