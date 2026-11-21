/** Profile descriptions map native identities and granted operations into the product catalogue. */
import type {ResourceDescription} from '../experience/ResourceCatalogue';
import type {ServiceAdmission} from './admission';
import {serviceHref,type ServiceLocation} from './navigation';
export function serviceResources(admission:ServiceAdmission,location:ServiceLocation):ResourceDescription[]{
 const space=admission.client.discovery.spaces.find(s=>s.id===location.spaceId),native=admission.client.discovery.inspection;
 const op=(label:string,status:string,detail:string)=>({label,status,detail});
 const selected=space?'已准入 · 待选择原反馈':'待选择已准入范围';
 const write=(allowed:boolean|undefined)=>allowed?'已授予 · 待原输入':'当前未授予';
 const href=(area:ServiceLocation['area'])=>serviceHref(location,{area});
 return [
 {id:'feedback',title:'反馈',name:'Feedback',description:'原要求、回复、处理声明与人的独立判断。',identity:'serverId · spaceId · feedback address',relationship:'属于已准入Space；显式引用Context和附件；处理以原要求与当前依据为准。',operations:[op('列出与阅读反馈',selected,'目录本次最多200条；选择原反馈后读取原要求和讨论。'),op('新建反馈',write(space?.capabilities.create),'队列工具栏的新建反馈：明确标题、问题描述与可选页面地址。'),op('保存回复',write(space?.capabilities.reply),'选择原反馈后在固定回复区提交独立原请求。'),op('普通状态',write(space?.capabilities.setStatus),'原反馈“更多操作”可单独保存普通状态，不代表人工复核。'),op('读取与比较核对依据',selected,'原反馈核对入口读取当前依据，再显式核对变化；读取不要求处理写权限。'),op('报告处理',write(space?.capabilities.handling),'处理与复核入口保留原说明、依据及分步结果。'),op('人工确认或继续处理',write(space?.capabilities.handling),'选择原处理说明、读取依据并由人独立勾选核对后决定。'),op('阅读原材料与附件',selected,'证据与材料入口逐次读取原附件；处理事实从原讨论记录独立派生。'),op('分页观察当前集合',space?.capabilities.observeCurrent?'API支持 · 工作台暂无入口':'当前未授予','此能力是独立的当前集合观察，不等于处理依据的读取和比较。')],boundary:'普通状态不等于处理或复核；只读身份不能写入。',href:href('feedback')},
 {id:'context',title:'保存的现场',name:'Context',description:'已采集并保存的页面观察，各侧面独立可读。',identity:'spaceId · resourceAddress',relationship:'由Feedback显式引用；记录采集时页面与依据，和当前Runtime分别成立。',operations:[op('读取目录与摘要',space?'当前范围已准入':'待选择已准入范围','按当前Space读取实际保存记录。'),op('阅读六个侧面',space?'待选择保存的Context':'待选择已准入范围','图像、结构、状态、源码、快照、摘要；未保存侧面保持不可用。')],boundary:'固定材料不授予当前页面控制权；不补造缺失的源码或状态。',href:href('contexts')},
 {id:'history',title:'检查与历史',name:'Review · Issue',description:'已保存的检查资料和版本，独立于当前在线页面阅读。',identity:'原项目 · Review/Issue identity · 原版本',relationship:'沿原Native历史reader保存项目、资料和版本的关系。',operations:[op('读取认证历史',native?.mode==='authenticated'?'已配置 · 待独立认证':'当前模式未提供','需要独立认证Native准入。')],boundary:'局域网local连接不提供认证历史；不会为了历史可用而生成样例记录。',href:href('history')},
 {id:'source',title:'文件来源',name:'Source · File · Handoff',description:'明确本地来源内的文本、文件评审与固定交接。',identity:'local instance · sourceId · relative path · version',relationship:'来源配置、路径和原版本共同约束条件保存；文件反馈与固定交接分别保留。',operations:[op('读取文本与条件保存','本profile未提供','在配置Source的本地工作台提供。'),op('组织评审与固定交接','本profile未提供','依原文件provider与固定资料调用。')],boundary:'当前服务profile没有本地文件provider，不推断用户目录。',href:href('files')},
 {id:'request',title:'原请求与回执',name:'Request · Receipt',description:'原操作输入、派发观察和分步结果。',identity:'serverId · spaceId · requestId · frozen input',relationship:'原请求归属于原身份及反馈；回执必须匹配原范围、操作与输入。',operations:[op('查询原请求回执',space?'待选择保留的原请求':'待选择已准入范围','使用原requestId核对，不重发。')],boundary:'partial与unknown保留原含义；未发现回执不能推断失败或成功。',href:href('recovery')},
 {id:'scope',title:'范围与权限',name:'Space · Project',description:'反馈范围和原生项目分别拥有自己的身份与能力。',identity:'service serverId · actorId · spaceId / Native project',relationship:'服务发现列出已准入Space及其能力；Native项目有独立准入。',operations:[op('核对当前身份与能力','当前已准入','读取当前discovery和明确来源配置。'),op('更换连接与身份','连接设置入口可达','沿唯一ServiceBoundary撤回旧视图。')],boundary:'导航不是授权；每次原生操作仍由provider核验。',href:href('connections')}
 ];
}
