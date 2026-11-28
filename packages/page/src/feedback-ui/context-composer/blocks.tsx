import {PageIds, identify, identifyAll, pageIds} from '../../automation.js';
/** @aiPurpose Compose inspectable editor, material and action components over the original Notes controller. */
import {useRef, useState, type ReactNode} from 'react';
import {createPortal, flushSync} from 'react-dom';
import {createRoot, type Root} from 'react-dom/client';
import {Button, IconButton, Input, Textarea, Badge, Disclosure, Dialog} from '@dancingai/ui';
import {X, Plus, Copy, Image, Paperclip, ListTree, Boxes, Camera, SquareTerminal, Download, Trash2, FilePlus, MousePointer2, Eye, SlidersHorizontal, MessageSquare} from 'lucide-react';
import {createButton, bindAnchoredPopover, type AnchoredPopover} from '@dancingai/ui/dom';
import {formatPageContextPrompt, formatRetainedContextLocation, formatPromptConversation} from './format.js';
import {summarizePromptResource} from './resource-summary.js';
import {SubmissionHistory} from './history.js';
import type {PageContextReference, PromptResource, PromptComment, CompositionSubmitResult, CompositionHistory, PromptContent} from './contracts.js';
import {referenceLabel, isRasterResource, resourceText, getPromptResources} from './model.js';

const materialRoots = new WeakMap<HTMLElement, Root>();
function materialRoot(container: HTMLElement): Root {
  let root = materialRoots.get(container);
  if (!root) {root = createRoot(container); materialRoots.set(container, root);}
  return root;
}
/** @aiPurpose Show frozen context identity and images. @aiUsage Removal belongs to the original draft controller. */
function ContextReferenceList({items, disabled, onRemove}: {items: readonly PageContextReference[]; disabled: boolean; onRemove(id: number): void}) {
  return <>{items.map(item => <ContextReference key={item.id} item={item} disabled={disabled} onRemove={onRemove}/>)}</>;
}
/** Detail disclosure is view state only; original IDs and bytes stay with the draft owner. */
function MaterialRow({id, label, title, icon, disabled, onRemove, children, kind = 'context'}: {kind?: 'context' | 'image' | 'file'; id: number; label: string; title: string; icon: ReactNode; disabled: boolean; onRemove(): void; children: ReactNode}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <div className="reference-row" data-kind={kind}>
    <Button ref={trigger} className="material-open" variant="quiet" aria-label={label} title={title} onClick={() => setOpen(true)}>{icon}<span className="reference-name">{title}</span></Button>
    <IconButton label={`移除 #${id}`} variant="quiet" disabled={disabled} onClick={onRemove}><X size={14}/></IconButton>
    {open && <Dialog open onOpenChange={setOpen} title={title} className="composer-material-detail" closeLabel="关闭材料详情" portalTarget={trigger.current?.closest<HTMLElement>('.composer-panel')} returnFocus={trigger.current}>{children}</Dialog>}
  </div>;
}
function ContextReference({item, disabled, onRemove}: {item: PageContextReference; disabled: boolean; onRemove(id: number): void}) {
  return <MaterialRow id={item.id} label={`查看引用 #${item.id}`} title={`[#${item.id}] ${referenceLabel(item)}`} icon={item.visual?.length ? <Camera size={14}/> : <ListTree size={14}/>} disabled={disabled} onRemove={() => onRemove(item.id)}>
    <Badge>{item.context.kind === 'component' ? 'Runtime' : 'HTML'}</Badge>
    {item.visual?.map((image, index) => <MaterialImage key={index} mediaType={image.mediaType} base64={image.base64} alt={`${image.role}截图 #${item.id}`}/>)}
    {item.retention && <p>{item.retention.state === 'saved' ? `已持久保存 · ${formatRetainedContextLocation(item.retention.reference)}` : `未确认持久保存：${item.retention.message}`}</p>}
    <pre className="resource-text">{formatPageContextPrompt([item], '')}</pre>
    <Disclosure variant="plain" summary="原始数据"><pre className="resource-text">{JSON.stringify({context: item.context, structure: item.structure}, null, 2)}</pre></Disclosure>
  </MaterialRow>;
}
function ResourceReferenceList({resources, disabled, onRemove}: {resources: readonly PromptResource[]; disabled: boolean; onRemove(id: number): void}) {
  return <>{resources.map(resource => <MaterialRow kind={isRasterResource(resource) ? 'image' : 'file'} key={resource.id} id={resource.id} label={`查看资源 #${resource.id}`} title={`[#${resource.id}] ${resource.name}`} icon={isRasterResource(resource) ? <Image size={14}/> : <Paperclip size={14}/>} disabled={disabled} onRemove={() => onRemove(resource.id)}>
    {isRasterResource(resource) ? <MaterialImage mediaType={resource.mediaType} base64={resource.base64} alt={`图片 #${resource.id}：${resource.name}`}/> :
      <ResourceDetail resource={resource}/>}
  </MaterialRow>)}</>;
}
/** Inspection details use the same facts as copied/submitted prompts; original bytes remain available on demand. */
function ResourceDetail({resource}: {resource: PromptResource}) {
  const summary = summarizePromptResource(resource, 4000);
  if (summary.label) return <>
    <pre className="resource-text">{[summary.label, resource.page ? `Page: ${resource.page.url}` : undefined, summary.content,
      ...summary.gaps.map(gap => `Read limitations: ${gap}`)].filter(Boolean).join('\n')}</pre>
    <Disclosure variant="plain" summary="原始数据"><pre className="resource-text">{resourceText(resource, 8000)}</pre></Disclosure>
  </>;
  const text = resourceText(resource);
  return text === undefined ? <small>{resource.mediaType}</small> : <pre className="resource-text">{text}</pre>;
}
function MaterialImage({mediaType, base64, alt}: {mediaType: string; base64: string; alt: string}) {
  return <img className="reference-image" loading="lazy" src={`data:${mediaType};base64,${base64}`} alt={alt}/>;
}
export function renderReferenceBlock(_document: Document, container: HTMLElement, items: readonly PageContextReference[], disabled: boolean, onRemove: (id: number) => void): void {
  flushSync(() => materialRoot(container).render(<ContextReferenceList items={items} disabled={disabled} onRemove={onRemove}/>));
}
export function renderResourceBlock(_document: Document, container: HTMLElement, resources: readonly PromptResource[], disabled: boolean, onRemove: (id: number) => void): void {
  flushSync(() => materialRoot(container).render(<ResourceReferenceList resources={resources} disabled={disabled} onRemove={onRemove}/>));
}
/** Retained local comments remain editable under the same original draft revision and save queue. */
export function renderCommentBlock(container: HTMLElement, comments: readonly PromptComment[], disabled: boolean, update: (id: string, body: string) => void, remove: (id: string) => void, removeMaterial: (commentId: string, id: number) => void): void {
  flushSync(() => materialRoot(container).render(<>{comments.map((comment, index) => <div key={comment.id} className="composer-comment-row">
    <Disclosure variant="plain" summary={`评论 ${index + 1} · ${comment.body.trim().slice(0, 64) || '附材料的评论'}`}>
      <Textarea aria-label={`评论 ${index + 1} 正文`} value={comment.body} disabled={disabled} onChange={event => update(comment.id, event.target.value)}/>
      <ContextReferenceList items={comment.references} disabled={disabled} onRemove={id => removeMaterial(comment.id, id)}/>
      <ResourceReferenceList resources={getPromptResources(comment)} disabled={disabled} onRemove={id => removeMaterial(comment.id, id)}/>
    </Disclosure>
    <IconButton label={`移除评论 ${index + 1}`} variant="quiet" disabled={disabled} onClick={() => remove(comment.id)}><X size={16}/></IconButton>
  </div>)}</>));
}
interface ComposerActions {localReference?: (event: Event, button: HTMLButtonElement) => void; clear(): void; close(): void; commitComment(): void; capture?: () => void; componentScreenshot?: () => void; pageStructure?: () => void; componentStructure?: () => void; pageScreenshot?: () => void; consoleErrors?: () => void; copy(): void; finish(): void; preview(): void; closePreview(): void; restore(): void; fresh(): void; browse?: () => void; download(): void}
interface ComposerElements {
  body: HTMLTextAreaElement; titleButton: HTMLButtonElement; titleInput: HTMLInputElement; metadata: HTMLDivElement;
  references: HTMLDivElement; resourceReferences: HTMLDivElement; localReference: HTMLButtonElement; browse: HTMLButtonElement; quickActions: HTMLDivElement; fileInput: HTMLInputElement;
  referenceCount: HTMLSpanElement; referenceAnnouncement: HTMLSpanElement; text: HTMLTextAreaElement; details: HTMLElement;
  status: HTMLParagraphElement; saveState: HTMLElement; reload: HTMLButtonElement; clear: HTMLButtonElement; fresh: HTMLButtonElement; pick: HTMLButtonElement; copy: HTMLButtonElement;
  cancel: HTMLButtonElement; finish: HTMLButtonElement; preview: HTMLButtonElement; download: HTMLButtonElement; resultRegion: HTMLDivElement;
  componentScreenshot: HTMLButtonElement; pageStructure: HTMLButtonElement; componentStructure: HTMLButtonElement; pageScreenshot: HTMLButtonElement; consoleErrors: HTMLButtonElement;
  settings: HTMLElement; settingsTrigger: HTMLButtonElement; settingsClose: HTMLButtonElement; addTrigger: HTMLButtonElement; comments: HTMLDivElement; commentCount: HTMLSpanElement; addComment: HTMLButtonElement;
}
type Bind = <K extends keyof ComposerElements>(key: K) => (node: ComposerElements[K] | null) => void;
type BlockProps = {ids: ReturnType<typeof pageIds>; bind: Bind; actions: ComposerActions; noun: '反馈' | '想法'};

function ComposerTitle({bind, noun}: Pick<BlockProps, 'bind' | 'noun'>) {
  let titleButton: HTMLButtonElement, titleInput: HTMLInputElement;
  const finish = () => {titleInput.hidden = true; titleButton.hidden = false;};
  return <div className="composer-title-row">
    <div className="composer-title-field">
      <Button ref={node => {if (node) titleButton = node; bind('titleButton')(node);}} className="feedback-title" aria-label={`编辑${noun}标题`} variant="quiet" onClick={() => {titleButton.hidden = true; titleInput.hidden = false; titleInput.focus(); titleInput.select();}}>添加标题</Button>
      <Input ref={node => {if (node) titleInput = node; bind('titleInput')(node);}} className="feedback-title" aria-label={`${noun}标题`} maxLength={200} hidden onBlur={finish} onKeyDown={event => {if (!event.nativeEvent.isComposing && ['Enter', 'Escape'].includes(event.key)) {event.preventDefault(); event.stopPropagation(); finish(); titleButton.focus();}}}/>
    </div>
    <div ref={bind('metadata')} className="composer-metadata"/>
  </div>;
}
/** Editor DOM remains uncontrolled: the original owner alone restores drafts and tracks revisions. */
function ComposerEditor({titleSlot, settingsSlot, ...props}: BlockProps & {titleSlot: HTMLElement; settingsSlot: HTMLElement}) {
  return <>{createPortal(<ComposerTitle {...props}/>, titleSlot)}
    {createPortal(<><div ref={props.bind('comments')} className="composer-comments" data-composer-primary aria-label="本会话已加入的评论"/>
    <div className="composer-comment-actions" data-composer-primary><span ref={props.bind('commentCount')}>当前评论</span><IconButton ref={props.bind('addComment')} label="添加下一条评论" variant="quiet" onClick={props.actions.commitComment}><Plus size={14}/></IconButton></div></>, settingsSlot)}
    <Textarea ref={props.bind('body')} className="feedback-body" aria-label={`${props.noun}正文`} placeholder="描述你希望调整的地方…"/>
  </>;
}
function ComposerMaterialActions({ids, bind, actions, noun}: BlockProps) {
  return <div className="resource-toolbar" role="toolbar" aria-label={noun === '想法' ? '想法材料与记录操作' : '反馈资源与草稿操作'}>
    <div className="composer-add-menu"><IconButton ref={bind('addTrigger')} label="添加对话材料" aria-haspopup="menu" aria-controls={ids("feedback-add-material-menu").id} variant="quiet"><Plus size={16}/></IconButton>
      <div ref={bind('quickActions')} className="composer-add-options" role="menu" aria-label="添加资源" popover="auto">
        <Button ref={bind('componentScreenshot')} variant="quiet" aria-label="添加当前组件截图" hidden onClick={actions.componentScreenshot}><Camera size={16}/>当前组件截图</Button>
        <Button ref={bind('componentStructure')} variant="quiet" aria-label="添加组件结构" hidden onClick={actions.componentStructure}><Boxes size={16}/>当前结构</Button>
        <Button ref={bind('pageScreenshot')} variant="quiet" aria-label="添加页面截图" hidden onClick={actions.pageScreenshot}><Camera size={16}/>页面截图</Button>
        <Button {...ids("feedback-add-file")} aria-label="添加文件" variant="quiet" onClick={event => event.currentTarget.parentElement!.querySelector('input')!.click()}><Paperclip size={16}/>附件</Button>
        <input ref={bind('fileInput')} type="file" aria-label="选择资源文件" multiple hidden/>
        <Button ref={bind('localReference')} aria-label="从本机参考添加" data-dai-reference-action="import" variant="quiet" hidden={!actions.localReference} onClick={event => actions.localReference?.(event.nativeEvent, event.currentTarget)}><Image size={16}/>从本机参考添加</Button>
        <Button ref={bind('pageStructure')} variant="quiet" aria-label="添加页面结构" hidden onClick={actions.pageStructure}><ListTree size={16}/>页面结构</Button>
        <Button ref={bind('consoleErrors')} variant="quiet" aria-label="添加控制台错误" hidden onClick={actions.consoleErrors}><SquareTerminal size={16}/>控制台错误</Button>
        <Button ref={bind('browse')} aria-label="添加上下文" variant="quiet" hidden={!actions.browse} onClick={actions.browse}><MousePointer2 size={16}/>选择对象</Button>
        <Button ref={bind('pick')} aria-label="选择页面位置" variant="quiet" hidden={!!actions.browse || !actions.capture} onClick={actions.capture}><MousePointer2 size={16}/>选择页面位置</Button>
      </div>
    </div>
    <IconButton ref={bind('settingsTrigger')} label="编辑标题与标签" className="composer-settings-trigger" aria-controls={ids("feedback-settings", "composer-settings").id} aria-expanded="false" variant="quiet"><SlidersHorizontal size={14}/></IconButton>
  </div>;
}
function ComposerMaterials(props: BlockProps) {
  return <><div className="references-header"><span ref={props.bind('referenceCount')}>引用 0</span></div><div className="composer-material-trays"><div ref={props.bind('references')} className="material-tray" aria-label="位置引用"/><div ref={props.bind('resourceReferences')} className="material-tray" aria-label={`${props.noun}资源`}/></div><span ref={props.bind('referenceAnnouncement')} className="reference-announcement" role="status"/></>;
}
function ComposerActions({bind, actions, copySlot, settingsSlot}: BlockProps & {copySlot: HTMLElement; settingsSlot: HTMLElement}) {
  return <>
    {createPortal(<IconButton ref={bind('copy')} label="复制给 AI" variant="quiet" onClick={actions.copy}><Copy size={14}/></IconButton>, copySlot)}
    {createPortal(<><small ref={bind('saveState')}>正在加载…</small><Button ref={bind('cancel')} variant="quiet" hidden onClick={actions.close}>取消</Button></>, settingsSlot)}
    <span className="composer-send-shortcut" aria-hidden="true">⌘ ↵</span>
    <Button ref={bind('finish')} className="composer-send" variant="primary" aria-label="保存到本地" title="保存到本地" hidden onClick={actions.finish}>保存到本地</Button>
  </>;
}
function ComposerSettings({ids, bind, actions, noun, utilitySlot}: BlockProps & {utilitySlot:HTMLElement}) {
  return <><header><strong>反馈设置与提交记录</strong><IconButton ref={bind('settingsClose')} label="关闭反馈设置" variant="quiet"><X size={14}/></IconButton></header>
    {createPortal(<div className="composer-utility-actions" role="group" aria-label={noun === '想法' ? '记录操作' : '草稿操作'}>
      <IconButton ref={bind('preview')} label="预览复制内容" aria-expanded="false" aria-controls={ids("feedback-preview", "composer-preview").id} variant="quiet" onClick={actions.preview}><Eye size={14}/></IconButton>
      <IconButton ref={bind('download')} label="下载上下文 JSON" title="导出反馈与材料" variant="quiet" onClick={actions.download}><Download size={14}/></IconButton>
      <IconButton ref={bind('clear')} label="清空当前草稿" title="清空正文、标题、评论和材料" variant="quiet" onClick={actions.clear}><Trash2 size={14}/></IconButton>
      <IconButton ref={bind('fresh')} label={noun === '想法' ? '新建想法' : '新建草稿'} variant="quiet" onClick={actions.fresh}><FilePlus size={14}/></IconButton>
    </div>,utilitySlot)}
  </>;
}
function ComposerStatus({bind, actions, noun}: BlockProps) {
  return <><p ref={bind('status')} className="composer-status" role="status"/><Button ref={bind('reload')} variant="quiet" hidden onClick={actions.restore}>{noun === '想法' ? '加载最新想法' : '加载最新草稿'}</Button><div ref={bind('resultRegion')} className="composer-result"/></>;
}
function ComposerPreview({ids, bind, actions}: Pick<BlockProps, 'ids' | 'bind' | 'actions'>) {
  return <section ref={bind('details')} className="composer-preview" role="region" aria-label="完整复制内容" hidden><header><strong>完整复制内容</strong><IconButton {...ids("feedback-preview-close")} label="关闭复制预览" variant="quiet" onClick={actions.closePreview}><X size={16}/></IconButton></header><Textarea ref={bind('text')} aria-label="可复制的页面上下文" readOnly/></section>;
}

/** @aiPurpose Adapt JSX presentation to the original synchronous DOM owner. @aiUsage Portals keep events attached when inline/borrowed layouts relocate slots; dispose with that owner. */
export function createComposerBlocks(document: Document, actions: ComposerActions, noun: '反馈' | '想法' = '反馈', ids = pageIds()) {
  const ports = {} as ComposerElements;
  const names = {
    body: 'body', titleButton: 'title-edit', titleInput: 'title', metadata: 'metadata',
    references: 'references', resourceReferences: 'resources', localReference: 'add-local-reference',
    browse: 'add-object', quickActions: 'add-material-menu', fileInput: 'file-input',
    referenceCount: 'reference-count', referenceAnnouncement: 'reference-status',
    text: 'preview-text', details: 'preview', status: 'status', saveState: 'draft-status', reload: 'draft-reload',
    clear: 'draft-clear', fresh: 'draft-new', pick: 'add-page-location', copy: 'copy',
    cancel: 'cancel', finish: 'save-local', preview: 'preview-open', download: 'download', resultRegion: 'result',
    componentScreenshot: 'add-component-screenshot', pageStructure: 'add-page-structure',
    componentStructure: 'add-component-structure', pageScreenshot: 'add-page-screenshot', consoleErrors: 'add-console-errors',
    settings: 'settings', settingsTrigger: 'settings-open', settingsClose: 'settings-close',
    addTrigger: 'add-material', comments: 'comments', commentCount: 'comment-count', addComment: 'comment-add',
  } satisfies Record<keyof ComposerElements, string>;
  const bind: Bind = key => node => {
    if (!node) return;
    ports[key] = node;
    identify(node, ids(`feedback-${names[key]}`, key === 'details' ? 'composer-preview' : undefined));
  };
  const header = document.createElement('header'), editor = document.createElement('div'), references = document.createElement('div');
  const attachments = document.createElement('div'), actionRow = document.createElement('div'), status = document.createElement('div'), preview = document.createElement('div');
  const utilitySlot=document.createElement('div');utilitySlot.className='composer-utility-slot';
  const titleSlot = document.createElement('div'), copySlot = document.createElement('div'), settings = document.createElement('section'), attachmentsShelf = document.createElement('div');
  settings.className = 'composer-settings'; identify(settings, ids('feedback-settings', 'composer-settings')); settings.setAttribute('role', 'region'); settings.setAttribute('aria-label', '反馈设置与提交记录'); settings.hidden = true;
  attachmentsShelf.className = 'composer-attachments';
  titleSlot.className = 'composer-title-slot'; copySlot.className = 'composer-copy-action';
  settings.append(titleSlot);
  editor.className = 'composer-editor'; references.className = 'references-block'; attachments.className = 'attachments-region'; actionRow.className = 'composer-actions'; status.className = 'composer-status-region';
  // Keep the owning root in the document as well as its portal targets, so
  // document-scoped inspection can discover this React tree.
  const root = createRoot(header);
  const props = {ids, bind, actions, noun};
  flushSync(() => root.render(<>
    <h2><MessageSquare size={14}/>反馈</h2><IconButton {...ids("feedback-composer-close")} label="关闭" variant="quiet" onClick={actions.close}><X size={16}/></IconButton>
    {createPortal(<ComposerEditor {...props} titleSlot={titleSlot} settingsSlot={settings}/>, editor)}
    {createPortal(<ComposerMaterials {...props}/>, references)}
    {createPortal(<ComposerMaterialActions {...props}/>, attachmentsShelf)}
    {createPortal(<ComposerSettings {...props} utilitySlot={utilitySlot}/>, settings)}
    {createPortal(<ComposerActions {...props} copySlot={copySlot} settingsSlot={settings}/>, actionRow)}
    {createPortal(<ComposerStatus {...props}/>, status)}
    {createPortal(<ComposerPreview {...props}/>, preview)}
  </>));
  const toolbar = attachmentsShelf.querySelector('.resource-toolbar')!;
  toolbar.insertBefore(copySlot, ports.settingsTrigger);
  toolbar.insertBefore(utilitySlot, ports.settingsTrigger);
  actionRow.prepend(attachmentsShelf);
  ports.settings = settings;
  for (const button of [ports.copy, ports.preview, ports.download, ports.clear, ports.fresh]) button.disabled = true;
  let addMenu: AnchoredPopover | undefined;
  const {componentScreenshot, pageStructure, componentStructure, pageScreenshot, consoleErrors} = ports;
  return {...ports, toolbar, quickActionButtons: {componentScreenshot, pageStructure, componentStructure, pageScreenshot, consoleErrors},
    mountActions() {
      if (typeof ports.quickActions.showPopover !== 'function') return;
      ports.quickActions.querySelectorAll('button').forEach(button => button.setAttribute('role', 'menuitem'));
      addMenu = bindAnchoredPopover(ports.addTrigger, ports.quickActions, {placement: 'top-start'});
    },
    slots: {header, editor, settings, settingsTrigger: ports.settingsTrigger, settingsClose: ports.settingsClose, metadata: ports.metadata, primaryInput: ports.body, secondaryActions: [copySlot], references, attachments, actions: actionRow, status: [status], preview},
    dispose() {
      addMenu?.dispose();
      const roots = [root, materialRoots.get(ports.references), materialRoots.get(ports.resourceReferences), materialRoots.get(ports.comments)];
      materialRoots.delete(ports.references); materialRoots.delete(ports.resourceReferences); materialRoots.delete(ports.comments);
      // A React consumer may dispose us in its own cleanup. Release after that commit.
      queueMicrotask(() => roots.forEach(root => root?.unmount()));
    },
  };
}
export function createSubmissionBlock(document: Document, label: string, onSubmit: () => void, onRecover?: () => void, history?: CompositionHistory, showHistory = false, ids = pageIds(), area?: string) {
  const submit = createButton(document, {label, variant: 'primary', disabled: true, onClick: onSubmit});
  submit.classList.add('composer-send'); submit.title = label; submit.setAttribute('aria-label', label);
  const result = document.createElement('p'); result.setAttribute('role', 'status'); result.setAttribute('aria-label', '提交结果');
  const receipt = document.createElement('div'); receipt.className = 'composer-history-slot';
  const entries: {id: string; title: string; preview: string; text: string}[] = [];
  const source: CompositionHistory = history ?? {
    async list() {return {items: entries, complete: false};},
    async read(id) {const entry = entries.find(item => item.id === id); if (!entry) throw Error('历史消息不可用'); return {text: entry.text};},
  };
  const root = showHistory ? createRoot(receipt) : undefined;
  receipt.hidden = !showHistory;
  if (root) flushSync(() => root.render(<PageIds.Provider value={ids}><SubmissionHistory document={document} source={source}/></PageIds.Provider>));
  const recover = onRecover ? createButton(document, {label: '核对提交', onClick: onRecover}) : undefined;
  if (area) identifyAll(ids, {[`${area}-submit`]: submit, [`${area}-submit-result`]: result, [`${area}-submit-history`]: receipt, [`${area}-submit-recover`]: recover});
  if (recover) recover.hidden = true;
  return {submit, result, recover, receipt, dispose() {queueMicrotask(() => root?.unmount());}, render(value: CompositionSubmitResult, content?: PromptContent) {
    if (value.state !== 'saved' || !content || history) return;
    const text = formatPromptConversation(content);
    const id = 'conversationIds' in value ? JSON.stringify(value.conversationIds) : 'feedbackId' in value ? value.feedbackId : value.address;
    if (entries.some(item => item.id === id)) return;
    entries.unshift({id, title: content.title || content.body.split('\n')[0]?.slice(0, 80) || '附材料的反馈', preview: content.body.slice(0, 160), text});
  }};
}
