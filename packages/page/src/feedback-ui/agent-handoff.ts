/** Shared text envelope for inspection drafts and saved feedback handed to an Agent. */
export {copyText} from './copy-text.js';
export function formatAgentHandoff({source,text,feedbackUrl,inline=[],materials=[]}:{source?:{url:string;title:string};text:string;feedbackUrl?:string;inline?:string[];materials?:{label:string;readUrl:string}[]}):string{
 return ['I am reporting a page issue. Use the description, page information, and attachments below to investigate and help address it.',source&&`Page: ${source.url}${source.title?` (${source.title})`:''}`,feedbackUrl&&`Feedback link: ${feedbackUrl}`,text,...(inline.length?['Complete text materials (no feedback service connection required):',...inline]:[]),...(materials.length?['Attachments and full context (GET; existing feedback service permissions apply):',...materials.map(item=>`${item.label}: ${item.readUrl}`)]:[])].filter(Boolean).join('\n\n');
}
