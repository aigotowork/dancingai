import {identify, identifyAll, nestedPageIds} from '../../automation.js';
import {createButton, createTransientNotice} from '@dancingai/ui/dom';
import {prepareConversationCopy} from './handoff.js';
import {browserActionDocument} from '../browser-document.js';
/** @aiPurpose Own original Notes editing, persistence and contract-bound operations over the same state. */
import {copyText} from '../copy-text.js';
import {createLocalContractClient} from '@dancingai/service-contract';
import {notesContract, type NotesClient} from './native-contract.js';
import {pageSessionId} from '../../feedback-session/identity.js';
import {formatPromptConversation} from './format.js';
import type {PageContextReference, PromptImage, PromptImageInput, PromptResource, PromptResourceInput, PromptComment} from './contracts.js';
import {validateContextCapture, type ContextSnapshot, type ContextCapture} from '@dancingai/inspection-contracts/context';
import type {ContextComposerOptions, ContextComposer, DraftRequest, PromptDraft, PromptContent, CompositionSubmitResult, ContextRetainResult} from './contracts.js';
import {sameJson, cloneJson, validatePromptContent, validatePromptDraft, serializeContextBundle, validateRetention, validatePromptImage, validatePromptResource, getPromptResources, getPromptAttachments, promptHasComment, PROMPT_MAX_COMMENTS, PROMPT_MAX_RESOURCES} from './model.js';
import {createComposerBlocks, createSubmissionBlock, renderReferenceBlock, renderResourceBlock, renderCommentBlock} from './blocks.js';
import {createComposerLayout} from './layouts/composer.js';
import {pickLocalReferences, supportsLocalReferences} from '../../local-reference/page.js';
import {ConversationDraft} from './conversation-draft.js';
/** Owns local editing only. Hosts retain persistence, navigation and capture authority. */
export function mountContextComposer(options: ContextComposerOptions): ContextComposer {
  const {document} = options, ids = nestedPageIds(options.container);
  let settleReady: (ready: boolean) => void;
  const initialReady = new Promise<boolean>(resolve => {settleReady = resolve;});
  const previousFocus = document.activeElement;
  const borrowedFooterParent = options.footer?.parentNode;
  const borrowedFooterNext = options.footer?.nextSibling;
  const retentions = new Map<number, AbortController>();
  const downloads = new Map<string, ReturnType<typeof setTimeout>>();
  let currentQuickActions: ContextComposerOptions['quickActions'];
  const {slots, toolbar, mountActions, dispose: disposeBlocks, body, titleButton, titleInput, references, resourceReferences, comments: commentList, commentCount, addComment: addCommentButton, addTrigger, localReference, browse: browseButton, quickActions, quickActionButtons, fileInput, referenceCount, referenceAnnouncement, text, details, resultRegion, status, saveState, reload, clear, fresh, pick, copy, cancel, finish, preview, download} = createComposerBlocks(document, {
    close, async finish() {if (options.onFinishLocal) {await options.onFinishLocal(); return;} if (await flushForSwitch()) close(); else if (current()) status.textContent = '本地保存尚未确认，或原操作待核对；当前正文和材料保留。';}, copy: () => void copyContext(), preview: () => setPreview(details.hidden), closePreview: () => {setPreview(false); preview.focus();},
    commitComment: () => {commitComment();}, clear: clearDraft,
    ...(options.localReferences && supportsLocalReferences(document) ? {localReference: (event: Event, button: HTMLButtonElement) => {if (event.isTrusted) void importReferences(button);}} : {}),
    ...(options.capture ? {capture: () => void select()} : {}),
    componentScreenshot: () => {if (currentQuickActions?.componentScreenshot) void acquire(currentQuickActions.componentScreenshot);},
    pageStructure: () => {if (currentQuickActions?.pageStructure) void acquire(currentQuickActions.pageStructure);},
    componentStructure: () => {if (currentQuickActions?.componentStructure) void acquire(currentQuickActions.componentStructure);},
    pageScreenshot: () => {if (currentQuickActions?.pageScreenshot) void acquire(currentQuickActions.pageScreenshot);},
    consoleErrors: () => {if (currentQuickActions?.consoleErrors) void acquire(currentQuickActions.consoleErrors, false, true);},
    ...(options.onBrowse ? {browse: () => void browse()} : {}),
    restore: () => {if (options.onReloadDraft) void options.onReloadDraft(); else void restore();}, fresh: () => {if (options.onNewDraft) void options.onNewDraft(); else void newDraft();}, download: downloadBundle,
  }, options.noun, ids);
  if (options.metadata) slots.metadata.append(options.metadata);
  slots.header.hidden = !!options.container;
  fresh.hidden = options.newDraftControl === 'host';
  const submission = options.submission ? createSubmissionBlock(document, options.submission.label ?? '提交反馈', () => void primarySubmit(), options.submission.recover ? () => void recoverSubmission() : undefined, options.submission.history, options.historyControl !== 'host', ids, "feedback") : undefined;
  const park = options.submission?.park ? createButton(document, {label: '转入待核对', variant: 'quiet', onClick: () => void parkSubmission()}) : undefined;
  identifyAll(ids, {"feedback-park-request": park});
  if (park) {park.hidden = true; park.dataset.control = 'feedback-park-request'; resultRegion.append(park);}
  if (submission) {submission.submit.dataset.variant = 'primary';delete finish.dataset.variant;}
  if (options.footer) slots.attachments.append(options.footer);
  if (submission) {slots.actions.insertBefore(submission.receipt, slots.actions.querySelector('.composer-send-shortcut')); slots.actions.append(submission.submit); resultRegion.append(submission.result); if (submission.recover) resultRegion.append(submission.recover);}
  const savedLink = options.submission?.savedFeedbackUrl ? document.createElement('a') : undefined;
  if (savedLink) {
    identify(savedLink, ids("feedback-open-saved"));
    savedLink.hidden = true;
    savedLink.className = 'composer-saved-link';
    savedLink.textContent = '打开已保存反馈';
    savedLink.target = '_blank';
    savedLink.rel = 'noopener';
    resultRegion.append(savedLink);
  }
  let referencePicker: AbortController | undefined;
  let recovering = false, preparingSubmission = false, consumed = options.submission?.consumed ?? false;
  let successTimer: ReturnType<typeof setTimeout> | undefined;
  let submittedContent: PromptContent | undefined;
  let submitState: 'idle' | 'pending' | CompositionSubmitResult['state'] = 'idle';
  const {host, panel, releaseStyles, setPresentation: presentLayout, dismissSupporting} = createComposerLayout(document, options.container, slots, options.floatingPanel, options.palette, ids);
  mountActions();
  function setPresentation(value: 'standard' | 'inline') {
    presentLayout(value); finish.hidden = !!submission; cancel.hidden = value !== 'inline'; finish.textContent = '保存到本地';
    copy.dataset.variant = 'quiet';
  }
  setPresentation(options.presentation ?? 'standard');
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', '页面上下文');
  let disposed = false, controller: AbortController | undefined, generation = 0, nextId = 1;
  let items: PageContextReference[] = [];
  let images: PromptImage[] = [];
  let resources: PromptResource[] = [];
  let comments: PromptComment[] = [];
  let commentId: string | undefined;
  let title: string | undefined;
  let draftEpoch = 0, pendingImages = 0;
  let imageQueue: Promise<void> = Promise.resolve();
  let caret = 0;
  let revision = 0, pending = 0, ready = false, blocked = false, loading = false, dirty = false, exitFlush = false;
  const draftId = pageSessionId(document);
  let editRevision = 0;
  let editingSuspended = false;
  let submissionAttempt = 0, lastSubmissionResult: CompositionSubmitResult | undefined;
  let draftProblem = false;
  let pendingWrite: Promise<void> | undefined;
  body.disabled = true; pick.disabled = true;
  const request = async (message: DraftRequest) => options.persistence.request(message);
  const unchangedSubmission = () => submitState === 'saved' && !!submittedContent && sameJson(getContent(), submittedContent);
  // Browse only opens the host explorer; draft-write failures must not lock it.
  const remotelyAvailable = () => options.submission?.available?.() !== false;
  async function primarySubmit() {
    if (!remotelyAvailable()) {
      if (submitState === 'pending' || submitState === 'partial' || submitState === 'unknown' || preparingSubmission || blocked || !ready) return;
      const message = options.submission?.unavailableMessage?.();
      if (message && submission) {
        setSubmissionResult(message);
        flush();
        options.submission?.onUnavailable?.();
      } else if (options.onFinishLocal) await options.onFinishLocal();
      else if (await flushForSwitch()) close();
      return;
    }
    await submitComposition();
  }
  function cancelSuccessTimer() {
    clearTimeout(successTimer);
    successTimer = undefined;
  }
  function setSubmissionResult(message: string, href?: string) {
    cancelSuccessTimer();
    if (submission) submission.result.textContent = message;
    if (!savedLink) return;
    if (href) savedLink.href = href; else savedLink.removeAttribute('href');
    savedLink.hidden = !href;
  }
  const controls = () => {
    body.disabled = titleButton.disabled = titleInput.disabled = !ready || loading || preparingSubmission || editingSuspended;
    finish.disabled = !ready || blocked || loading || preparingSubmission || editingSuspended || pendingImages > 0 || submitState === 'pending' || submitState === 'partial' || submitState === 'unknown';
    pick.disabled = fileInput.disabled = !ready || blocked || loading || preparingSubmission || editingSuspended;
    fresh.disabled = !ready || blocked || loading || preparingSubmission || editingSuspended || pending > 0 || pendingImages > 0 || submitState === 'pending' || submitState === 'partial' || submitState === 'unknown';
    clear.disabled = !ready || blocked || loading || preparingSubmission || editingSuspended || submitState === 'pending' || submitState === 'partial' || submitState === 'unknown' || (!title && !body.value && !items.length && !images.length && !resources.length && !comments.length && !pendingImages && !controller);
    addCommentButton.disabled = !ready || blocked || loading || preparingSubmission || editingSuspended || pendingImages > 0 || !!controller || retentions.size > 0 || comments.length >= PROMPT_MAX_COMMENTS || submitState === 'pending' || submitState === 'partial' || submitState === 'unknown' || !promptHasComment(getContent());
    identifyAll(ids, {"feedback-park-request": park});
  if (park) {park.hidden = submitState !== 'unknown' && submitState !== 'partial'; park.disabled = recovering || loading || preparingSubmission;}
    if (submission) {
      submission.submit.textContent = remotelyAvailable() || options.submission?.unavailableMessage?.() ? options.submission?.label ?? '提交反馈' : '保存到本地';
      submission.submit.title = submission.submit.textContent; submission.submit.setAttribute('aria-label', submission.submit.textContent);
      submission.submit.disabled = !ready || blocked || loading || preparingSubmission || editingSuspended || pendingImages > 0 || submitState === 'pending' || submitState === 'partial' || submitState === 'unknown' || (remotelyAvailable() && (unchangedSubmission() || consumed && !comments.length && !title?.trim() && !body.value.trim() && !items.length && !images.length && !resources.length));
      if (submission.recover) {submission.recover.hidden = submitState !== 'unknown' && submitState !== 'partial'; submission.recover.disabled = recovering;}
    }
    for (const container of [references, resourceReferences, quickActions]) container.querySelectorAll("button").forEach(button => {if (button !== browseButton && !button.classList.contains('material-open')) button.disabled = !ready || blocked || loading || preparingSubmission || editingSuspended;});
    localReference.disabled = !!referencePicker || !ready || blocked || loading || preparingSubmission || editingSuspended ||
      submitState === 'pending' || submitState === 'partial' || submitState === 'unknown' || !options.localReferences?.();
    slots.settingsTrigger.dataset.problem = String(blocked || draftProblem || submitState === 'unknown' || submitState === 'partial');
    slots.settingsTrigger.title = submitState === 'unknown' || submitState === 'partial' ? '原提交结果待核对 · 打开反馈设置与提交记录' : '编辑标题与标签';
    renderComments();
  };
  const releaseAvailability = options.submission?.subscribe?.(controls);
  function failure(message: string) {saveState.dataset.problem = "true"; blocked = true; reload.hidden = false; saveState.textContent = `${message} 当前内容尚未确认保存，请先复制。`; controls();}
  function applyDraft(draft: PromptDraft) {
    editRevision++;
    validatePromptDraft(draft); draftEpoch++; generation++; controller?.abort(); controller = undefined; revision = draft.revision; body.value = draft.body; title = draft.title; titleInput.value = title ?? ''; titleButton.textContent = title || '添加标题'; titleButton.dataset.empty = String(!title?.trim()); dirty = false; items = cloneJson(draft.references); images = cloneJson(draft.images ?? []); resources = cloneJson(draft.resources ?? []); comments = cloneJson(draft.comments ?? []); commentId = draft.commentId ?? (comments.some(comment => comment.id === 'initial') ? pageSessionId(document) : undefined); nextId = draft.nextId;
    ready = true; blocked = false; draftProblem = false; reload.hidden = true; renderReferences(); updatePrompt(); renderDraftStatus();
  }
  async function restore() {
    if (pending || loading || pendingImages || submitState === 'pending' || submitState === 'partial' || submitState === 'unknown') return;
    loading = true; controls();
    try {const reply = await request({operation: "read-draft"}); if (!current()) return; if (reply.ok) applyDraft(reply.draft); else failure(reply.error);}
    catch {if (current()) failure("无法读取草稿，请核对后加载。");}
    finally {loading = false; if (current()) controls();}
  }
  function renderDraftStatus() {
    if (blocked || draftProblem) return;
    saveState.dataset.problem = "false";
    if (submitState === 'saved' && submittedContent) {
      saveState.textContent = sameJson(getContent(), submittedContent) ? '' : pending ? '正在保存提交后的修改…' : dirty ? '提交后有修改，草稿未保存' : '提交后的修改已存为草稿';
    } else saveState.textContent = options.noun === '想法'
      ? pending ? '正在保存本地…' : dirty ? '修改尚未保存' : '已保存本地'
      : pending ? '正在保存草稿…' : dirty ? '草稿未保存' : '草稿已保存';
  }
  function persist() {
    editRevision++;
    dirty = true;
    renderDraftStatus(); controls();
  }
  function flush() {
    if (!ready || blocked || loading || pending || !dirty) return;
    const content = getContent();
    try {validatePromptContent(content);} catch (error) {draftProblem = true; saveState.dataset.problem = "true"; saveState.textContent = `${error instanceof Error ? error.message : error} 当前正文与材料仍保留，可下载 JSON。`; return;}
    const expectedRevision = revision;
    dirty = false; draftProblem = false; pending++; controls(); renderDraftStatus();
    pendingWrite = request({operation: 'write-draft', expectedRevision, content}).then(reply => {
      if (!reply.ok) {blocked = true; if (current()) failure(reply.error); return;}
      validatePromptDraft(reply.draft);
      if (reply.draft.revision <= expectedRevision) throw new Error('Invalid saved draft revision');
      revision = reply.draft.revision;
    }).catch(() => {blocked = true; if (current()) failure('保存结果未确认，请加载最新草稿核对。');}).finally(() => {
      pending--;
      if (exitFlush || disposed) {exitFlush = false; flush();}
      if (disposed) return;
      if (!current()) return;
      renderDraftStatus();
      controls();
    });
  }
  async function flushForSwitch(prepareSubmit = false): Promise<boolean> {
    const writable = () => current() && ready && !blocked && !loading && (!preparingSubmission || prepareSubmit) && !controller && !pendingImages && retentions.size === 0 && submitState !== 'pending' && submitState !== 'partial' && submitState !== 'unknown';
    if (!writable()) return false;
    do {
      flush();
      if (pending) await pendingWrite;
      else if (dirty) return false;
      if (!writable()) return false;
    } while (pending || dirty);
    return true;
  }
  async function newDraft() {
    if (!ready || blocked || pending || pendingImages || loading || submitState === 'pending' || submitState === 'partial' || submitState === 'unknown') return;
    loading = true; controls();
    try {const reply = await request({operation: "new-draft", expectedRevision: revision}); if (!current()) return; if (reply.ok) {applyDraft(reply.draft); submitState = 'idle'; submittedContent = undefined; setSubmissionResult(''); renderDraftStatus();} else failure(reply.error);}
    catch {if (current()) failure("新建结果未确认，请加载最新草稿核对。");}
    finally {loading = false; if (current()) controls();}
  }
  function getContent(): PromptContent {
    return cloneJson({...(title !== undefined ? {title} : {}), ...(commentId ? {commentId} : {}), body: body.value, references: items, ...(images.length ? {images} : {}), ...(resources.length ? {resources} : {}), ...(comments.length ? {comments} : {}), nextId});
  }
  function renderComments() {
    commentCount.textContent = comments.length ? `本会话 ${comments.length} 条评论 · 正在写第 ${comments.length + 1} 条` : '当前评论';
    renderCommentBlock(commentList, comments, !ready || blocked || loading || preparingSubmission || editingSuspended || submitState === 'pending' || submitState === 'partial' || submitState === 'unknown', updateComment, removeComment, removeCommentMaterial);
  }
  function commitComment(): boolean {
    if (!writable() || pendingImages || controller || retentions.size || comments.length >= PROMPT_MAX_COMMENTS || !promptHasComment(getContent())) return false;
    const next = new ConversationDraft(getContent()).commit(pageSessionId(document)).snapshot();
    comments = next.comments!; commentId = next.commentId;
    body.value = ''; items = []; images = []; resources = []; nextId = 1; caret = 0; draftEpoch++; generation++;
    renderReferences(); updatePrompt(); persist(); body.focus(); return true;
  }
  function updateComment(id: string, value: string): boolean {
    if (!writable() || !comments.some(comment => comment.id === id)) return false;
    comments = new ConversationDraft(getContent()).update(id, value).snapshot().comments!; updatePrompt(); persist(); return true;
  }
  function removeComment(id: string): boolean {
    if (!writable() || !comments.some(comment => comment.id === id)) return false;
    comments = new ConversationDraft(getContent()).remove(id).snapshot().comments!; updatePrompt(); persist(); return true;
  }
  function removeCommentMaterial(commentId: string, id: number) {
    if (!writable() || !comments.some(comment => comment.id === commentId)) return;
    comments = new ConversationDraft(getContent()).removeMaterial(commentId, id).snapshot().comments!;
    updatePrompt(); persist();
  }
  function clearDraft() {
    if (!current() || clear.disabled) return;
    draftEpoch++; generation++; controller?.abort(); controller = undefined;
    for (const retention of retentions.values()) retention.abort();
    retentions.clear();
    body.value = ''; title = undefined; titleInput.value = ''; titleButton.textContent = '添加标题'; titleButton.dataset.empty = 'true';
    items = []; images = []; resources = []; comments = []; commentId = undefined; nextId = 1; caret = 0;
    fileInput.value = ''; status.textContent = ''; setPreview(false);
    renderReferences(); updatePrompt(); persist(); flush(); body.focus();
  }
  async function submitComposition() {
    if (!current() || !ready || blocked || loading || preparingSubmission || pendingImages || !options.submission || !submission || unchangedSubmission() || submitState === 'pending' || submitState === 'partial' || submitState === 'unknown') return;
    if (consumed && !comments.length && !title?.trim() && !body.value.trim() && !items.length && !images.length && !resources.length) return;
    // Complete the original local transaction before exposing a remote save receipt.
    // pagehide cannot guarantee that an IndexedDB transaction survives navigation.
    preparingSubmission = true; controls();
    const persisted = await flushForSwitch(true);
    preparingSubmission = false; controls();
    if (!persisted || !current()) {if (current()) setSubmissionResult('本地草稿尚未确认保存；未提交，正文和材料保留。'); return;}
    const content = getContent();
    submittedContent = cloneJson(content);
    submitState = 'pending'; controls(); setSubmissionResult('正在提交…');
    let result: CompositionSubmitResult;
    submissionAttempt++;
    try {
      result = await options.submission.submit(content);
      if (!result || (result.state === 'saved' ? !validSavedResult(result) : !['failed', 'partial', 'unknown'].includes(result.state) || typeof result.message !== 'string')) throw new Error('提交结果无效，请核对原提交记录。');
    } catch (error) {result = {state: 'unknown', message: error instanceof Error ? error.message : String(error)};}
    await applySubmissionResult(result);
    if (current() && result.state === 'failed' && !remotelyAvailable()) options.submission.onUnavailable?.();
    lastSubmissionResult = cloneJson(result);
  }
  async function applySubmissionResult(result: CompositionSubmitResult, announce = true) {
    submitState = result.state;
    if (!current() || !submission) return;
    submission.render(result, submittedContent);
    if (result.state === 'saved') {
      if (announce) {
        setSubmissionResult('已提交', options.submission?.savedFeedbackUrl?.(result));
        successTimer = setTimeout(() => {if (current()) setSubmissionResult('');}, 3000);
      } else setSubmissionResult('');
      consumed = true;
      options.submission?.onConsumed?.();
      // Only consume the frozen submitted version. Edits made while waiting belong
      // to the next draft; CAS also protects another tab's version.
      if (pending) await pendingWrite;
      if (!current()) return;
      if (submittedContent && sameJson(getContent(), submittedContent) && !pendingImages && !controller && !retentions.size && !blocked) {
        loading = true; controls();
        try {
          const reply = await request({operation: 'write-draft', expectedRevision: revision, content: {body: '', references: [], nextId: 1}});
          if (!current()) return;
          if (reply.ok) applyDraft(reply.draft);
          else failure(reply.error);
        } catch {if (current()) failure('反馈已提交，但草稿清理未确认，请加载最新草稿核对。');}
        finally {loading = false;}
      } else {flush(); if (pending) await pendingWrite;}
      submittedContent = undefined;
      submitState = 'idle';
    } else setSubmissionResult(result.state === 'unknown'
      ? `${result.message.startsWith('提交结果未确认') ? result.message : `提交结果未确认：${result.message}`}${options.submission?.recover ? '' : ' 请核对原请求，勿重复提交。'}`
      : result.state === 'partial' ? `部分已提交：${result.message} 请核对原回执，勿重复发送已保存的评论。` : `提交失败：${result.message}`);
    renderDraftStatus(); controls();
  }
  async function parkSubmission() {
    if (!current() || !submission || recovering || !submittedContent || (submitState !== 'unknown' && submitState !== 'partial')) return;
    const original = submittedContent;
    recovering = true; controls();
    try {
      if (!await options.submission?.park?.()) {setSubmissionResult('无法保存待核对记录，原请求仍保留。'); return;}
      if (!current() || submittedContent !== original) return;
      const unchanged = sameJson(getContent(), original);
      submittedContent = undefined;
      submitState = 'idle';
      controls();
      if (unchanged) clearDraft();
      setSubmissionResult('已转入待核对，可在反馈记录中查看。');
    } finally {recovering = false; if (current()) controls();}
  }
  async function recoverSubmission(): Promise<CompositionSubmitResult | undefined> {
    if (!current() || (submitState !== 'unknown' && submitState !== 'partial') || !submittedContent || !options.submission?.recover || recovering) return undefined;
    const original = submittedContent;
    recovering = true; controls();
    let result: CompositionSubmitResult;
    try {
      result = await options.submission.recover(cloneJson(original));
      if (!result || (result.state === 'saved' ? !validSavedResult(result) : !['failed', 'partial', 'unknown'].includes(result.state) || typeof result.message !== 'string')) throw new Error('恢复结果无效，请核对原请求。');
    } catch (error) {result = {state: 'unknown', message: error instanceof Error ? error.message : String(error)};}
    finally {recovering = false;}
    if (!current() || submittedContent !== original || (submitState !== 'unknown' && submitState !== 'partial')) return undefined;
    await applySubmissionResult(cloneJson(result));
    return cloneJson(result);
  }
  const current = () => !disposed && document.defaultView?.document === document;
  function setQuickActions(actions?: ContextComposerOptions['quickActions']): void {
    if (!current()) return;
    currentQuickActions = actions ? {...actions} : undefined;
    for (const key of Object.keys(quickActionButtons) as (keyof typeof quickActionButtons)[]) quickActionButtons[key].hidden = !currentQuickActions?.[key];
    const object = currentQuickActions?.subject === 'object', screenshot = quickActionButtons.componentScreenshot, structure = quickActionButtons.componentStructure;
    screenshot.setAttribute('aria-label', object ? '添加当前对象截图' : '添加当前组件截图');
    const caption = screenshot.lastChild; if (caption?.nodeType === 3) caption.textContent = object ? '当前对象截图' : '当前组件截图';
    structure.setAttribute('aria-label', object ? '添加当前对象结构' : '添加组件结构');
  }
  const updatePrompt = () => {
    text.value = options.formatText ? options.formatText(getContent()) : formatPromptConversation(getContent());
    copy.disabled = !comments.length && !title?.trim() && !body.value.trim() && items.length === 0 && images.length === 0 && resources.length === 0;
    preview.disabled = download.disabled = copy.disabled;
    if (copy.disabled) setPreview(false);
  };
  function setPreview(open: boolean) {
    details.hidden = !open; preview.setAttribute('aria-expanded', String(open));
    if (open) text.focus();
  }
  details.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault(); event.stopPropagation(); setPreview(false); preview.focus();
  });
  const rememberCaret = () => {caret = body.selectionEnd;};
  for (const event of ['select', 'keyup', 'click', 'blur']) body.addEventListener(event, rememberCaret);
  body.addEventListener('keydown', event => {if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.isComposing) {event.preventDefault(); if (submission) submission.submit.click(); else finish.click();}});
  body.addEventListener("input", () => {rememberCaret(); updatePrompt(); persist();});
  titleInput.addEventListener('input', () => {title = titleInput.value || undefined; titleButton.textContent = title || '添加标题'; titleButton.dataset.empty = String(!title?.trim()); updatePrompt(); persist();});
  body.addEventListener('paste', event => {
    const clipboard = event.clipboardData;
    if (!clipboard || !ready || blocked || loading) return;
    const files = Array.from(clipboard.items ?? []).filter(item => item.kind === 'file').map(item => item.getAsFile()).filter((file): file is File => !!file);
    if (!files.length) return;
    event.preventDefault(); rememberCaret();
    const plain = clipboard.getData('text/plain');
    if (plain) {body.setRangeText(plain, body.selectionStart, body.selectionEnd, 'end'); rememberCaret(); updatePrompt(); persist();}
    queueFiles(files, 'clipboard');
  });
  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []); fileInput.value = '';
    queueFiles(files, 'file');
  });
  function queueFiles(files: File[], source: 'file' | 'clipboard') {
    if (!current() || !ready || blocked || loading || host.style.display === 'none') return;
    const epoch = draftEpoch, attempt = generation;
    pendingImages += files.length; controls();
    for (const file of files) imageQueue = imageQueue.then(async () => {
      try {
        if (!current() || draftEpoch !== epoch || generation !== attempt) return;
        if (file.size > 8 * 1024 * 1024) throw Error(`文件 ${file.name} 超过 8 MiB。`);
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new document.defaultView!.FileReader();
          reader.onerror = () => reject(Error(`无法读取 ${file.name}，请保留原文件。`));
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result.slice(reader.result.indexOf(',') + 1)) : reject(Error('文件字节读取失败。'));
          reader.readAsDataURL(file);
        });
        if (current() && draftEpoch === epoch && generation === attempt && !addResource({source, name: file.name || 'clipboard-resource', mediaType: file.type || 'application/octet-stream', base64})) status.textContent = '当前草稿不能添加资源，请保留原文件。';
      } catch (error) {if (current() && draftEpoch === epoch && generation === attempt) status.textContent = error instanceof Error ? error.message : String(error);}
      finally {pendingImages--; if (current()) controls();}
    });
  }
  function renderReferences() {
    referenceCount.textContent = `引用 ${items.length + images.length + resources.length}`;
    const remove = (id: number) => {
      if (!ready || blocked || loading || editingSuspended) return;
      items = items.filter(value => value.id !== id);
      images = images.filter(value => value.id !== id);
      resources = resources.filter(value => value.id !== id);
      const before = body.value.slice(0, caret);
      caret -= before.length - before.split(`[#${id}]`).join('').length;
      body.value = body.value.split(`[#${id}]`).join('');
      caret = Math.min(caret, body.value.length);
      body.setSelectionRange(caret, caret);
      renderReferences(); updatePrompt(); persist(); body.focus();
    };
    renderReferenceBlock(document, references, items, blocked || loading, remove);
    renderResourceBlock(document, resourceReferences, getPromptResources(getContent()), blocked || loading, remove);
  }

  function insertMarkers(original: string, ids: readonly number[]) {
    let start = Math.max(0, Math.min(caret, original.length));
    for (const marker of original.matchAll(/\[#\d+\]/g)) if (start > marker.index && start < marker.index + marker[0].length) {start = marker.index + marker[0].length; break;}
    const markers = ids.map(id => `[#${id}]`).join('');
    return {body: original.slice(0, start) + markers + original.slice(start), caret: start + markers.length};
  }

  function insertMarker(id: number) {
    const next = insertMarkers(body.value, [id]);
    body.value = next.body; caret = next.caret;
    body.setSelectionRange(caret, caret);
    renderReferences(); updatePrompt(); persist(); status.textContent = '';
    referenceAnnouncement.textContent = `已添加引用 #${id}`;
  }

  async function importReferences(button: HTMLButtonElement) {
    if (!writable() || referencePicker) return;
    const destinationIsCurrent = options.localReferences?.();
    if (!destinationIsCurrent?.()) return;
    const attempt = new AbortController();
    referencePicker = attempt;
    const source = document.URL, expected = editRevision;
    rememberCaret();
    const inOriginal = () => !attempt.signal.aborted && current() && document.URL === source &&
      editRevision === expected && destinationIsCurrent();
    controls();
    try {
      const received = await pickLocalReferences(document, button, attempt.signal);
      if (!received) return;
      if (!inOriginal() || !writable() || !await flushForSwitch() || !inOriginal() || !writable()) {
        throw Error('原草稿已变化或暂不能写入。请回到原草稿重新选择本机参考。');
      }
      const original = getContent();
      const added = received.map((resource, index) => ({...resource, id: original.nextId + index}));
      const insertion = insertMarkers(original.body, added.map(resource => resource.id));
      const content = {...original, body: insertion.body, resources: [...(original.resources ?? []), ...added], nextId: original.nextId + added.length};
      validatePromptContent(content);
      if (getPromptAttachments(content).length > PROMPT_MAX_RESOURCES) throw Error('本次附件超过 16 个，请减少所选参考。');
      loading = true;
      controls();
      try {
        const reply = await request({operation: 'write-draft', expectedRevision: revision, content});
        if (!reply.ok) {failure(reply.error); return;}
        if (!current()) return;
        validatePromptDraft(reply.draft);
        if (reply.draft.revision <= revision) throw Error('原草稿保存结果尚未确认。');
        applyDraft(reply.draft);
        caret = insertion.caret;
        body.setSelectionRange(caret, caret);
        referenceAnnouncement.textContent = `已添加 ${added.length / 2} 条本机参考`;
        status.textContent = '';
      } catch {if (current()) failure('本机参考保存结果尚未确认，请加载最新草稿核对。');}
      finally {loading = false;}
    } catch (error) {
      if (current()) status.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      referencePicker = undefined;
      if (current()) controls();
    }
  }

  function appendReference(capture: ContextCapture, retaining: boolean, retention?: Extract<ContextRetainResult, {state: 'saved'}>): number | undefined {
    if (!current() || !ready || blocked || loading || editingSuspended) return undefined;
    if ((host.shadowRoot ?? document).activeElement === body) rememberCaret();
    const id = nextId;
    const reference = {id, context: capture.snapshot, ...(capture.structure ? {structure: capture.structure} : {}), ...(capture.visual ? {visual: capture.visual} : {}),
      ...(retention ? {retention} : retaining ? {retention: {state: 'failed' as const, effect: 'unknown' as const, message: '保存结果待确认；请勿重复保存。', steps: []}} : {})};
    if (!Number.isSafeInteger(id + 1)) throw Error('引用编号已超过安全范围，请导出当前草稿。');
    nextId++; items.push(reference); insertMarker(id);
    return id;
  }
  function addImage(value: PromptImageInput): boolean {
    if (!current() || !ready || blocked || loading) return false;
    validatePromptImage(value); return addResource(value);
  }
  function addResource(value: PromptResourceInput): boolean {
    if (!current() || !ready || blocked || loading || editingSuspended) return false;
    const detached = cloneJson(value);
    const resource: PromptResource = {id: nextId, source: detached.source, name: detached.name, mediaType: detached.mediaType, base64: detached.base64,
      ...(detached.feedbackAnchor !== undefined ? {feedbackAnchor: detached.feedbackAnchor} : {}), ...(detached.sourceEvidence !== undefined ? {sourceEvidence: detached.sourceEvidence} : {}),
      ...(detached.page !== undefined ? {page: detached.page} : {}), ...(detached.capturedAt !== undefined ? {capturedAt: detached.capturedAt} : {}), ...(detached.gaps !== undefined ? {gaps: detached.gaps} : {})};
    validatePromptResource(resource);
    validatePromptContent({...getContent(), resources: [...resources, resource], nextId: nextId + 1});
    if ((host.shadowRoot ?? document).activeElement === body) rememberCaret();
    nextId++; resources.push(resource); insertMarker(resource.id); return true;
  }
  function addReference(snapshot: ContextSnapshot): boolean {
    const context = cloneJson(snapshot);
    // Preserve original DOM-draft compatibility for this local-only entry.
    validatePromptContent({body: '', references: [{id: 1, context}], nextId: 2});
    return appendReference({snapshot: context}, false) !== undefined;
  }
  function addRetainedCapture(value: ContextCapture, retention: Extract<ContextRetainResult, {state: 'saved'}>): boolean {
    if (!current() || !ready || blocked || loading) return false;
    validateContextCapture(value);
    validateRetention(retention);
    if (retention.state !== 'saved') throw new Error('Only a saved context can be reused as a retained reference.');
    return appendReference(cloneJson(value), false, cloneJson(retention)) !== undefined;
  }
  function addLocalCapture(value: ContextCapture): boolean {
    if (!current() || !ready || blocked || loading) return false;
    validateContextCapture(value);
    return appendReference(cloneJson(value), false) !== undefined;
  }
  async function addCapture(value: ContextCapture): Promise<boolean> {
    if (!current() || !ready || blocked || loading) return false;
    validateContextCapture(value);
    const capture = cloneJson(value), id = appendReference(capture, !!options.retain);
    if (id === undefined) return false;
    if (!options.retain) return true;
    const controller = new AbortController(); retentions.set(id, controller);
    let result: import('./contracts.js').ContextRetainResult;
    try {result = cloneJson(await options.retain(cloneJson(capture), controller.signal)); validateRetention(result);}
    catch (error) {result = {state: 'failed', effect: 'unknown', message: error instanceof Error ? error.message : String(error), steps: []};}
    retentions.delete(id);
    // Retain original ID and object membership; reload/new draft must not receive an old completion.
    const original = items.find(item => item.id === id && item.context === capture.snapshot);
    if (original) {
      items = items.map(item => item === original ? {...item, retention: result} : item);
      dirty = true;
      if (current()) {
        renderReferences(); updatePrompt();
        status.textContent = result.state === 'saved' ? `引用 #${id} 已持久保存` : `引用 #${id} 未确认持久保存：${result.message}`;
      }
      if (disposed) flush();
    }
    return true;
  }
  async function select() {
    if (!ready || blocked || loading || !options.capture) return;
    rememberCaret();
    const attempt = ++generation;
    controller?.abort(); controller = new AbortController(); host.style.display = 'none';
    try {
      const snapshot = await options.capture(controller.signal);
      if (current() && attempt === generation && snapshot) {
        host.style.display = ''; body.focus();
        await addCapture('kind' in snapshot ? {snapshot} : snapshot);
      }
    } catch (error) {if (current() && attempt === generation) status.textContent = String(error instanceof Error ? error.message : error);}
    finally {if (current() && attempt === generation) {host.style.display = ''; controller = undefined; body.focus();}}
  }
  async function browse() {
    try {await options.onBrowse?.();}
    catch (error) {if (current()) status.textContent = String(error instanceof Error ? error.message : error);}
  }
  async function acquire(action: (signal: AbortSignal) => Promise<ContextCapture | PromptResourceInput | undefined>, hidePanel = true, consoleOnly = false) {
    if (!ready || blocked || loading) return;
    rememberCaret(); const attempt = ++generation;
    controller?.abort(); controller = new AbortController(); if (hidePanel) host.style.display = 'none';
    try {
      const capture = await action(controller.signal);
      if (current() && attempt === generation && capture) {
        if ('snapshot' in capture) addLocalCapture(capture);
        else {if (consoleOnly && capture.source !== 'console') throw Error('控制台采集必须提供 console 文字资源。'); if(!addResource(capture))throw Error('材料未加入当前草稿。');}
        host.style.display = '';
        if(typeof addTrigger.showPopover==='function'){copyNotice?.dispose();copyNotice=createTransientNotice(addTrigger);copyNotice.show('已加入当前反馈');}
      }
    } catch (error) {if (current() && attempt === generation) status.textContent = error instanceof Error ? error.message : String(error);}
    finally {if (current() && attempt === generation) {host.style.display = ''; controller = undefined; body.focus();}}
  }
  function downloadBundle() {
    if (!current() || download.disabled) return;
    const url = URL.createObjectURL(new Blob([serializeContextBundle(getContent())], {type: 'application/json'}));
    const outputDocument = browserActionDocument(document);
    const link = outputDocument.createElement('a'); link.href = url; link.download = 'context-bundle.json';
    (outputDocument === document ? host.shadowRoot ?? host : outputDocument.body).append(link); link.click(); link.remove();
    const timer = setTimeout(() => {URL.revokeObjectURL(url); downloads.delete(url);}, 1000);
    downloads.set(url, timer);
    if(typeof download.showPopover==='function'){copyNotice?.dispose();copyNotice=createTransientNotice(download);copyNotice.show('已导出反馈与材料');}
  }
  let copying=false,copyNotice:ReturnType<typeof createTransientNotice>|undefined;
  async function copyContext() {
    if (!current() || copy.disabled || copying) return;
    copying=true;copy.disabled=true;copy.setAttribute('aria-busy','true');status.setAttribute('role','status');
    const attempt=generation,content=structuredClone(getContent());
    status.textContent='正在准备复制内容与资源…';
    try {
      let omitted = 0;
      const value=await prepareConversationCopy(content,{source:{url:document.location.href,title:document.title},formatText:options.formatText,publish:options.publishMaterials,onOmitted:count=>{omitted=count;}});
      if(!current()||attempt!==generation)return;
      try {if(options.copyText)await options.copyText(value);else await copyText(document,value,copy);}
      catch {text.value=value;setPreview(true);text.select();status.textContent='自动复制不可用，请复制已准备好的完整内容。';return;}
      if (omitted) {status.textContent=`已复制文字，${omitted} 份附件未复制，仍保留在草稿中。`;return;}
      status.textContent='';
      copyNotice?.dispose();
      if(typeof copy.showPopover==='function'){copyNotice=createTransientNotice(copy);copyNotice.show('已复制，可粘贴给 Agent');}
      else status.textContent='已复制，可粘贴给 Agent。';
    } catch(error) {
      if(current()&&attempt===generation){status.textContent=error instanceof Error?error.message:String(error);status.setAttribute('role','alert');}
    } finally {copying=false;copy.disabled=false;copy.removeAttribute('aria-busy');}
  }

  const key = (event: KeyboardEvent) => {if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229 && !event.defaultPrevented && !controller) {event.preventDefault(); event.stopPropagation(); if (!dismissSupporting()) close();}};
  const flushOnExit = () => {exitFlush = pending > 0; flush();};
  const visibility = () => {if (document.visibilityState === "hidden") flushOnExit();};
  document.addEventListener("visibilitychange", visibility);
  const autosave = setInterval(flush, 5000);
  document.defaultView?.addEventListener("pagehide", flushOnExit);
  panel.addEventListener("keydown", key);
  function close() {
    referencePicker?.abort();
    if (disposed) return;
    flushOnExit(); generation++; controller?.abort(); controller = undefined;
    host.style.display = 'none';
    if (previousFocus instanceof document.defaultView!.HTMLElement && previousFocus.isConnected) previousFocus.focus();
    options.onClose?.();
  }
  function dispose() {
    referencePicker?.abort();
    if (disposed) return;
    releaseAvailability?.();
    document.removeEventListener("visibilitychange", visibility);
    flushOnExit(); clearInterval(autosave); document.defaultView?.removeEventListener("pagehide", flushOnExit);
    for (const retention of retentions.values()) retention.abort();
    if (options.footer && slots.attachments.contains(options.footer)) {
      if (borrowedFooterParent) borrowedFooterParent.insertBefore(options.footer, borrowedFooterNext?.parentNode === borrowedFooterParent ? borrowedFooterNext : null);
      else options.footer.remove();
    }
    settleReady(false);
    cancelSuccessTimer();
    copyNotice?.dispose();
    disposed = true; generation++; controller?.abort(); host.remove(); submission?.dispose(); disposeBlocks(); releaseStyles();
    for (const [url, timer] of downloads) {clearTimeout(timer); URL.revokeObjectURL(url);} downloads.clear();
    panel.removeEventListener("keydown", key);
    if (previousFocus instanceof document.defaultView!.HTMLElement && previousFocus.isConnected) previousFocus.focus();
  }
  function show() {
    if (!current()) {dispose(); return false;}
    generation++; controller?.abort(); controller = undefined; host.style.display = "";

    body.focus(); return true;
  }
  setQuickActions(options.quickActions);
  void restore().then(async () => {
    if (current() && ready && options.submission?.original) {
      submittedContent = cloneJson(options.submission.original.content);
      await applySubmissionResult(options.submission.original.result ?? {state: 'unknown', message: '原请求结果待核对。'}, false);
    }
    settleReady(ready && !disposed);
  });
  if (!options.container) body.focus();
  const version = () => ({draftId, revision: editRevision});
  const writable = () => current() && ready && !blocked && !loading && !editingSuspended && !preparingSubmission && submitState !== 'pending' && submitState !== 'partial' && submitState !== 'unknown';
  const accepted = (ok: boolean) => ({state: ok ? 'accepted' as const : 'rejected' as const, version: version()});
  function change(expected: {draftId: string; revision: number}, apply: () => void | boolean) {
    if (expected.draftId !== draftId || expected.revision !== editRevision) return {state: 'conflict' as const, version: version()};
    if (!writable()) return accepted(false);
    return accepted(apply() !== false);
  }
  function replaceBody(value: string, nextTitle: string | undefined = title) {
    validatePromptContent({...getContent(), body: value, title: nextTitle});
    body.value = value; title = nextTitle; titleInput.value = title ?? ''; titleButton.textContent = title || '添加标题'; titleButton.dataset.empty = String(!title?.trim());
    caret = Math.min(caret, body.value.length); updatePrompt(); persist();
  }
  const handlers: Omit<NotesClient, 'library'> = {
    read: async () => ({version: version(), content: getContent(), writable: writable(), persistence: {revision, dirty, pending: pending > 0, blocked}, submission: submitState}),
    update: async input => change(input.expected, () => replaceBody(input.body ?? body.value, input.title === undefined ? title : input.title ?? undefined)),
    appendText: async input => change(input.expected, () => replaceBody(body.value + input.text)),
    addCapture: async input => accepted(writable() && addLocalCapture(input.capture)),
    addReference: async input => accepted(writable() && addReference(input.snapshot)),
    addRetainedCapture: async input => accepted(writable() && addRetainedCapture(input.capture, input.retention)),
    addResource: async input => accepted(writable() && addResource(input.resource)),
    addImage: async input => accepted(writable() && addImage(input.image)),
    removeMaterial: async input => change(input.expected, () => {
      items = items.filter(item => item.id !== input.id); images = images.filter(item => item.id !== input.id); resources = resources.filter(item => item.id !== input.id);
      replaceBody(body.value.split(`[#${input.id}]`).join('')); renderReferences();
    }),
    comments: {
      commit: async input => {
        if (input.expected.draftId !== draftId || input.expected.revision !== editRevision) return {state: 'conflict', version: version()};
        return accepted(commitComment());
      },
      update: async input => change(input.expected, () => updateComment(input.id, input.body)),
      remove: async input => change(input.expected, () => removeComment(input.id)),
    },
    format: async () => ({text: options.formatText ? options.formatText(getContent()) : formatPromptConversation(getContent())}),
    flush: async () => ({state: await flushForSwitch() ? 'saved' : 'unconfirmed', version: version()}),
    submission: {
      submit: async input => {
        if (input.expected.draftId !== draftId || input.expected.revision !== editRevision || !writable() || !options.submission || !remotelyAvailable()) return {state: 'rejected', message: 'Original draft version is stale or submission is unavailable'};
        const before = submissionAttempt; await submitComposition();
        return submissionAttempt > before && lastSubmissionResult ? cloneJson(lastSubmissionResult) : {state: 'rejected', message: 'Original editor did not dispatch a submission'};
      },
      recover: async () => await recoverSubmission() ?? {state: 'rejected', message: 'No recoverable original submission'},
    },
  };
  const api = createLocalContractClient(notesContract, handlers, {available: () => current() ? undefined : 'Original Notes editor ended'}).client;
  function bindToolbarAccessory(element: HTMLElement) {
    toolbar.append(element);
    return () => {if (element.parentNode === toolbar) element.remove();};
  }
  return {api, setEditingSuspended(value) {editingSuspended = value; controls();}, ready: initialReady, flush: flushForSwitch, recoverSubmission, dispose, show, setQuickActions, setPresentation, bindToolbarAccessory, getContent, addReference, addCapture, addLocalCapture, addImage, addResource, addRetainedCapture};
}

function validSavedResult(result: Extract<CompositionSubmitResult, {state: 'saved'}>): boolean {
  return 'conversationIds' in result ? (!('serverId' in result) || !!result.serverId && !!result.spaceId) && result.conversationIds.length > 0 && result.conversationIds.every(id => typeof id === 'string' && !!id.trim()) : 'feedbackId' in result
    ? [result.serverId, result.spaceId, result.feedbackId].every(value => typeof value === 'string' && !!value.trim())
    : typeof result.address === 'string' && !!result.address;
}
