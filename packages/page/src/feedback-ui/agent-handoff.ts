/** Shared text envelope for inspection drafts and saved feedback handed to an Agent. */
export {copyText} from './copy-text.js';
export function formatAgentHandoff({source,text,feedbackUrl,inline=[],materials=[]}:{source?:{url:string;title:string};text:string;feedbackUrl?:string;inline?:string[];materials?:{label:string;readUrl:string}[]}):string{
 return ['我正在反馈一个页面问题，请结合以下描述、页面信息和附件定位问题并协助处理。',source&&`所在页面：${source.url}${source.title?`（${source.title}）`:''}`,feedbackUrl&&`反馈链接：${feedbackUrl}`,text,...(inline.length?['完整文字材料（无需连接反馈服务）：',...inline]:[]),...(materials.length?['附件与完整上下文（GET；读取权限沿用反馈服务）：',...materials.map(item=>`${item.label}：${item.readUrl}`)]:[])].filter(Boolean).join('\n\n');
}
