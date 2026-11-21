'use strict';
const icons = {
  brand:'<path d="M3 13c4-10 6 8 10-2s6-5 8-7M4 19c4-6 7 3 11-3l5-5"/><circle cx="4" cy="5" r="1"/>',
  inbox:'<path d="M4 4h16l2 10v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-5zM2 14h6l2 3h4l2-3h6"/>',
  code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
  tool:'<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 22h8m-4-4v4m-4-9 2-2-2-2m5 4h3"/>',
  history:'<path d="M3 12a9 9 0 1 1 2.7 6.4M3 5v7h7m2-4v5l3 2"/>',
  settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="var(--surface)"/><circle cx="15" cy="17" r="2.5" fill="var(--surface)"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>', plus:'<path d="M12 5v14M5 12h14"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  document:'<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10zm0 0v7h7M8 14h8m-8 3h5"/>',
  link:'<path d="m10 13 4-4m-5-2 3-3a4 4 0 0 1 6 6l-3 3m0 4-3 3a4 4 0 0 1-6-6l3-3"/>',
  clipboard:'<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M8 12h8m-8 4h5"/>',
  clip:'<path d="m20 10-8 8a4 4 0 0 1-6-6l8-8a3 3 0 1 1 4 4l-8 8a1.4 1.4 0 1 1-2-2l7-7"/>',
  return:'<path d="M20 12H4m6 6-6-6 6-6"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
  chevron:'<path d="m9 5 7 7-7 7"/>', layers:'<path d="m12 3 10 5-10 5L2 8zm10 9-10 5-10-5m20 4-10 5-10-5"/>',
  send:'<path d="m22 2-7 20-4-9-9-4zm0 0L11 13"/>',
  folder:'<path d="M2 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/>',
  box:'<path d="m12 3 9 5v8l-9 5-9-5V8zm0 9 9-4m-9 4-9-4m9 4v9"/>',
};
const $ = (s, from = document) => from.querySelector(s);
const app = $('#app'), dialog = $('#overlay'), copyDialog = $('#copy-dialog'), toast = $('#toast');
const narrow = matchMedia('(max-width:760px)'), materialModal = matchMedia('(max-width:1269px)');
const esc = (s='') => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const icon = name => '<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
const button = (act, label, {value='', glyph, css='', ico=false, attrs=''}={}) => `<button type="button" class="${css}${ico?' icon':''}" data-action="${act}" data-value="${esc(value)}" data-key="${act}:${esc(value)}" ${ico?`aria-label="${esc(label)}" title="${esc(label)}"`:''} ${attrs}>${glyph?icon(glyph):''}${ico?'':esc(label)}</button>`;
const tag = (s, tone='') => `<span class="tag ${tone}">${esc(s)}</span>`;
const option = (id,label,val) => `<option value="${esc(id)}" ${id===val?'selected':''}>${esc(label)}</option>`;
const empty = (title,body='',action='',g='inbox') => `<div class="empty"><span class="empty-mark">${icon(g)}</span><h3>${title}</h3>${body?`<p class="meta">${body}</p>`:''}${action}</div>`;
const notice = (title,body='',tone='',action='') => `<div class="notice ${tone}" ${tone==='error'?'role="alert"':''}><strong>${title}</strong>${body?`<p>${body}</p>`:''}${action?`<div class="line wrap">${action}</div>`:''}</div>`;
const closeButton = (label='关闭') => button('dismiss',label,{glyph:'close',css:'quiet',ico:true});
const pageNames = {feedback:'反馈',source:'项目源码',tools:'开发工具',history:'历史记录',legacy:'兼容入口'};
const store = {};
function fresh(scope) {
  return {records:structuredClone(scope==='reading'?SAMPLE.feedback:scope==='archive'?[SAMPLE.archive]:[]),
    materials:structuredClone(SAMPLE.materials), selection:{conversation:scope==='reading'?'FB-0248':null,comment:scope==='reading'?'FB-0231':scope==='archive'?'FB-0186':null},
    mode:scope==='reading'?'conversation':'comment', cv:scope==='reading'?'CV-014':'', status:'', query:'', drafts:{}, materialsPicked:{},
    file:scope==='reading'?'bookshelf':'', native:'idle', doc:'', object:'', tab:'state', draft:null,
    recovery:scope==='reading'?'unknown':'none', serial:0, filesSerial:0};
}
const state = {scope:'reading', page:'feedback', list:true, sourceList:true, toolList:true, overlay:null, material:false, legacy:'', legacySubject:'', legacyResource:null, returnKey:'', materialReturnKey:'', queueReturn:'', sourceReturn:'', toolReturn:''};
const caps = () => SAMPLE.scopes[state.scope];
const current = () => store[state.scope] ??= fresh(state.scope);
const byId = id => current().records.find(r=>r.id===id);
const selected = () => byId(current().selection[current().mode]);
const exactContext = resource => Object.entries(current().materials).find(([,m])=>
  m.type==='context' && m.scope===state.scope && m.resource===resource);
const sampleFile = id => SAMPLE.files.find(f=>f.id===id);
const feedbackLink = (id,cv='') => '#/feedback?'+new URLSearchParams({scope:state.scope,feedback:id,...(cv?{conversation:cv}:{})});
const keyNode = key => key && document.querySelector(`[data-key="${CSS.escape(key)}"]`);
function focus(key,fallback) { (keyNode(key)||$(fallback||'#page-title'))?.focus({preventScroll:true}); }
function updateUrl(hash,replace=false) {
  if (location.hash!==hash) history[replace?'replaceState':'pushState'](null,'',hash||location.pathname+location.search);
}
function notify(message) {
  clearTimeout(notify.timeout);
  toast.textContent=message;
  if (toast.showPopover) {
    toast.setAttribute('popover','manual');
    if (!toast.matches(':popover-open')) toast.showPopover();
  } else toast.classList.add('visible');
  notify.timeout=setTimeout(()=>{ if(toast.matches(':popover-open')) toast.hidePopover(); toast.classList.remove('visible'); },4000);
}
function go(page,refreshUrl=true) {
  state.page=page; state.material=false; state.overlay=null;
  if (refreshUrl) {
    const feedback=state.page==='feedback' && !state.list && selected();
    const cv=current().mode==='conversation'?current().cv:'';
    updateUrl(feedback?feedbackLink(feedback.id,cv):'#/'+page+'?'+new URLSearchParams({scope:state.scope}));
  }
  render(); focus('', '#page-title');
}
function readRoute(initial=false) {
  const [route,qs='']=(location.hash.replace(/^#\/?/,'')||'feedback').split('?');
  const [page,oldId]=route.split('/');
  const params=new URLSearchParams(qs);
  if (Object.hasOwn(SAMPLE.scopes,params.get('scope'))) state.scope=params.get('scope');
  const aliases={overview:'feedback',files:'source',inspection:'tools','service-inspection':'tools',settings:'feedback',connections:'feedback'};
  let next=aliases[page] || page;
  const address = value => value?.match(/(?:^|\/)(FB-\d+)(?:\.ya?ml)?$/)?.[1] || value;
  let subject=address(params.get('feedback')||params.get('annotation')||oldId);
  state.legacySubject=address(params.get('fromFeedback'))||'';
  state.legacyResource=page==='contexts'?params.get('resource'):null;
  state.overlay=null; state.material=false; state.list=true;
  if(next==='source'&&caps().source==='ready'&&params.has('sourcePath')) {
    const file=SAMPLE.files.find(f=>f.path===params.get('sourcePath'));
    if(file) {current().file=file.id; state.sourceList=false;}
    else {state.legacy='file-missing';next='legacy';}
  }
  if(next==='tools'&&params.get('view')==='history') next='history';
  if (['contexts','recovery','resources'].includes(page) || !Object.hasOwn(pageNames,next)) { state.legacy=page; next='legacy'; }
  if (next==='source'&&caps().source==='unconfigured') { state.legacy='source';next='legacy'; }
  if (next==='history'&&!caps().history) { state.legacy='history';next='legacy'; }
  if (state.legacyResource!==null) {
    const parent=byId(state.legacySubject), [materialId]=exactContext(state.legacyResource)||[];
    if (materialId && parent && allMaterials(parent).includes(materialId)) {
      next='feedback'; subject=parent.id;
      current().materialsPicked[subject]=materialId;
      state.material=true; state.materialReturnKey='materials:';
    }
  }
  if(next==='feedback' && subject) {
    if(byId(subject)) {
      const cv=SAMPLE.conversations.find(v=>v.members.includes(subject) &&
        (v.id===params.get('conversation') || (state.material&&!params.has('conversation'))));
      current().mode=cv?'conversation':'comment'; current().cv=cv?.id||current().cv;
      current().selection[current().mode]=subject; state.list=false;
      state.queueReturn=cv?'conversation:'+cv.id:'feedback:'+subject;
    } else {state.legacy='feedback-missing';next='legacy';}
  }
  state.page=next;
  if(['settings','connections'].includes(page)) state.overlay='settings';
  if (!initial) { render(); if (!dialog.open) focus('', state.material?'#material-title':'#page-title'); }
}
function navList() {
  const pages=[['feedback','inbox'],...(caps().source!=='unconfigured'?[['source','code']]:[]),['tools','tool'],...(caps().history?[['history','history']]:[])];
  return '<nav class="nav-list" aria-label="工作区">'+pages.map(([p,glyph])=>button('go',pageNames[p],{value:p,glyph,css:'quiet',attrs:state.page===p?'aria-current="page"':''})).join('')+'</nav>';
}
function shell(page) {
  return `<div class="shell" data-ui-layout="WorkbenchShell">
    <aside class="nav desktop-nav" data-ui-block="WorkspaceNav">
      <div class="brand"><span class="brand-mark">${icon('brand')}</span><span>DancingAI<br><small>Workbench</small></span></div>
      <p class="nav-caption">工作区</p>${navList()}
      <div class="nav-foot meta"><span class="dot muted"></span><span>本地交互样本</span></div>
    </aside>
    <header class="topbar">
      <div class="line min"><span class="mobile-only">${button('nav','打开工作区导航',{glyph:'menu',css:'quiet',ico:true})}</span>
      <span class="truncate crumb"><span class="desktop-only">Workbench&nbsp; / &nbsp;</span><b>${pageNames[state.page]}</b></span><small class="mobile-only sample-badge">样本</small></div>
      <div class="line top-actions">
        ${button('scope',caps().name,{attrs:'aria-haspopup="dialog"',css:'scope-trigger'})}
        ${button('settings','连接设置',{glyph:'settings',ico:true,attrs:'aria-haspopup="dialog"'})}
      </div>
    </header>
    <main id="work" tabindex="-1">${page}</main>
  </div>`;
}
const pageHeader = (name,actions='') => `<header class="page-header"><h1 id="page-title" tabindex="-1">${name}</h1><div class="line">${actions}</div></header>`;
const scroll = (name,cl,body) => `<div class="scroll ${cl}" data-scroll="${esc(name)}">${body}</div>`;
function statusOptions(status, all=false) {
  return (all?option('','全部状态',status):'')+Object.entries(SAMPLE.statuses).map(([id,label])=>option(id,label,status)).join('');
}
function queueItems() {
  const m=current(), query=m.query.trim().toLowerCase();
  if(caps().feedback==='error') return empty('暂时无法读取反馈','检查当前连接后重试。',button('refresh-feedback','重试'));
  const pass = r => r && (!m.status||r.status===m.status) && (!query||[r.title,r.body,r.id].some(text=>text.toLowerCase().includes(query)));
  const groups = m.mode==='conversation'&&state.scope==='reading' ? SAMPLE.conversations.filter(cv=>{
    return cv.members.some(id=>pass(byId(id))) || (query && cv.title.toLowerCase().includes(query) && cv.members.some(id=>!m.status||byId(id).status===m.status));
  }) : [];
  // Comments in a conversation remain individually addressable through an original link.
  const independent=m.mode==='comment'?m.records.filter(r=>pass(r)&&!SAMPLE.conversations.some(c=>c.members.includes(r.id))):[];
  if (!groups.length&&!independent.length) return empty(query||m.status?'没有匹配的反馈':'还没有反馈',query||m.status?'试试其他关键词或状态。':caps().feedback==='read'?'这个范围目前没有可读反馈。':'可以从这里发起第一条反馈。');
  return [
    ...groups.map(cv=>({id:cv.id,title:cv.title,time:cv.time,status:'muted',active:cv.id===m.cv,
      describe:cv.members.length+' 条评论',act:'conversation'})),
    ...independent.map(r=>({...r,active:r.id===selected()?.id,act:'feedback',describe:SAMPLE.statuses[r.status]}))
  ].map(row=>`<button class="queue-row" type="button" data-action="${row.act}" data-key="${row.act}:${row.id}" data-value="${row.id}" aria-current="${row.active}" title="${esc(row.title)} · ${esc(row.describe)}">
    <span class="dot ${row.status}" aria-hidden="true"></span><span class="truncate grow">${esc(row.title)}</span><span class="time">${esc(row.time)}</span></button>`).join('');
}
function queue() {
  const m=current();
  return `<section class="block flex directory" data-ui-block="FeedbackQueue" aria-label="反馈队列">
    <div class="queue-head">
      <div class="segments" data-ui-component="FeedbackCollection">
        ${button('mode','会话',{value:'conversation',attrs:`aria-pressed="${m.mode==='conversation'}"`})}
        ${button('mode','独立评论',{value:'comment',attrs:`aria-pressed="${m.mode==='comment'}"`})}
      </div>
      <div class="filters">
        <label class="line search">${icon('search')}<input type="search" placeholder="搜索反馈" aria-label="搜索反馈" data-key="search" id="filter-query" value="${esc(m.query)}"></label>
        <select id="filter-status" data-key="filter-status" aria-label="筛选普通状态">${statusOptions(m.status,true)}</select>
      </div>
    </div>
    <div class="queue-caption meta"><span>${m.mode==='conversation'?'会话':'评论'}</span><span>创建时间</span></div>
    ${scroll('queue','queue-list','<div id="queue-items">'+queueItems()+'</div>')}
  </section>`;
}
function recovery(r) {
  const m=current();
  if (r.id!==SAMPLE.recovery.subject||m.recovery==='none') return '';
  const ok=m.recovery==='confirmed';
  return `<div data-ui-block="ActionRecovery" class="related">${notice(ok?'原状态请求已确认':'状态更新结果未知',ok?'原回执已确认；这条反馈的普通状态已更新为「已处理」。':'只查询原请求的回执。核对前保留原状态，不重新提交。',ok?'good':'warn',ok?'':button('lookup','核对结果'))}</div>`;
}
function composer(r) {
  if(caps().feedback!=='write') return `<div class="composer" data-ui-block="ReplyComposer"><span class="meta">只读权限 · 可查看反馈，不能回复或改状态</span></div>`;
  const d=current().drafts[r.id]||{text:'',materials:[]};
  return `<form class="composer" id="reply-form" data-ui-block="ReplyComposer">
    <textarea class="editor" id="reply-text" data-key="reply-text" aria-label="回复草稿" placeholder="写回复…">${esc(d.text)}</textarea>
    ${d.materials.length?`<div class="attach-list">${d.materials.map(mid=>`<div class="line attach-line">${icon('clip')}<span class="grow truncate">${esc(current().materials[mid].name)}</span>${button('remove-reply-file','移除附件',{value:mid,glyph:'close',ico:true,css:'quiet'})}</div>`).join('')}</div>`:''}
    <div class="composer-actions">
      <input type="file" id="file-input" accept="image/*,text/plain,.json,.md,.txt,.log" hidden>
      ${button('attach','添加回复附件',{glyph:'plus',ico:true})}
      <button class="primary" data-key="reply-send" type="submit" ${d.text.trim()||d.materials.length?'':'disabled'}>${icon('send')}发送回复</button>
    </div>
  </form>`;
}
const person = (p,isReply=false) => `<div class="record-head"><span class="avatar ${isReply?'reply':''}" aria-hidden="true">${esc(p.initials)}</span><div class="min"><b>${esc(p.author)}</b><div class="meta truncate">${esc(p.time)}${p.target?' · '+esc(p.target):''}</div></div></div>`;
function subject() {
  const r=selected(), m=current();
  if(!r||caps().feedback==='error') return `<section class="block reader empty">${empty('选择一条反馈','打开队列中的条目阅读原反馈。')}</section>`;
  const cv=m.mode==='conversation'?SAMPLE.conversations.find(v=>v.id===m.cv):null;
  const replies=r.replies;
  const materialIds=allMaterials(r);
  const blocked=caps().feedback!=='write'||(r.id===SAMPLE.recovery.subject&&m.recovery==='unknown');
  return `<article class="block flex reader" data-ui-block="FeedbackDetail" aria-labelledby="subject-title">
    <header class="block-header subject-head" data-ui-component="FeedbackSubjectHeader">
      <div class="subject-title-row">
        <span class="mobile-only">${button('back-feedback','返回反馈队列',{glyph:'return',ico:true,css:'back quiet'})}</span>
        <h2 class="truncate grow" id="subject-title" tabindex="-1" title="${esc(r.title)}">${esc(r.title)}</h2>
        <div class="line subject-tools">
          <select id="feedback-status" data-key="feedback-status" aria-label="普通状态" ${blocked?'disabled':''}>${statusOptions(r.status)}</select>
          ${button('copy-link','复制反馈链接',{glyph:'link',ico:true,css:'quiet'})}
          ${button('copy-agent','复制 Agent 上下文',{glyph:'clipboard',ico:true,css:'quiet'})}
          ${button('materials','材料',{glyph:'clip',value:'',attrs:`aria-expanded="${state.material}" aria-label="材料（${materialIds.length}）"`,css:state.material?'material-active':''})}
        </div>
      </div>
      ${cv&&cv.members.length>1?`<div class="line conversation-context"><span class="meta grow truncate">${esc(cv.title)} · ${cv.members.length} 条评论</span><select id="member" data-key="member" aria-label="选择会话原评论">${cv.members.map((id,i)=>option(id,`第 ${i+1} 条 · ${id}`,r.id)).join('')}</select></div>`:''}
    </header>
    ${scroll('subject:'+r.id,'subject-reading',`
      ${person(r)}<p class="body-text">${esc(r.body)}</p>
      ${r.materials.includes('saved-context')?`<div class="related">${button('materials','已保存现场',{value:'saved-context',glyph:'layers'})}</div>`:''}
      ${recovery(r)}
      <section class="discussion" data-ui-component="FeedbackDiscussion">
        <h3>讨论 <span class="meta">${replies.length}</span></h3>
        ${replies.length?replies.map(p=>`<article class="reply-item">${person(p,true)}${p.body?`<p class="body-text">${esc(p.body)}</p>`:''}${(p.materials||[]).length?`<div class="line wrap related">${p.materials.map(mid=>button('materials',current().materials[mid].name,{value:mid,glyph:'clip'})).join('')}</div>`:''}</article>`).join(''):'<p class="meta">还没有回复</p>'}
      </section>`)}
    ${composer(r)}
  </article>`;
}
function allMaterials(r) { return [...new Set([...r.materials,...r.replies.flatMap(p=>p.materials||[])])]; }
function materialPreview(m) {
  return `<section class="material-preview" data-ui-component="MaterialPreview" aria-label="选中材料" aria-live="polite">
      <h3>${esc(m.name)}</h3><div class="meta">${esc(m.detail)}</div>
      ${m.target?`<p>${esc(m.target)}</p>`:''}
      ${m.media?`<img class="media" src="${esc(m.media)}" alt="${esc(m.alt||'Reading Room 书架筛选重建示意')}">`:''}
      ${m.content!==undefined?`<pre>${esc(m.content)}</pre>`:''}
      ${!m.media && m.content===undefined?notice('无可预览内容','保留了本地样本的附件名称。'):''}
    </section>`;
}
function materialBody() {
  const r=selected();
  if (!r) return '';
  const ids=allMaterials(r), m=current();
  if(!ids.length) return empty('没有关联材料','此反馈没有附件或已保存现场。','','clip');
  const mid=ids.includes(m.materialsPicked[r.id])?m.materialsPicked[r.id]:ids[0], selectedMaterial=m.materials[mid];
  const choices=type=>ids.filter(id=>m.materials[id].type===type).map(id=>button('pick-material',m.materials[id].name,{value:id,glyph:type==='context'?'layers':'document',css:'material-choice',attrs:`aria-pressed="${id===mid}"`})).join('');
  const attachments=choices('attachment'), contexts=choices('context');
  return `<div class="material-body">
    ${attachments?`<div class="material-choices"><h3>附件</h3>${attachments}</div>`:''}
    ${contexts?`<div class="material-choices"><h3>已保存现场</h3>${contexts}</div>`:''}
    ${materialPreview(selectedMaterial)}
  </div>`;
}
function materialRail() {
  return `<aside class="block flex material-rail" data-ui-block="MaterialReader" aria-label="材料"><header class="block-header"><h2 id="material-title" tabindex="-1">材料</h2>${closeButton('关闭材料')}</header>${scroll('materials','block-body',materialBody())}</aside>`;
}
function feedbackPage() {
  const hasReader=state.material&&!materialModal.matches;
  return `<div class="page" data-ui-page="feedback">
    ${pageHeader('反馈',caps().feedback==='write'?button('new','新建反馈',{glyph:'plus',css:'primary'}):caps().feedback==='read'?tag('只读'):'')}
    <div class="workspace-grid ${hasReader?'with-material':''}" data-view="${state.list?'list':'detail'}" data-ui-layout="FeedbackWorkspace">
      ${queue()}${subject()}${hasReader?materialRail():''}
    </div>
  </div>`;
}
function codeLines(text) {
  return '<div class="source-code mono">'+text.split('\n').map((line,i)=>`<div class="code-line"><span class="n" aria-hidden="true">${i+1}</span><code>${esc(line)||' '}</code></div>`).join('')+'</div>';
}
function sourcePage() {
  const m=current(), f=caps().source==='ready'?sampleFile(m.file):null;
  const group=(name,files)=>`<p class="line file-group">${icon('folder')}${name}</p>`+files.map(file=>
    button('file',file.path.split('/').pop(),{value:file.id,glyph:'document',css:'queue-row',attrs:`aria-current="${file.id===m.file}" title="${esc(file.path)}"`})).join('');
  const files=caps().source==='ready'?group('src / bookshelf',SAMPLE.files.filter(f=>f.path.startsWith('src/')))+group('项目根目录',SAMPLE.files.filter(f=>!f.path.startsWith('src/')))
    :caps().source==='error'?empty('源码目录读取失败','来源已配置，但此演练样本返回读取错误。',button('retry-source','重试读取'),'folder')
    :empty('未找到文件','来源已连接，目前没有可读文件。','','folder');
  return `<div class="page" data-ui-page="source">
    ${pageHeader('项目源码', tag('只读'))}
    <div class="workspace-grid source-layout" data-ui-layout="SourceWorkspace" data-view="${state.sourceList?'list':'detail'}">
      <section class="block flex directory" data-ui-block="SourceTree">
        <header class="block-header"><h2>项目文件</h2>${caps().source==='ready'?tag('4 个文件'):''}</header>${scroll('files','queue-list',files)}
      </section>
      <article class="block flex reader" data-ui-block="SourceReader">
        ${f?`<header class="block-header source-head">
          <div class="line grow min"><span class="mobile-only">${button('back-source','返回源码目录',{glyph:'return',ico:true,css:'quiet back'})}</span>
          <div class="min"><h2 id="file-title" tabindex="-1" class="truncate" title="${esc(f.path)}">${esc(f.path)}</h2>
            <p class="meta mono">${esc(f.version)} · ${esc(f.language)}</p></div></div>
          ${button('draft-file','反馈此文件',{glyph:'plus',css:'primary',attrs:'aria-haspopup="dialog"'})}</header>
          ${scroll('source:'+f.id,'',codeLines(f.body))}`:empty('选择源码文件','这里显示已读版本。','','code')}
      </article>
    </div>
  </div>`;
}
function admitButton() { return button('admit-native','使用样本身份准入',{css:'primary'}); }
function sessionBody() {
  const m=current(), mode=caps().native;
  if (m.native==='idle') return mode==='authenticated'
    ?notice('检查尚未准入','认证模式需要独立的 Native 准入。','warn',admitButton())
    :notice('尚未连接','连接后发现当前范围的本地文档。','',button('connect','连接样本文档',{css:'primary'}));
  if(mode==='error') return notice('无法连接检查端','检查当前范围与检查端，再重试。','error',button('connect','重试连接')+button('settings','查看连接设置'));
  if(mode==='empty') return empty('已连接，暂无在线文档','打开一个支持检查的页面后，再刷新发现。',button('connect','刷新文档'),'tool');
  const docs=mode==='authenticated'?SAMPLE.documents.filter(d=>d.id==='doc-reader'):SAMPLE.documents;
  const doc=docs.find(d=>d.id===m.doc);
  return `<div class="control-stack">
    <label for="native-doc">在线文档</label><select id="native-doc" data-key="native-doc">${option('','选择文档',m.doc)}${docs.map(d=>option(d.id,d.title,m.doc)).join('')}</select>
    ${doc?`<p class="meta mono">${esc(doc.path)}</p><h3>组件</h3><div class="queue-list">${doc.components.map(name=>button('component',name,{value:name,glyph:'box',css:'queue-row',attrs:`aria-current="${name===m.object}"`})).join('')}</div>`:'<p class="meta">选择一份文档以读取组件。</p>'}
  </div>`;
}
function inspector() {
  const m=current(), obj=SAMPLE.objects[m.object], doc=SAMPLE.documents.find(d=>d.id===m.doc);
  if(!obj||!doc) return empty('选择组件','从已连接的文档中选择一个组件。','','box');
  const allowState=Boolean(obj.state), allowFile=Boolean(obj.file), ready=m.tab==='state'?allowState:allowFile;
  const body=m.tab==='state'?obj.state:allowFile?sampleFile(obj.file).body:undefined;
  return `<header class="block-header source-head">
      <div class="line min grow"><span class="mobile-only">${button('back-tools','返回文档与组件',{glyph:'return',ico:true,css:'quiet back'})}</span><h2 id="object-title" tabindex="-1" class="truncate">${esc(m.object)}</h2></div>
      ${caps().feedback==='write'?button('draft-native','反馈此组件',{glyph:'plus',css:'primary',attrs:'aria-haspopup="dialog"'}):tag('反馈只读')}
    </header>
    ${scroll('native:'+m.object,'block-body',`<div class="tool-preview">
      <section>
        <p class="meta runtime-label">${esc(doc.title)} · 所选组件</p>
        <div class="notice">
          <div class="line mono wrap">${esc(doc.path)}${m.object!==doc.components[0]?icon('chevron')+esc(doc.components[0]):''}${icon('chevron')}<strong>${esc(m.object)}</strong></div>
          <p class="meta mono">${esc(doc.id)}</p>
        </div>
      </section>
      <section class="read-panel">
        <div class="segments" aria-label="组件读取">
          ${button('native-tab','状态',{value:'state',attrs:`aria-pressed="${m.tab==='state'}"`})}
          ${button('native-tab','源码',{value:'source',attrs:`aria-pressed="${m.tab==='source'}"`})}</div>
        ${ready?`<p class="meta">${m.tab==='state'?'当前文档 · 只读状态':esc(sampleFile(obj.file).path+' · '+sampleFile(obj.file).version)}</p><pre>${esc(body)}</pre>`
        :notice(m.tab==='state'?'该组件未提供可读状态':'该组件未提供可读源码','可切换到另一个读取面。','warn')}
      </section></div>`)}
  `;
}
function toolsPage() {
  const m=current(), mode=caps().native, active=m.native!=='idle';
  return `<div class="page" data-ui-page="tools" data-ui-block="DeveloperTools">
    ${pageHeader('开发工具',tag(mode==='authenticated'?'认证模式':'Local 模式','accent'))}
    <div class="tools" data-ui-layout="NativeWorkspace" data-view="${state.toolList?'list':'detail'}">
      <section class="block flex directory" data-ui-block="NativeSessionPicker">
        <header class="block-header"><h2>在线检查</h2></header>
        <div class="tool-meta line"><span class="dot ${active&&mode!=='error'?'ready':active?'warn':'muted'}"></span>
        <span class="meta">${!active?'未连接':mode==='error'?'连接失败':mode==='authenticated'?'样本身份已准入':'已连接本地样本'}</span></div>
        ${scroll('sessions','block-body',sessionBody())}
      </section>
      <article class="block flex reader" data-ui-block="NativeObjectInspector">${inspector()}</article>
    </div>
  </div>`;
}
function historyPage() {
  const h=SAMPLE.history, canRead=current().native==='connected';
  return `<div class="page" data-ui-page="history">
    ${pageHeader('历史记录',tag('认证历史','accent'))}
    <div class="block legacy stack" data-ui-block="HistoryReader">
      ${canRead?`<div class="meta mono">${h.id} · ${h.time}</div><h2>${h.title}</h2><p>${h.body}</p><div>${button('feedback','查看原反馈',{value:h.basis,glyph:'return'})}</div>`
      :notice('历史读取需要准入','当前范围配置了认证历史，但还未获准读取。','warn',button('go','前往开发工具准入',{value:'tools',glyph:'tool'}))}
    </div>
  </div>`;
}
function legacyPage() {
  const legacy=state.legacy, original=state.legacySubject&&byId(state.legacySubject);
  if (legacy==='contexts' && state.legacyResource!==null) {
    const [,material]=exactContext(state.legacyResource)||[];
    return `<div class="page" data-ui-page="legacy">
      ${pageHeader('兼容入口')}
      <section class="block legacy stack scroll" data-ui-block="LegacyDestination">
        <h2>${material?'原现场':'原现场不可读'}</h2>
        <pre>${esc(state.legacyResource||'（空地址）')}</pre>
        ${material?materialPreview(material):'<p>当前范围的本地样本无法读取此地址。</p>'}
        <div class="line wrap">${original?button('open-context-parent','打开原反馈',{glyph:'return'}):button('go','返回反馈',{value:'feedback',glyph:'return'})}</div>
      </section>
    </div>`;
  }
  const docs={
    contexts:['现场材料随反馈读取',state.legacySubject&&!original?'旧链接的原反馈不在当前范围的本地样本中。':'打开原反馈后可以查看关联材料。这个样本没有单独的现场目录。',
      original?button('open-context-parent','打开原反馈'):state.legacySubject||!byId('FB-0248')?'':button('open-original','打开带现场的样本反馈')],
    recovery:['从原反馈核对操作','待核对项在原反馈内，可以从连接设置找到本窗口留存的请求。',button('settings','打开连接设置')],
    resources:['资源与能力已移至设置','在连接设置查看当前范围、身份及可用供给。',button('settings','查看可用能力')],
    files:['当前范围未配置项目源码','选择有源码供给的范围，或返回反馈。',button('scope','切换范围')],
    source:['当前范围未配置项目源码','选择有源码供给的范围，或返回反馈。',button('scope','切换范围')],
    'file-missing':['未找到原文件','该路径不在当前已配置的本地样本来源。',button('go','打开项目源码',{value:'source'})],
    history:['当前范围没有历史供给','认证历史或本机副本有独立读取入口；本范围未配置。',button('scope','切换范围')],
    'feedback-missing':['未找到原反馈','该身份不在当前本地样本范围，无法打开原主体。',button('scope','核对范围')],
  };
  const [title,body,action]=docs[legacy]||['旧地址在本样本中不可读','可进入反馈工作区继续操作。',''];
  return `<div class="page" data-ui-page="legacy">
    ${pageHeader('兼容入口')}
    <div class="block legacy stack" data-ui-block="LegacyDestination"><h2>${title}</h2><p>${body}</p>
    <div class="line wrap">${action}${button('go','返回反馈',{value:'feedback',glyph:'return'})}</div></div>
  </div>`;
}
function settings() {
  const c=caps(), m=current();
  const sourceText={ready:'已提供 · 只读',empty:'已提供 · 暂无文件',unconfigured:'未配置',error:'已提供 · 读取失败'};
  return `<div class="stack" data-ui-block="ConnectionSettings">
    <dl class="facts">
      <div><dt>连接</dt><dd>${tag(c.feedback==='error'?'读取异常':'本地样本',c.feedback==='error'?'warn':'good')}</dd></div>
      <div><dt>当前范围</dt><dd>${c.name}</dd></div>
      <div><dt>当前身份</dt><dd class="mono">${state.scope==='archive'?'member:archive-reader':'service:reading-room-sample'}</dd></div>
      <div><dt>反馈权限</dt><dd>${c.feedback==='write'?'可读写（模拟）':c.feedback==='read'?'只读':'暂不可读取'}</dd></div>
      <div><dt>项目源码</dt><dd>${sourceText[c.source]}</dd></div>
      <div><dt>在线检查</dt><dd>${c.native==='authenticated'?(m.native==='connected'?'样本认证已准入':'认证模式 · 尚未准入'):'Local 模式'}</dd></div>
      <div><dt>历史记录</dt><dd>${c.history?'已配置认证读者':'未配置'}</dd></div>
    </dl>
    ${m.recovery==='unknown'?notice('1 项原请求待核对','状态更新 · FB-0245','warn',button('recover-original','回到原反馈')):''}
    <div class="line wrap">${button('go','打开开发工具',{value:'tools',glyph:'tool'})}${button('scope','切换范围')}${button('confirm-reset','重置样本')}</div>
  </div>`;
}
function scopeSelector() {
  return `<div class="settings-choice">${Object.entries(SAMPLE.scopes).map(([id,c])=>button('choose-scope',c.name,{value:id,glyph:'layers',css:'material-choice',attrs:`aria-pressed="${state.scope===id}"`})).join('')}</div><p class="meta">范围之间隔离选中项、草稿和样本结果。</p>`;
}
function newDraft(source) {
  return {title:'',text:'',origin:source||null};
}
function fileOrigin(f) {
  return {type:'source',name:f.path.split('/').pop()+' · '+f.version,detail:'已读源码快照 · '+f.path,content:f.body,target:f.path};
}
function nativeOrigin() {
  const m=current(), doc=SAMPLE.documents.find(d=>d.id===m.doc), obj=SAMPLE.objects[m.object], file=sampleFile(obj.file);
  const value=m.tab==='state'?obj.state:file?.body;
  return {type:'native',name:m.object+' · 组件材料',detail:'在线检查样本 · '+doc.title,
    target:doc.title+' / '+m.object,
    content:[doc.id+' · '+doc.path+' › '+m.object, value?(m.tab==='source'?'已读源码 '+file.path+' @ '+file.version:'已读状态')+'\n'+value:'仅包含所选组件身份'].join('\n\n')};
}
function draftBody() {
  const d=current().draft;
  return `<form class="stack" id="draft-form" data-ui-block="FeedbackDraft">
    <label class="stack">标题<input id="draft-title" data-key="draft-title" placeholder="概括反馈" value="${esc(d.title)}" required></label>
    <label class="stack">反馈内容<textarea id="draft-body" data-key="draft-body" class="editor" rows="4" placeholder="写下问题或建议…" required>${esc(d.text)}</textarea></label>
    ${d.origin?`<div class="line attach-line">${icon(d.origin.type==='source'?'code':'box')}<div class="grow min"><h3 class="truncate" title="${esc(d.origin.name)}">${esc(d.origin.name)}</h3><p class="meta">${esc(d.origin.detail)}</p></div></div>`:''}
    ${d.origin?.type==='native'?'<p class="meta">模拟 Workbench 交接：只附组件身份与所选读取面的可读文本。</p>':''}
    <div class="line wrap"><button type="submit" class="primary">提交样本反馈</button>${button('dismiss','保留草稿')}</div>
  </form>`;
}
function openDraft(origin=null, trigger='') {
  const m=current();
  if(caps().feedback!=='write') return;
  if(!m.draft || m.draft.origin?.name!==origin?.name || m.draft.origin?.detail!==origin?.detail || m.draft.origin?.content!==origin?.content) {
    m.savedDrafts ??= {};
    const draftKey = o => o ? [o.name,o.detail,o.content].join('|') : 'blank';
    if(m.draft) m.savedDrafts[draftKey(m.draft.origin)]=m.draft;
    m.draft=m.savedDrafts[draftKey(origin)]||newDraft(origin);
  }
  openOverlay('draft',trigger);
}
function overlayContent() {
  const kind=state.overlay || (state.material&&materialModal.matches?'materials':'');
  const views={
    nav:['工作区导航',navList(),'WorkspaceNav'],
    settings:['连接设置',settings()],
    scope:['切换范围',scopeSelector()],
    materials:['材料',state.material?materialBody():'','MaterialReader'],
    draft:['新建反馈',current().draft?draftBody():''],
    reset:['重置本地样本','<p>将清除本次页面中的草稿、选中项和模拟操作结果。</p><div class="line">'+button('reset','重置',{css:'primary'})+button('dismiss','取消')+'</div>'],
  };
  return views[kind]&&[kind,...views[kind]];
}
function render({keepFocus=false}={}) {
  const active=document.activeElement, key=active?.dataset.key;
  const caret=key && (active instanceof HTMLTextAreaElement || active.type==='search'||active.type==='text')?[active.selectionStart,active.selectionEnd]:null;
  const m=current();
  m.scroll ??={};
  for(const frame of document.querySelectorAll('[data-scroll]')) {
    if(frame.getClientRects().length) {
      const owner=store[frame.closest('[data-render-scope]')?.dataset.renderScope];
      if(owner) (owner.scroll??={})[frame.dataset.scroll]=frame.scrollTop;
    }
  }
  app.dataset.renderScope=state.scope;
  const pages={feedback:feedbackPage,source:sourcePage,tools:toolsPage,history:historyPage,legacy:legacyPage};
  app.innerHTML=shell(pages[state.page]());
  const view=overlayContent(), previous=dialog.dataset.kind;
  if (view) {
    const [kind,title,body,block]=view;
    dialog.dataset.kind=kind; dialog.dataset.renderScope=state.scope;
    dialog.innerHTML=`<header class="block-header"><h2 id="overlay-title" tabindex="-1">${title}</h2>${closeButton(kind==='materials'?'关闭材料':'关闭')}</header>
    <div class="dialog-body" data-scroll="dialog-${kind}" ${block?`data-ui-block="${block}"`:''}>${body}</div>`;
    if(!dialog.open) dialog.showModal();
    if(previous!==kind) $('#overlay-title').focus({preventScroll:true});
  } else if(dialog.open) { dialog.close(); delete dialog.dataset.kind; }
  for(const frame of document.querySelectorAll('[data-scroll]')) if(m.scroll[frame.dataset.scroll]) frame.scrollTop=m.scroll[frame.dataset.scroll];
  if(keepFocus && key) {
    const next=keyNode(key);
    if(next) {
      next.focus({preventScroll:true});
      if(caret&&typeof next.setSelectionRange==='function') next.setSelectionRange(...caret);
    }
  }
}
function openOverlay(kind,trigger) {
  state.returnKey=state.overlay?state.returnKey:trigger;
  state.overlay=kind; render();
}
function dismiss() {
  const isMaterial=!state.overlay&&state.material;
  if(state.overlay) state.overlay=null;
  else state.material=false;
  render();
  const key=isMaterial?'materialReturnKey':'returnKey';
  focus(state[key],isMaterial?'#subject-title':'#page-title');
  state[key]='';
}
function toggleMaterials(value,trigger) {
  const r=selected();
  if(!r) return;
  if(state.material&&!value) { dismiss(); return; }
  if(value && allMaterials(r).includes(value)) current().materialsPicked[r.id]=value;
  if(!state.material) state.materialReturnKey=trigger;
  state.material=true; render();
  focus('',materialModal.matches?'#overlay-title':'#material-title');
}
function openFeedback(id,cv='',replace=false,returnKey='') {
  if(!byId(id)) return;
  const m=current(), group=SAMPLE.conversations.find(c=>c.id===cv && c.members.includes(id));
  const mode=group?'conversation':'comment';
  m.mode=mode; m.selection[mode]=id;
  if(group) m.cv=group.id;
  if(returnKey) state.queueReturn=returnKey;
  else state.queueReturn=group?'conversation:'+group.id:'feedback:'+id;
  state.page='feedback'; state.list=false; state.material=false; state.overlay=null;
  updateUrl(feedbackLink(id,group?.id),replace); render(); focus('','#subject-title');
}
function reset() {
  for(const k of Object.keys(store)) delete store[k];
  state.scope='reading'; state.list=state.sourceList=state.toolList=true;
  state.queueReturn=state.sourceReturn=state.toolReturn=state.returnKey=state.materialReturnKey='';
  go('feedback'); notify('已重置本地样本');
}
async function copy(text,success,trigger) {
  try {
    if(!navigator.clipboard) throw Error('clipboard unavailable');
    await navigator.clipboard.writeText(text);
    notify(success);
  } catch {
    const box=$('#copy-text');
    box.value=text; copyDialog.dataset.returnKey=trigger;
    copyDialog.showModal(); box.focus(); box.select();
    // file:// elsewhere may require selecting and copying manually.
    if(document.execCommand('copy')) { copyDialog.close(); notify(success); }
  }
}
function copyAgent(r) {
  const m=current(), cv=m.mode==='conversation'?m.cv:'';
  const materials=allMaterials(r).map(id=>{const a=m.materials[id];return '- '+a.name+' ('+(a.type==='context'?'已保存现场':'附件')+')\n  '+a.detail;});
  return [`# ${r.id} · ${r.title}`, '本地交互样本 · '+caps().name, new URL(feedbackLink(r.id,cv),location.href).href,
    '普通状态：'+SAMPLE.statuses[r.status],r.body,
    ...r.replies.map(p=>`${p.author} (${p.time})：${p.body}`),
    ...(materials.length?['材料：\n'+materials.join('\n')]:[])].join('\n\n');
}
const replyDraft = r => current().drafts[r.id] ??= {text:'',materials:[]};
const sampleTime = m => '11-18 11:'+String(10+(++m.serial)).padStart(2,'0');
const handlers = {
  go: v=>go(v),
  nav: (_,k)=>openOverlay('nav',k),
  settings: (_,k)=>openOverlay('settings',k),
  scope: (_,k)=>openOverlay('scope',k),
  'choose-scope': v=>{
    if(v===state.scope) { dismiss(); return; }
    state.scope=v; state.list=state.sourceList=state.toolList=true;
    state.queueReturn=state.sourceReturn=state.toolReturn='';
    go(state.page==='legacy'||(state.page==='source'&&caps().source==='unconfigured')||(state.page==='history'&&!caps().history)?'feedback':state.page);
    notify('已切换到 '+caps().name);
  },
  'confirm-reset': (_,k)=>openOverlay('reset',k),
  reset, dismiss,
  mode: v=>{
    const m=current(); m.mode=v; state.material=false;
    if(!m.selection[v]) m.selection[v]=v==='conversation'?SAMPLE.conversations.find(c=>byId(c.members[0]))?.members[0]:
      m.records.find(r=>!SAMPLE.conversations.some(c=>c.members.includes(r.id)))?.id;
    const r=selected();
    if (!state.list&&r) updateUrl(feedbackLink(r.id,v==='conversation'?m.cv:''),true);
    render({keepFocus:true});
  },
  conversation: (v,k)=>{
    const m=current(), c=SAMPLE.conversations.find(g=>g.id===v);
    const id=m.conversationMember?.[v] || (m.status&&c.members.find(id=>byId(id).status===m.status)) || c.members[0];
    openFeedback(id,v,false,k);
  },
  feedback: (v,k)=>openFeedback(v,'',false,k),
  'open-original': ()=>openFeedback('FB-0248','CV-014'),
  'open-context-parent': ()=>{
    const id=state.legacySubject, cv=SAMPLE.conversations.find(c=>c.members.includes(id));
    openFeedback(id,cv?.id||'');
  },
  'recover-original': ()=>openFeedback(SAMPLE.recovery.subject,'CV-011'),
  'back-feedback': ()=>{
    state.list=true; state.material=false;
    updateUrl('#/feedback?'+new URLSearchParams({scope:state.scope}),true); render();
    focus(state.queueReturn,'#filter-query');
  },
  'refresh-feedback': ()=>notify('读取仍失败 · 可从连接设置切换范围'),
  lookup: ()=>{
    const r=selected(), m=current();
    if(r?.id!==SAMPLE.recovery.subject||m.recovery!=='unknown') return;
    r.status=SAMPLE.recovery.targetStatus; m.recovery='confirmed';
    render(); focus('feedback-status','#subject-title'); notify('已核对原请求 · 样本回执已确认');
  },
  materials: (v,k)=>toggleMaterials(v,k),
  'pick-material': v=>{ current().materialsPicked[selected().id]=v; render({keepFocus:true}); },
  'copy-link': (_,k)=>{
    const m=current();
    copy(new URL(feedbackLink(selected().id,m.mode==='conversation'?m.cv:''),location.href).href,'已复制样本反馈链接',k);
  },
  'copy-agent': (_,k)=>copy(copyAgent(selected()),'已复制 Agent 上下文',k),
  attach: ()=>$('#file-input').click(),
  'remove-reply-file': v=>{const d=replyDraft(selected()); d.materials=d.materials.filter(id=>id!==v); render(); focus('attach:');},
  new: (_,k)=>openDraft(null,k),
  file: (v,k)=>{current().file=v; state.sourceList=false; state.sourceReturn=k; render(); focus('','#file-title');},
  'back-source': ()=>{state.sourceList=true; render(); focus(state.sourceReturn,'#page-title');},
  'draft-file': (_,k)=>{const f=sampleFile(current().file); if(f&&caps().source==='ready') openDraft(fileOrigin(f),k);},
  'retry-source': ()=>notify('源码目录读取仍失败 · 当前演练样本'),
  connect: ()=>{current().native='connected'; render(); focus('native-doc','#page-title');},
  'admit-native': ()=>{current().native='connected'; render(); focus('native-doc','#page-title');},
  component: (v,k)=>{current().object=v; current().tab='state'; state.toolList=false; state.toolReturn=k; render(); focus('','#object-title');},
  'back-tools': ()=>{state.toolList=true; render(); focus(state.toolReturn,'#native-doc');},
  'native-tab': v=>{current().tab=v; render({keepFocus:true});},
  'draft-native': (_,k)=>{if(current().object) openDraft(nativeOrigin(),k);},
};
document.addEventListener('click',e=>{
  const btn=e.target.closest('button[data-action]');
  if(btn&&!btn.disabled && Object.hasOwn(handlers,btn.dataset.action)) handlers[btn.dataset.action](btn.dataset.value,btn.dataset.key);
  if(e.target===dialog && dialog.open) {
    const box=dialog.getBoundingClientRect();
    if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom) dismiss();
  }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&state.material&&!dialog.open&&!copyDialog.open) {dismiss();return;}
  if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&e.key.toLowerCase()==='k'&&!dialog.open&&!copyDialog.open) {
    e.preventDefault();
    openOverlay('nav', document.activeElement?.dataset.key||'');
  }
});
dialog.addEventListener('cancel',e=>{e.preventDefault(); dismiss();});
$('#copy-close').addEventListener('click',()=>copyDialog.close());
copyDialog.addEventListener('close',()=>focus(copyDialog.dataset.returnKey,'#subject-title'));
document.addEventListener('input',e=>{
  const {id,value}=e.target, m=current();
  if(id==='filter-query') {m.query=value; $('#queue-items').innerHTML=queueItems();}
  if(id==='reply-text'&&selected()) {
    const d=replyDraft(selected()); d.text=value;
    $('#reply-form button[type=submit]').disabled=!d.text.trim()&&!d.materials.length;
  }
  if(id==='draft-title') m.draft.title=value;
  if(id==='draft-body') m.draft.text=value;
});
document.addEventListener('change',async e=>{
  const {id,value}=e.target, m=current(), r=selected();
  if(id==='filter-status') {m.status=value; $('#queue-items').innerHTML=queueItems();}
  if(id==='member') {
    (m.conversationMember??={})[m.cv]=value;
    openFeedback(value,m.cv,true,'conversation:'+m.cv); focus('member');
  }
  if(id==='feedback-status'&&r&&caps().feedback==='write'&&Object.hasOwn(SAMPLE.statuses,value)) {
    r.status=value; render({keepFocus:true}); notify('样本状态已更新 · '+SAMPLE.statuses[value]);
  }
  if(id==='native-doc') {
    m.doc=value; m.object=''; state.toolList=true;
    render({keepFocus:true});
  }
  if(id==='file-input'&&r&&e.target.files.length) {
    const file=e.target.files[0], scope=state.scope;
    if(file.size>2*1024*1024) {notify('样本仅预览 2 MB 以内的文件'); e.target.value=''; return;}
    const image=['image/png','image/jpeg','image/webp','image/gif','image/svg+xml','image/avif'].includes(file.type);
    const text=file.type.startsWith('text/')||file.type==='application/json'||/\.(md|txt|json|log)$/i.test(file.name);
    if(!image&&!text) { notify('请选择可预览的图像或文本'); e.target.value=''; return; }
    try {
      const mid='user-file-'+(++m.filesSerial);
      const preview=image?{media:await new Promise((resolve,reject)=>{
        const reader=new FileReader(); reader.onload=()=>resolve(reader.result); reader.onerror=reject; reader.readAsDataURL(file);
      }),alt:file.name}:{content:await file.text()};
      if(store[scope]!==m) return;
      m.materials[mid]={name:file.name,type:'attachment',detail:'本机选择 · 未上传',...preview};
      (m.drafts[r.id]??={text:'',materials:[]}).materials.push(mid);
      if(state.scope===scope&&selected()?.id===r.id&&state.page==='feedback') {render(); focus('attach:');}
      notify('已附到本地回复草稿');
    } catch {notify('无法读取本机文件'); e.target.value='';}
  }
});
document.addEventListener('submit',e=>{
  e.preventDefault();
  const m=current(), r=selected();
  if(caps().feedback!=='write') return;
  if(e.target.id==='reply-form'&&r) {
    const d=replyDraft(r);
    if(!d.text.trim()&&!d.materials.length) return;
    r.replies.push({author:'样本操作者',initials:'样',time:sampleTime(m),body:d.text.trim(),materials:[...d.materials]});
    delete m.drafts[r.id]; render(); const reading=$('.subject-reading');
    reading.scrollTop=reading.scrollHeight; focus('reply-text'); notify('已添加样本回复');
  }
  if(e.target.id==='draft-form'&&m.draft?.title.trim()&&m.draft?.text.trim()) {
    const d=m.draft, time=sampleTime(m), id='FB-'+(260+m.serial);
    const materials=[];
    if(d.origin) {
      const mid='origin-'+id;
      m.materials[mid]={...d.origin,type:'attachment'}; materials.push(mid);
    }
    m.records.unshift({id,title:d.title.trim(),author:'样本操作者',initials:'样',time,status:'open',target:d.origin?.target||caps().name,
      body:d.text.trim(),materials,replies:[]});
    const oldKey=d.origin?[d.origin.name,d.origin.detail,d.origin.content].join('|'):'blank';
    if(m.savedDrafts) delete m.savedDrafts[oldKey];
    m.draft=null; m.query=''; m.status='';
    openFeedback(id); notify('已创建样本反馈 · '+id);
  }
});
narrow.addEventListener('change',()=>render({keepFocus:true}));
materialModal.addEventListener('change',()=>render({keepFocus:true}));
window.addEventListener('hashchange',()=>{if(location.hash!=='#work') readRoute();});
readRoute(true); render();
