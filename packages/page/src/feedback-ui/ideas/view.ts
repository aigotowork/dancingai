import {identify, nestedPageIds} from '../../automation.js';
import {createTransientNotice,createCompactId} from '@dancingai/ui/dom';
import {prepareConversationCopy} from '../context-composer/handoff.js';
import {downloadRecoveryFile} from '../recovery-download.js';
import {copyText} from '../copy-text.js';
import {mountContextComposer} from '../context-composer/view.js';
import {formatPromptConversation} from '../context-composer/format.js';
import {getPromptResources, sameJson} from '../context-composer/model.js';
import {createButton} from '@dancingai/ui/dom';
import type {ContextComposer, DraftReply, DraftRequest, Idea, IdeaLibrary, IdeaReply, IdeasWorkspaceOptions, PromptContent, PromptDraft} from './contracts.js';
import {clone, contentPresent, emptyContent, emptyLibrary, filteredIdeas, hostname, relatedTo, ideaText, ideaTitle} from './model.js';
import {createIdeaBlocks, renderIdeaRows} from './blocks.js';
import {createIdeaMetadata} from './metadata.js';
import {createIdeasLayout} from './layouts/workspace.js';
import {mountSentFeedback} from './sent.js';
import type {NotesClient} from '../context-composer/native-contract.js';
import type {CompositionSubmitResult, CompositionOriginal} from '../context-composer/contracts.js';

/** Collection owns navigation/metadata; the original single composer owns editing and effects. */
export function mountIdeasWorkspace(options: IdeasWorkspaceOptions): ContextComposer {
  const {document} = options;
  let library = emptyLibrary(), activeId = '', composer: ContextComposer | undefined;
  const toolbarAccessories = new Set<HTMLElement>();
  let releaseAccessory: (() => void) | undefined;
  function syncToolbarAccessory() {
    releaseAccessory?.();
    const current = [...toolbarAccessories].at(-1);
    releaseAccessory = current ? composer?.bindToolbarAccessory?.(current) : undefined;
  }
  let disposed = false, initialized = false, blocked = false, discarding = false, switching = false, all = true, scrollTop = 0;
  let operations: Promise<unknown> = Promise.resolve();
  let acquisitionOwner: string | undefined;
  let copyNotice:ReturnType<typeof createTransientNotice>|undefined;
  let releaseMetadata: (() => void) | undefined;
  let restoreOriginal = true;
  let recordView: 'drafts' | 'sent' = 'drafts', sentReader: ReturnType<typeof mountSentFeedback> | undefined;
  let recordOpener: HTMLElement | undefined;
  let settleReady!: (ready: boolean) => void;
  const ready = new Promise<boolean>(resolve => {settleReady = resolve;});
  const tagEdits = new Map<string, string[]>();
  const consumedIdeas = new Set<string>();
  const selectedIdeas = new Set<string>();
  const sentContents = new Map<string, PromptContent>();
  let batchOriginal: CompositionOriginal | undefined, recoveringBatch = false, editorOwnsSubmission = false;
  let batchDrafts: {id: string; content: PromptContent}[] | undefined;
  const ids = nestedPageIds(options.container);
  const slots = createIdeaBlocks(document, {
    view: () => {void showList();}, sent: () => {void showList('sent');}, write: () => showMode(false), fresh: () => {void newIdea();}, close,
    resources: () => {showMode(false); composerElement('[aria-label="添加对话材料"]')?.click();}, settings: () => {showMode(false); composerElement('[aria-label="编辑标题与标签"]')?.click();},
    filter: () => renderList(), reload: () => {void reload();}, submit: () => {void submitIdeas([...selectedIdeas]);}, recover: () => {void recoverBatch();},
  }, ids);
  const parkBatch = options.submission?.park ? createButton(document, {label: '转入待核对', variant: 'quiet', onClick: () => void parkBatchOriginal()}) : undefined;
  if (parkBatch) {identify(parkBatch, ids("feedback-drafts-park-request"));parkBatch.hidden = true; parkBatch.dataset.control = 'feedback-park-batch'; slots.batchFeedback.append(parkBatch);}
  const layout = createIdeasLayout(options, slots.slots, ids);
  const list = slots.slots.list, editor = slots.slots.editor, status = slots.slots.status;
  const current = () => !disposed && document.defaultView?.document === document;
  const host = () => hostname(document.location?.href);
  const active = () => library.ideas.find(idea => idea.id === activeId);
  const batchBlocked = () => !!batchOriginal && (!batchOriginal.result || batchOriginal.result.state === 'partial' || batchOriginal.result.state === 'unknown');
  function report(message: string, failure = false) {
    if (failure) blocked = true;
    if (!current()) return;
    status.textContent = message;
    if (failure) {blocked = true; slots.reload.hidden = false;}
  }
  function reportLibraryFailure(reply: Extract<IdeaReply, {ok: false}>) {
    report(reply.error, true);
    if (!current() || !reply.recovery) return;
    slots.recovery.replaceChildren(...reply.recovery.map(file => createButton(document, {
      label: file.label, variant: 'quiet', onClick: () => {
        try {downloadRecoveryFile(document, file);}
        catch {report('无法下载草稿原件，请保留此页面。');}
      },
    })));
    slots.recovery.hidden = !reply.recovery.length;
  }
  function controls() {
    slots.historyProblem.hidden = !blocked && !batchBlocked();
    slots.history.title = blocked ? '反馈记录 · 本地保存未确认，请打开处理' : batchBlocked() ? '反馈记录 · 原提交结果待核对' : '反馈记录';
    slots.fresh.disabled = !initialized || switching || blocked;
    slots.batch.hidden = !options.submission?.submitMany;
    slots.selection.textContent = `已选 ${selectedIdeas.size} 份草稿`;
    slots.submit.disabled = !initialized || switching || blocked || batchBlocked() || !selectedIdeas.size || options.submission?.available?.() === false || options.canSwitch?.() === false;
    for (const checkbox of list.querySelectorAll<HTMLInputElement>('.ideas-row-select')) checkbox.disabled = switching || blocked || batchBlocked();
    if (slots.submission.recover) {slots.submission.recover.hidden = !batchBlocked() || !options.submission?.recover; slots.submission.recover.disabled = recoveringBatch || switching;}
    if (parkBatch) {identify(parkBatch, ids("feedback-drafts-park-request"));parkBatch.hidden = !batchBlocked() || editorOwnsSubmission; parkBatch.disabled = recoveringBatch || switching;}
    composer?.setEditingSuspended?.(switching || batchBlocked() && !editorOwnsSubmission);
  }
  controls();
  const releaseLegacyChanges = options.ideas.onLegacyChange?.(() => {
    void options.ideas.request({operation: 'read-library'}).then(reply => {
      if (!reply.ok && current()) {reportLibraryFailure(reply); controls();}
    });
  });
  showMode(false);
  async function mutate(change: (next: IdeaLibrary) => void, expectedRevision?: number): Promise<boolean> {
    const pending = operations.then(async () => {
      // The editor's exit flush may outlive its DOM. Drain it even after disposal.
      if (blocked) return false;
      if (expectedRevision !== undefined && library.revision !== expectedRevision) return false;
      const next = clone(library); change(next);
      const reply = await options.ideas.request({operation: 'write-library', expectedRevision: library.revision, library: next});
      if (!reply.ok) {reportLibraryFailure(reply); controls(); return false;}
      library = clone(reply.library); renderList(); return true;
    }).catch(error => {report(`本地保存未确认：${String(error)}；请先复制当前内容。`, true); controls(); return false;});
    operations = pending; return pending;
  }
  function pageSource() {return /^https?:/.test(document.location?.href ?? '') ? {url: document.location.href, title: document.title} : undefined;}
  function makeIdea(body = '', previous?: PromptDraft): Idea {
    const time = new Date().toISOString();
    const crypto = document.defaultView!.crypto;
    const id = createCompactId();
    // Legacy drafts have no creation provenance. Opening here must not invent one.
    return {id, tags: [], createdAt: time, updatedAt: time, content: previous ? clone(previous) : {...emptyContent(), body}, ...(!previous && pageSource() ? {source: pageSource()!} : {})};
  }
  async function create(body = '', previous?: PromptDraft, expectedRevision?: number): Promise<Idea | undefined> {
    if (!current()) return;
    const idea = makeIdea(body, previous);
    return await mutate(next => {next.ideas.unshift(idea);}, expectedRevision) ? library.ideas.find(i => i.id === idea.id) : undefined;
  }
  function format(content: PromptContent, idea: Idea, resourcesLinked=false) {
    const tags = tagEdits.get(idea.id) ?? idea.tags;
    const tagLine = tags.length ? `Tags: ${tags.map(tag => '#' + tag).join(' ')}` : '';
    const text = options.formatText ? options.formatText(content,resourcesLinked) : formatPromptConversation(content, idea.source,resourcesLinked);
    return [tagLine, text].filter(Boolean).join('\n\n');
  }
  function renderList() {
    if (!current()) return;
    const selected = slots.tags.value;
    const names = [...new Set(library.ideas.flatMap(idea => idea.tags))].sort();
    slots.tags.replaceChildren();
    for (const tag of ['', ...names]) {const option = document.createElement('option'); option.value = tag; option.textContent = tag ? '#' + tag : '全部标签'; slots.tags.append(option);}
    slots.tags.value = names.includes(selected) ? selected : '';
    const visible = {...library, ideas: library.ideas.filter(idea => contentPresent(idea.content))};
    const siteCount = filteredIdeas(visible, {host: host(), all: false, search: '', tag: ''}).length;
    slots.site.textContent = `本站 · ${host() || '当前页面'}  ${siteCount}`;
    slots.all.textContent = `全部草稿  ${visible.ideas.length}`;
    slots.site.setAttribute('aria-pressed', String(!all)); slots.all.setAttribute('aria-pressed', String(all));
    slots.summary.dataset.active = String(all || !!slots.tags.value);
    slots.summary.setAttribute('aria-label', `查看范围与标签筛选，${all ? '全部草稿' : '本站'}${slots.tags.value ? '，标签 '+slots.tags.value : ''}`);
    renderIdeaRows(document, list, filteredIdeas(visible, {host: host(), all, search: slots.search.value, tag: slots.tags.value}), all, {open: id => {void open(id);}, copy: id => {void copyIdea(id);}, ...(options.submission?.submitMany ? {selection: {ids: selectedIdeas, disabled: switching || blocked || batchBlocked(), select(id: string, selected: boolean) {if (selected) selectedIdeas.add(id); else selectedIdeas.delete(id); controls();}}} : {})}, ids);
    controls();
  }
  function composerElement(selector: string) {const host = editor.querySelector<HTMLElement>('[data-harness-page-context]'); return (host?.shadowRoot ?? host)?.querySelector<HTMLButtonElement>(selector);}
  function showMode(show: boolean) {
    const wasOpen = !slots.slots.library.hidden;
    slots.slots.heading.hidden = !!options.onHeading;
    slots.slots.library.hidden = !show; slots.slots.editor.hidden = false;
    slots.slots.editor.inert = show;
    slots.slots.library.setAttribute('aria-hidden', String(!show));
    if (!show && initialized && wasOpen) {if (recordOpener?.isConnected) recordOpener.focus({preventScroll:true}); else composerElement('[aria-label="反馈正文"]')?.focus({preventScroll:true});}
    slots.history.setAttribute('aria-expanded', String(show));
    slots.view.setAttribute('aria-selected', String(recordView === 'drafts')); slots.sent.setAttribute('aria-selected', String(recordView === 'sent'));
    slots.view.tabIndex = recordView === 'drafts' ? 0 : -1; slots.sent.tabIndex = recordView === 'sent' ? 0 : -1;
    slots.drafts.hidden = recordView !== 'drafts'; slots.sentPane.hidden = recordView !== 'sent';
    if (!show || recordView !== 'sent') {sentReader?.dispose(); sentReader = undefined;}
    else sentReader ??= mountSentFeedback(slots.sentPane, options.submission?.history, ids);
    slots.filter.open = false;
    if (!show && !blocked) status.textContent = '';
    if (show) {renderList(); list.scrollTop = scrollTop;}
  }
  async function safeFlush(): Promise<boolean> {
    if (!initialized || blocked || !current()) return false;
    if (batchBlocked() || options.canSwitch?.() === false) {report('原提交结果待核对，请先处理原请求；当前草稿保留。'); return false;}
    if (composer && !await composer.flush()) {report('当前草稿尚未安全保存，或原操作待核对；请先复制并处理后再切换。'); return false;}
    await operations;
    return !blocked && current();
  }
  function persistence(id: string) {
    return {async request(message: DraftRequest): Promise<DraftReply> {
      if (discarding) return {ok: false, error: '已明确舍弃本次未保存修改。'};
      const idea = library.ideas.find(item => item.id === id);
      if (!idea) return {ok: false, error: '原草稿已不可用，当前内容保留。'};
      if (message.operation === 'read-draft') return {ok: true, draft: clone(idea.content)};
      if (message.operation === 'new-draft') return {ok: false, error: '请使用新建草稿；原条目不会清空。'};
      if (message.expectedRevision !== idea.content.revision) return {ok: false, conflict: true, error: '原草稿内容已改变，请先复制后重新打开。'};
      const ok = await mutate(next => {
        const entry = next.ideas.find(item => item.id === id)!;
        entry.content = {...clone(message.content), revision: idea.content.revision + 1}; entry.updatedAt = new Date().toISOString();
      });
      return ok ? {ok: true, draft: clone(library.ideas.find(item => item.id === id)!.content)} : {ok: false, error: '草稿未确认保存；原内容保留，请先复制。'};
    }};
  }
  function tagEditor(idea: Idea) {
    const metadata = createIdeaMetadata(document, {tags: () => tagEdits.get(idea.id) ?? idea.tags, available: () => library.ideas.flatMap(item => item.tags), source: idea.source, change: values => {void change(values);}});
    async function change(values: string[]) {
      if (switching || blocked || !current()) return;
      const next = [...new Set(values)].slice(0, 20);
      tagEdits.set(idea.id, next); metadata.render(); report('正在保存标签…');
      const ok = await mutate(library => {const item = library.ideas.find(item => item.id === idea.id)!; item.tags = next; item.updatedAt = new Date().toISOString();});
      if (ok) {idea.tags = next; if (tagEdits.get(idea.id) === next) tagEdits.delete(idea.id); report('标签已保存本地');}
    }
    releaseMetadata = metadata.dispose;
    return metadata.element;
  }
  async function mount(id: string) {
    if (!current()) return false;
    editorOwnsSubmission = false;
    composer?.dispose(); releaseMetadata?.(); releaseMetadata = undefined; composer = undefined; editor.replaceChildren(); activeId = id;
    const idea = active()!;
    const container = document.createElement('div'); container.className = 'ideas-composer-mount'; editor.append(container);
    const {footer: _collectionFooter, ...editorOptions} = options;
    composer = mountContextComposer({...editorOptions, historyControl: 'host', ...(options.submission ? {submission: {...options.submission, available: () => !blocked && options.submission?.available?.() !== false, async submit(content) {
      if (blocked) return {state: 'failed', message: '草稿尚未安全保存，未提交。'};
      editorOwnsSubmission = true; renderBatchResult(); return options.submission!.submit(content);
    }, ...(options.submission.park ? {async park() {
      if (!await options.submission!.park!()) return false;
      batchOriginal = undefined; batchDrafts = undefined;
      renderBatchResult();
      return true;
    }} : {}), consumed: consumedIdeas.has(id), onConsumed() {consumedIdeas.add(id); options.submission?.onConsumed?.();}, original: restoreOriginal && !options.submission.original?.contents ? options.submission.original : undefined}} : {}), container, persistence: persistence(id), noun: '反馈', palette: 'default', metadata: tagEditor(idea),
      ...(options.onBrowse ? {onBrowse: () => {acquisitionOwner = id; return options.onBrowse!();}} : {}),
      onFinishLocal: async () => {const previous = activeId; await newIdea(); if (activeId === previous) return false; close(); return true;},
      newDraftControl: 'host', onNewDraft: () => newIdea().then(() => {}), onReloadDraft: reload, onClose: close,
      formatText: (content,linked) => format(content, library.ideas.find(item => item.id === id) ?? idea,linked)});
    syncToolbarAccessory();
    restoreOriginal = false;
    const ok = await composer.ready;
    if (!ok) report('无法加载原草稿；现有存储保留。', true);
    renderBatchResult();
    return ok;
  }
  async function open(id: string): Promise<boolean> {
    if (switching || !current()) return false;
    switching = true; composer?.setEditingSuspended?.(true); controls();
    try {
      if (!await safeFlush()) return false;
      scrollTop = list.scrollTop;
      if (activeId !== id && !await mount(id)) return false;
      showMode(false); return true;
    } finally {switching = false; composer?.setEditingSuspended?.(false); controls();}
  }
  async function showList(view: 'drafts' | 'sent' = 'drafts') {
    if (switching || !current()) return;
    const wasOpen = !slots.slots.library.hidden;
    if (!wasOpen) recordOpener = slots.history;
    recordView = view;
    // Reading sent feedback never needs to save, replace or switch the editor.
    if (view === 'sent') {showMode(true); if (!wasOpen) slots.sent.focus(); return;}
    switching = true; controls();
    try {
    const saved=await safeFlush();
    if(saved){
      const latest=await options.ideas.request({operation:'read-library'});
      if(latest.ok){const changed=library.revision!==latest.library.revision;library=clone(latest.library);if(changed&&library.ideas.some(idea=>idea.id===activeId))await mount(activeId);}
      else reportLibraryFailure(latest);
    }
    if (current()) {showMode(true); if (!wasOpen) slots.view.focus();}
    } finally {switching = false; controls();}
  }
  async function newIdea() {
    if (switching || !current()) return;
    switching = true; composer?.setEditingSuspended?.(true); controls();
    try {if (!await safeFlush()) return; const idea = await create(); if (idea && await mount(idea.id)) showMode(false);}
    finally {switching = false; composer?.setEditingSuspended?.(false); controls();}
  }
  async function copyIdea(id: string) {
    const idea = library.ideas.find(item => item.id === id); if (!idea || !current()) return;
    const content=clone(id===activeId&&composer?composer.getContent():idea.content);
    const anchor=list.querySelector<HTMLButtonElement>(`[data-idea-id="${id}"] .ideas-row-copy`)??slots.history;
    if(anchor.disabled)return;anchor.disabled=true;anchor.setAttribute('aria-busy','true');
    try{
      let omitted = 0;
      const value=await prepareConversationCopy(content,{source:idea.source??{url:document.location.href,title:document.title},formatText:(content,linked)=>format(content,idea,linked),publish:options.publishMaterials,onOmitted:count=>{omitted=count;}});
      if(options.copyText)await options.copyText(value);else await copyText(document,value,anchor);
      if(omitted) {report(`已复制文字，${omitted} 份附件未复制，仍保留在草稿中。`);return;}
      if(typeof anchor.showPopover==='function'){copyNotice?.dispose();copyNotice=createTransientNotice(anchor);copyNotice.show('已复制，可粘贴给 Agent');}
      else report('已复制，可粘贴给 Agent。');
    }catch(error){report(error instanceof Error?error.message:String(error));}
    finally{anchor.disabled=false;anchor.removeAttribute('aria-busy');}
  }

  async function submitIdeas(ids: string[], expectedRevision?: number): Promise<CompositionSubmitResult | {state: 'rejected'; message: string}> {
    if (!current() || switching || blocked || !options.submission?.submitMany || options.submission.available?.() === false || !ids.length || new Set(ids).size !== ids.length || ids.some(id => !library.ideas.some(idea => idea.id === id))) return {state: 'rejected', message: '所选会话或发送连接不可用。'};
    switching = true; composer?.setEditingSuspended?.(true); controls();
    try {
      if (!await safeFlush()) return {state: 'rejected', message: '原稿或原提交尚未确认，未发送。'};
      if (expectedRevision !== undefined && library.revision !== expectedRevision) return {state: 'rejected', message: '草稿库版本已改变，请重新读取。'};
      const contents = ids.map(id => {const {revision: _, ...content} = library.ideas.find(idea => idea.id === id)!.content; return clone(content);});
      if (ids.some((id, index) => sameJson(sentContents.get(id), contents[index]))) return {state: 'rejected', message: '所选会话中包含已发送且未修改的内容。'};
      report(`正在发送 ${contents.length} 个会话…`);
      editorOwnsSubmission = false;
      batchOriginal = {content: contents[0]!, contents: clone(contents)};
      batchDrafts = ids.map((id, index) => ({id, content: contents[index]!}));
      let result: CompositionSubmitResult;
      try {result = await options.submission.submitMany(contents);} catch (error) {result = {state: 'unknown', message: error instanceof Error ? error.message : String(error)};}
      batchOriginal.result = clone(result); renderBatchResult();
      if (result.state === 'saved') {
        await consumeBatchDrafts();
        if (!blocked) report(`已发送 ${contents.length} 份反馈。`);
      } else report(`${result.state === 'partial' ? '部分内容已保存' : result.state === 'unknown' ? '发送结果待核对' : '发送失败'}：${result.message}`);
      return clone(result);
    } finally {switching = false; composer?.setEditingSuspended?.(false); renderList(); controls();}
  }
  function renderBatchResult() {
    slots.batchFeedback.hidden = !batchOriginal || editorOwnsSubmission;
    if (!batchOriginal) return;
    const result = batchOriginal.result;
    slots.submission.result.textContent = !result ? '正在等待原提交结果…' : result.state === 'saved' ? '原会话已保存。' : result.message;
    if (result) slots.submission.render(result);
    controls();
  }
  async function consumeBatchDrafts() {
    const submitted = batchDrafts;
    if (!submitted) return;
    // Remote success remains authoritative even if local CAS cannot consume the draft.
    for (const {id, content} of submitted) {sentContents.set(id, content); consumedIdeas.add(id); selectedIdeas.delete(id);}
    options.submission?.onConsumed?.();
    const saved = await mutate(next => {
      for (const {id, content} of submitted) {
        const draft = next.ideas.find(item => item.id === id);
        if (!draft) continue;
        const {revision, ...currentContent} = draft.content;
        if (sameJson(currentContent, content)) draft.content = {...emptyContent(), revision: revision + 1};
      }
    });
    if (saved) {
      batchDrafts = undefined;
      if (current() && submitted.some(item => item.id === activeId)) await mount(activeId);
    }
  }
  function restoreBatchOriginal() {
    const original = options.submission?.readOriginal?.() ?? options.submission?.original;
    if (original?.contents?.length) {batchOriginal = clone(original); renderBatchResult();}
    else controls();
  }
  async function parkBatchOriginal() {
    if (!batchBlocked() || switching || recoveringBatch) return;
    recoveringBatch = true; controls();
    try {
      if (!await options.submission?.park?.()) {report('无法保存待核对记录，原请求仍保留。'); return;}
      if (!current()) return;
      batchOriginal = undefined; batchDrafts = undefined; selectedIdeas.clear();
      renderList(); renderBatchResult();
      report('已转入待核对，可在反馈记录中查看。');
    } finally {recoveringBatch = false; controls();}
  }
  async function recoverBatch(): Promise<CompositionSubmitResult | undefined> {
    if (!batchBlocked() || !batchOriginal || recoveringBatch || !options.submission?.recover) return undefined;
    const original = batchOriginal; recoveringBatch = true; controls();
    try {
      const result = await composer?.recoverSubmission() ?? await options.submission.recover(clone(original.content));
      // The host reconciles the original journal; later display changes cannot replace that authority.
      batchOriginal = {...original, result: clone(result)}; renderBatchResult();
      if (result.state === 'saved') await consumeBatchDrafts();
      return clone(result);
    } finally {recoveringBatch = false; controls();}
  }
  async function recoverOriginal(): Promise<CompositionSubmitResult | undefined> {
    return batchBlocked() ? recoverBatch() : composer?.recoverSubmission();
  }
  async function reload(discard = false) {
    if (switching || !current()) return;
    if (options.canSwitch?.() === false) {report('请先核对原提交，再加载草稿。'); return;}
    const saved = active()?.content;
    const {revision: _, ...savedContent} = saved ?? emptyContent();
    if (!discard && (tagEdits.size || composer && !sameJson(composer.getContent(), savedContent))) {
      const confirm = createButton(document, {label: '舍弃未保存修改并加载', variant: 'quiet', onClick: () => {void reload(true);}});
      const cancel = createButton(document, {label: '继续编辑', variant: 'quiet', onClick: () => report('当前修改仍保留，可复制或下载 JSON。')});
      status.replaceChildren(document.createTextNode('请先复制或下载当前内容。加载后将舍弃本次未保存修改。'), confirm, cancel);
      return;
    }
    await operations;
    const reply = await options.ideas.request({operation:'read-library'});
    if (!current()) return;
    if (!reply.ok) {reportLibraryFailure(reply); return;}
    discarding = true; composer?.dispose(); composer = undefined; discarding = false;
    library = clone(reply.library); tagEdits.clear(); blocked = false; slots.recovery.replaceChildren(); slots.recovery.hidden = true;
    const id = library.ideas.find(idea => idea.id === activeId)?.id ?? library.ideas[0]?.id ?? (await create())?.id;
    if (id && await mount(id)) {slots.reload.hidden = true; controls(); showMode(true); report('已加载最新草稿');}
  }
  function close() {if (!current()) return; void composer?.flush(); layout.host.hidden = true; options.onClose?.();}
  slots.site.onclick = () => {all = false; renderList();}; slots.all.onclick = () => {all = true; renderList();};
  void (async () => {
    const result = await options.ideas.request({operation:'read-library'});
    if (!current()) return false;
    if (!result.ok) {reportLibraryFailure(result); controls(); return false;}
    library = clone(result.library);
    if (!library.ideas.length) {
      const previous = await options.persistence.request({operation:'read-draft'});
      if (!current()) return false;
      if (!previous.ok) {report(previous.error, true); controls(); return false;}
      const initial = await create('', contentPresent(previous.draft) ? previous.draft : undefined); if (!initial) return false;
      if (contentPresent(previous.draft) && !relatedTo(initial, host())) all = true;
    }
    if (!current() || !library.ideas[0] || !await mount(library.ideas[0].id)) return false;
    initialized = true; restoreBatchOriginal(); controls(); showMode(false); return true;
  })().catch(error => {report(`草稿加载失败：${String(error)}；原存储保留。`, true); controls(); return false;}).then(settleReady);
  const accept = (fn: (value: ContextComposer) => boolean): boolean => {
    if (!initialized || blocked || switching || !composer || !current()) return false;
    if (acquisitionOwner && acquisitionOwner !== activeId) {report('采集来自之前的草稿，未添加到当前条目；请回到原条目重新添加。'); return false;}
    showMode(false); return fn(composer);
  };
  const libraryResult = (state: 'saved' | 'rejected' | 'conflict') => ({state, revision: library.revision, activeId});
  async function libraryTransition(expectedRevision: number, run: () => Promise<ReturnType<typeof libraryResult>>) {
    if (!current() || switching || blocked) return libraryResult('rejected');
    switching = true; composer?.setEditingSuspended?.(true); controls();
    try {
      if (!await safeFlush()) return libraryResult('rejected');
      if (library.revision !== expectedRevision) return libraryResult('conflict');
      return await run();
    } finally {switching = false; composer?.setEditingSuspended?.(false); controls();}
  }
  const libraryApi: NotesClient['library'] = {
    list: async ({search = '', tag = '', offset = 0, limit = 50}) => {
      const needle = search.toLocaleLowerCase();
      const values = library.ideas.filter(item => (!tag || item.tags.includes(tag)) && (!needle || [ideaTitle(item), ideaText(item.content), ...item.tags].join(' ').toLocaleLowerCase().includes(needle)));
      return {revision: library.revision, activeId, items: values.slice(offset, offset + limit).map(item => ({id: item.id, title: ideaTitle(item), tags: [...item.tags], ...(item.source ? {source: {...item.source}} : {}), createdAt: item.createdAt, updatedAt: item.updatedAt})), nextOffset: offset + limit < values.length ? offset + limit : null};
    },
    read: async ({id}) => {const value = library.ideas.find(item => item.id === id); if (!current() || !value) throw Error('Original idea not found'); return {revision: library.revision, id: value.id, tags: [...value.tags], ...(value.source ? {source: {...value.source}} : {}), createdAt: value.createdAt, updatedAt: value.updatedAt, content: clone(id === activeId && composer ? composer.getContent() : value.content)};},
    saveCurrent: async () => libraryResult(await safeFlush() ? 'saved' : 'rejected'),
    submit: input => submitIdeas(input.ids, input.expectedRevision),
    open: input => libraryTransition(input.expectedRevision, async () => {if (!library.ideas.some(item => item.id === input.id)) return libraryResult('rejected'); const ok = activeId === input.id || await mount(input.id); if (ok) showMode(false); return libraryResult(ok ? 'saved' : 'rejected');}),
    create: input => libraryTransition(input.expectedRevision, async () => {const idea = await create('', undefined, input.expectedRevision); const ok = !!idea && await mount(idea.id); if (ok) showMode(false); return libraryResult(ok ? 'saved' : 'rejected');}),
    updateMetadata: input => libraryTransition(input.expectedRevision, async () => {
      if (!library.ideas.some(item => item.id === input.id)) return libraryResult('rejected');
      const ok = await mutate(next => {const item = next.ideas.find(value => value.id === input.id)!; if (input.tags) item.tags = [...new Set(input.tags)]; if (input.title !== undefined) {if (input.title === null) delete item.content.title; else item.content.title = input.title; item.content.revision++;} item.updatedAt = new Date().toISOString();}, input.expectedRevision);
      if (ok && input.id === activeId) await mount(activeId);
      return libraryResult(ok ? 'saved' : 'rejected');
    }),
    remove: input => libraryTransition(input.expectedRevision, async () => {
      if (!library.ideas.some(item => item.id === input.id)) return libraryResult('rejected');
      const wasActive = activeId === input.id;
      const ok = await mutate(next => {next.ideas = next.ideas.filter(item => item.id !== input.id); if (!next.ideas.length) next.ideas.push(makeIdea());}, input.expectedRevision);
      if (ok) consumedIdeas.delete(input.id);
      if (ok && wasActive) await mount(library.ideas[0]!.id);
      return libraryResult(ok ? 'saved' : 'rejected');
    }),
  };
  const proxy: ContextComposer = {
    get api() {return composer?.api ? {...composer.api, library: libraryApi, submission: {...composer.api.submission, recover: async () => await recoverOriginal() ?? {state: 'rejected' as const, message: 'No recoverable original submission'}}} : undefined;},
    ready, getContent: () => composer?.getContent() ?? emptyContent(), flush: safeFlush,
    recoverSubmission: recoverOriginal,
    show() {if (!current()) return false; layout.host.hidden = false; composer?.show(); return true;},
    setPresentation(presentation) {options.presentation = presentation; slots.slots.heading.hidden = !!options.onHeading; composer?.setPresentation?.(presentation);},
    async showLibrary() {await showList(); if (!current()) return false; layout.host.hidden = false; return !slots.slots.library.hidden;},
    setQuickActions(actions) {if (actions === undefined) delete options.quickActions; else options.quickActions = actions; composer?.setQuickActions(actions);},
    bindToolbarAccessory(element) {
      toolbarAccessories.add(element); syncToolbarAccessory();
      return () => {const current = [...toolbarAccessories].at(-1) === element; toolbarAccessories.delete(element); if (current) syncToolbarAccessory();};
    },
    addReference: snapshot => accept(value => value.addReference(snapshot)),
    addLocalCapture: capture => accept(value => value.addLocalCapture(capture)),
    addImage: image => accept(value => value.addImage(image)), addResource: resource => accept(value => value.addResource(resource)),
    addRetainedCapture: (capture, result) => accept(value => value.addRetainedCapture(capture, result)),
    async addCapture(capture) {let pending: Promise<boolean> | undefined; return accept(value => {pending = value.addCapture(capture); return true;}) ? pending! : false;},
    dispose() {if (disposed) return; releaseLegacyChanges?.(); toolbarAccessories.clear(); syncToolbarAccessory(); sentReader?.dispose(); copyNotice?.dispose(); releaseSubmissionAvailability?.(); composer?.dispose(); releaseMetadata?.(); releaseMetadata = undefined; disposed = true; settleReady(false); options.onComposer?.(null); slots.submission.dispose(); layout.release();},
  };
  const releaseSubmissionAvailability = options.submission?.subscribe?.(restoreBatchOriginal);
  options.onComposer?.(proxy);
  return proxy;
}
