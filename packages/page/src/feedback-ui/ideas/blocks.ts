import {identify, identifyAll, pageIds, selectorKey} from '../../automation.js';
import {createElement, Plus, X, Copy, ListFilter, RefreshCw, Clock3, Paperclip, SlidersHorizontal, MessageSquare} from 'lucide';
import {createButton, createIconButton} from '@dancingai/ui/dom';
import {ideaTitle, ideaText, hostname} from './model.js';
import {promptComments} from '../context-composer/model.js';
import {createSubmissionBlock} from '../context-composer/blocks.js';
import type {Idea} from './contracts.js';
export function createIdeaBlocks(document: Document, actions: {write(): void; view(): void; sent(): void; fresh(): void; close(): void; filter(): void; reload(): void; resources(): void; settings(): void; submit(): void; recover(): void}, ids = pageIds()) {
  const heading = document.createElement('header'), tabs = document.createElement('div');
  tabs.className = 'ideas-tabs hui-tool-tabs'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', '反馈记录');
  const view = createButton(document, {label: '草稿', variant: 'quiet', onClick: actions.view});
  const sent = createButton(document, {label: '已发送', variant: 'quiet', onClick: actions.sent});
  for (const [tab, id, controls] of [[view, 'feedback-drafts-tab', 'feedback-drafts'], [sent, 'feedback-sent-tab', 'feedback-sent']] as const) {
    tab.setAttribute('role', 'tab'); identify(tab, ids(`${controls}-tab`, id)); tab.setAttribute('aria-controls', ids(controls, controls).id);
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); const next = event.key === 'Home' ? view : event.key === 'End' ? sent : tab === view ? sent : view;
      next.focus(); next.click();
    });
  }
  tabs.append(view, sent);
  const fresh = createIconButton(document,{label:'新建草稿',icon:createElement(Plus,{width:18,height:18}),variant:'quiet',onClick:actions.fresh});
  const close = createIconButton(document,{label:'关闭反馈',icon:createElement(X,{width:16,height:16}),variant:'quiet',onClick:actions.close});
  const reload = createIconButton(document,{label:'加载最新草稿',icon:createElement(RefreshCw,{width:16,height:16}),variant:'quiet',onClick:actions.reload}); reload.hidden = true;
  const title = document.createElement('div'); title.className = 'panel-name';
  const name = document.createElement('strong'); name.textContent = '反馈'; title.append(createElement(MessageSquare, {width:14,height:14}), name);
  const tools = document.createElement('div'); tools.className = 'panel-tools'; tools.dataset.feedbackHeaderTools = '';
  const resources = createIconButton(document, {label:'添加资源',icon:createElement(Paperclip,{width:14,height:14}),variant:'quiet',onClick:actions.resources});
  const history = createIconButton(document, {label:'反馈记录',icon:createElement(Clock3,{width:14,height:14}),variant:'quiet',onClick:actions.view});
  const settings = createIconButton(document, {label:'编辑标题与标签',icon:createElement(SlidersHorizontal,{width:14,height:14}),variant:'quiet',onClick:actions.settings});
  const historyProblem = document.createElement('span'); historyProblem.className = 'tool-count'; historyProblem.setAttribute('aria-hidden', 'true'); historyProblem.textContent = '!'; historyProblem.hidden = true; history.append(historyProblem);
  tools.append(fresh,history); heading.append(title,tools,close);
  const navigation = document.createElement('div'), search = document.createElement('input');
  search.className='hui-input'; search.type='search'; search.placeholder='搜索草稿'; search.setAttribute('aria-label','搜索草稿'); search.addEventListener('input',actions.filter);
  const filter = document.createElement('details'), summary = document.createElement('summary'); filter.className='ideas-filter';
  summary.className='ideas-filter-toggle'; summary.setAttribute('aria-label','查看范围与标签筛选'); summary.title='查看范围与标签筛选'; summary.append(createElement(ListFilter,{width:16,height:16}));
  const popup = document.createElement('div'); popup.className='ideas-filter-options';
  const scope=document.createElement('div'); scope.className='ideas-scope'; scope.setAttribute('role','group'); scope.setAttribute('aria-label','草稿查看范围');
  const site=createButton(document,{label:'本站',variant:'quiet',onClick:actions.filter}), all=createButton(document,{label:'全部草稿',variant:'quiet',onClick:actions.filter}); scope.append(site,all);
  const tags=document.createElement('select'); tags.className='hui-input'; tags.setAttribute('aria-label','按标签筛选'); tags.addEventListener('change',actions.filter);
  const limit = document.createElement('small'); limit.textContent='仅当前浏览器、当前站点存储中的草稿';
  popup.append(tags,limit); filter.append(summary,popup); navigation.append(scope,search,filter);
  filter.addEventListener('keydown', event => {
    if(event.key!=='Escape'||event.isComposing||event.keyCode===229||!filter.open)return;
    event.preventDefault();event.stopPropagation();filter.open=false;summary.focus();
  });
  const list=document.createElement('div'); list.setAttribute('role','list'); list.setAttribute('aria-label','草稿列表');
  const batch=document.createElement('div');batch.className='ideas-batch';
  const selection=document.createElement('span');selection.setAttribute('role','status');
  const submission=createSubmissionBlock(document,'发送所选草稿',actions.submit,actions.recover,undefined,false,ids,'feedback-drafts'),submit=submission.submit;batch.append(selection,submit);
  const batchFeedback=document.createElement('div');batchFeedback.className='ideas-batch-feedback';batchFeedback.hidden=true;batchFeedback.append(submission.result,submission.recover!,submission.receipt);
  const library=document.createElement('div'); identify(library, ids('feedback-history', 'ideas-library')); library.setAttribute('role','region'); library.setAttribute('aria-label','反馈记录'); const libraryHeading = document.createElement('header'); libraryHeading.className = 'ideas-history-heading';
  const historyTitle = document.createElement('strong'); historyTitle.textContent = '反馈记录';
  const write = createIconButton(document,{label:'关闭反馈记录',icon:createElement(X,{width:14,height:14}),variant:'quiet',onClick:actions.write});
  const drafts=document.createElement('div'); identify(drafts, ids('feedback-drafts', 'feedback-drafts')); drafts.className='ideas-record-pane'; drafts.setAttribute('role','tabpanel'); drafts.setAttribute('aria-labelledby',view.id); const recovery = document.createElement('div'); recovery.className = 'ideas-recovery'; recovery.hidden = true; drafts.append(navigation,recovery,batch,list);
  const sentPane=document.createElement('div'); identify(sentPane, ids('feedback-sent', 'feedback-sent')); sentPane.className='ideas-record-pane'; sentPane.setAttribute('role','tabpanel'); sentPane.setAttribute('aria-labelledby',sent.id); sentPane.hidden=true;
  libraryHeading.append(historyTitle,reload,write); library.append(libraryHeading,tabs,drafts,sentPane);
  const editor=document.createElement('div'); identify(editor, ids('feedback-draft-editor', 'ideas-editor')); editor.setAttribute('role','region'); editor.setAttribute('aria-label','反馈草稿');
  const footer=document.createElement('div'), status=document.createElement('div'); footer.append(batchFeedback);status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
  identifyAll(ids, {
    'feedback-history-open': history, 'feedback-history-close': write, 'feedback-history-tabs': tabs,
    'feedback-editor-close': close, 'feedback-new-draft': fresh, 'feedback-history-reload': reload,
    'feedback-drafts-list': list, 'feedback-drafts-batch': batch, 'feedback-drafts-filters': navigation,
    'feedback-drafts-search': search, 'feedback-drafts-filter-open': summary, 'feedback-drafts-filter': popup,
    'feedback-drafts-filter-tag': tags, 'feedback-drafts-filter-site': site, 'feedback-drafts-filter-all': all,
    'feedback-drafts-recovery': recovery, 'feedback-history-status': status,
  });
  return {slots:{heading,library,navigation,list,editor,footer,status},history,historyProblem,write,view,sent,drafts,sentPane,recovery,fresh,site,all,search,tags,filter,summary,reload,batch,selection,submit,submission,batchFeedback};
}
export function renderIdeaRows(document: Document, container: HTMLElement, ideas: Idea[], showSource: boolean, actions: {open(id:string):void;copy(id:string):void;selection?:{ids:ReadonlySet<string>;disabled:boolean;select(id:string,selected:boolean):void}}, ids = pageIds()) {
  container.replaceChildren();
  if(!ideas.length){const empty=document.createElement('p');empty.className='ideas-empty';empty.textContent='暂无草稿。已提交的反馈请在“已发送”中查看。';container.append(empty);return;}
  for(const idea of ideas){const key = selectorKey(idea.id), row=document.createElement('div'); identify(row, ids(`feedback-draft-item-${key}`));row.className='ideas-row';row.dataset.ideaId=idea.id;row.setAttribute('role','listitem');
    if(actions.selection){const checkbox=document.createElement('input');identify(checkbox, ids(`feedback-draft-select-${key}`));checkbox.type='checkbox';checkbox.className='ideas-row-select';checkbox.setAttribute('aria-label',`选择草稿：${ideaTitle(idea)}`);checkbox.checked=actions.selection.ids.has(idea.id);checkbox.disabled=actions.selection.disabled;checkbox.onchange=()=>actions.selection?.select(idea.id,checkbox.checked);row.append(checkbox);row.dataset.selectable='true';}
    const open=document.createElement('button');identify(open, ids(`feedback-draft-open-${key}`));open.type='button';open.className='ideas-row-open';open.onclick=()=>actions.open(idea.id);
    const title=document.createElement('span');title.className='ideas-row-title';title.textContent=ideaTitle(idea);
    const summary=document.createElement('span');summary.className='ideas-row-summary';const body=ideaText(idea.content);summary.textContent=(idea.content.title?.trim()?body:body.split(/\r?\n/).slice(1).join(' ')).replace(/\s+/g,' ').slice(0,140);summary.hidden=!summary.textContent;open.append(title,summary);
    const copy=createIconButton(document,{label:`复制草稿：${ideaTitle(idea)}`,variant:'quiet',icon:createElement(Copy,{width:14,height:14}),onClick:()=>actions.copy(idea.id)});identify(copy, ids(`feedback-draft-copy-${key}`));copy.classList.add('ideas-row-copy');
    const meta=document.createElement('div');meta.className='ideas-row-meta';for(const tag of idea.tags){const chip=document.createElement('span');chip.className='ideas-tag';chip.textContent='#'+tag;meta.append(chip);}
    const source=document.createElement('span');source.className='ideas-row-source';const comments=promptComments(idea.content),count=comments.reduce((sum,comment)=>sum+comment.references.length+(comment.resources?.length??0)+(comment.images?.length??0),0);source.textContent=[showSource?hostname(idea.source?.url):'',`${comments.length} 条评论`,count?`${count} 个材料`:'纯文字',new Date(idea.updatedAt).toLocaleDateString()].filter(Boolean).join(' · ');meta.append(source);row.append(open,copy,meta);container.append(row);
  }
}
