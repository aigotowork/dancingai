import {navigateInspectionTabs} from '../context-workspace/tab-keyboard.js';
import {usePageIds, selectorKey} from '../automation.js';
import {MediaReader} from '@dancingai/ui';
import {TreeRow, IconLink} from '@dancingai/ui';
import {StudioTool as IconButton} from '../context-workspace/studio-controls.js';
import {ToolPanelTools,useToolPanelSubject} from '../v2/layouts/studio-layout.js';
/** Compact Studio presentation over one native observer, including the cooperating iframe owner. */
import {useEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import {Button, Dialog, Popover} from '@dancingai/ui';
import {Camera, Check, Copy, Crosshair, Download, Eye, EyeOff, Layers, ListTree, Minus, Monitor, Plus, RefreshCw, Square, Tags, X} from 'lucide-react';
import {createBrowserReactObserver, type BrowserReactDetail} from '@dancingai/inspection/react';
import {createStructurePreview} from '@dancingai/inspection/overlay';
import {CONTEXT_MAX_NODES, formatContextStructure, type ContextVisualRole, type InspectionStructure} from '@dancingai/inspection-contracts/context';
import {useFrameTarget, type FrameTarget} from '../frames/target.js';
import {readFrameContext} from '../frames/context.js';
import type {ObjectSource} from '../client/objects/contract.js';
import {createHtmlHighlight, pickHtmlElement} from '../context-workspace/html/picker.js';
import {captureHtmlVisuals} from '../context-workspace/html/provider.js';
import {projectStudioStructure, studioResource, StudioValues, StudioDepthControl, useWideStudio, type StudioRange} from '../context-workspace/studio-panel.js';
import {RuntimeValueTree} from '../context-workspace/runtime-values.js';
import {contextImagePng} from '../context-workspace/copy-actions.js';
import {useCopyNotice} from '../context-workspace/interaction.js';
import {captureLocalReactImage} from './react-image.js';
import {localReactStructure, localReactPanelPayload, type LocalReactInventory, type LocalReactView} from './react-studio.js';
import {originalComponentEvidence} from '../service-feedback/source-positions.js';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';
import {formatInspectionPanelCopy} from '../feedback-ui/context-composer/inspection-summary.js';

export function LocalReactPanel({document, active, open, compact, add, addImage, remote}: {
  remote?: FrameTarget; document: Document; active: boolean; open: boolean; compact: boolean;
  add(detail: BrowserReactDetail): Promise<void>; addImage(image: PromptResourceInput): Promise<void>;
}) {
  const [detail, setDetail] = useState<BrowserReactDetail>(), [inventory, setInventory] = useState<InspectionStructure>();
  const [selected, setSelected] = useState<string>(), [view, setView] = useState<LocalReactView>('state');
  const [reading, setReading] = useState(false);
  const [range, setRange] = useState<StudioRange>({depth: 2}), [finiteDepth, setFiniteDepth] = useState(2);
  const [paint, setPaint] = useState(false), [labels, setLabels] = useState(false), [navigation, setNavigation] = useState(false), [search, setSearch] = useState('');
  const [message, setMessage] = useState(''), [picking, setPicking] = useState(false), [manual, setManual] = useState<string>();
  const [image, setImage] = useState<PromptResourceInput>(), [imageOpen, setImageOpen] = useState(false), [imageBusy, setImageBusy] = useState(false), [imageRole, setImageRole] = useState<ContextVisualRole>('selected');
  const root = useRef<HTMLDivElement>(null), camera = useRef<HTMLButtonElement>(null), navigator = useRef<HTMLButtonElement>(null);
  const wide = useWideStudio(root, active && open && !compact && !picking);
  const observer = useRef<ReturnType<typeof createBrowserReactObserver> | undefined>(undefined), picker = useRef<{dispose(): void} | undefined>(undefined);
  const epoch = useRef(0), selectionRevision = useRef(0), selectedRef = useRef<string | undefined>(undefined), remoteScope = useRef('');
  const reportSubject=useToolPanelSubject();useEffect(()=>{if(active&&detail)reportSubject?.(detail.component.displayName);},[active,detail?.component.displayName,reportSubject]);
  const scopeUrl = useRef(document.location.href);
  const imagePending = useRef<AbortController | undefined>(undefined);
  const latest = useRef({active, open, add, addImage}); latest.current = {active, open, add, addImage};
  const frame = useFrameTarget(document), copyNotice = useCopyNotice();
  const pageUrl = document.location.href;
  function assertCurrent(ticket: number) {
    if (ticket !== epoch.current || document.location.href !== scopeUrl.current || !latest.current.active || !latest.current.open || (remote && !remote.isCurrent())) throw Error('原组件范围已结束。');
  }
  async function readInventory() {
    const ticket = epoch.current;
    if (remote) {
      const result = await remote.invoke<{scopeId: string; snapshot: LocalReactInventory}>('runtime.local.list'); assertCurrent(ticket);
      if (remoteScope.current && remoteScope.current !== result.scopeId) throw Error('原组件观察器已变更，请重新打开检查面板。');
      remoteScope.current = result.scopeId;
      // Frame viewport boxes cannot be painted in the outer document coordinate space.
      return localReactStructure({...result.snapshot, boxes: []});
    }
    if (!observer.current) throw Error('原组件观察器已结束。');
    const structure = localReactStructure(observer.current.explore()); assertCurrent(ticket); return structure;
  }
  async function read(id: string) {
    const ticket = epoch.current;
    if (remote) {
      if (!remoteScope.current) await readInventory();
      const value = await remote.invoke<BrowserReactDetail>('runtime.local.read', {scopeId: remoteScope.current, id}); assertCurrent(ticket); return value;
    }
    const value = observer.current?.read(id); assertCurrent(ticket); return value;
  }
  function stopPick() {picker.current?.dispose(); picker.current = undefined; setPicking(false);}
  function resetImage() {imagePending.current?.abort(); imagePending.current = undefined; setImage(undefined); setImageOpen(false); setImageBusy(false);}
  async function select(id: string) {
    const ticket = epoch.current, revision = ++selectionRevision.current; selectedRef.current = id; setSelected(id); setDetail(undefined); setView('state'); setReading(true); resetImage(); setMessage('');
    try {const value = await read(id); if (ticket === epoch.current && revision === selectionRevision.current) {setDetail(value); if (!value) setMessage('原组件已卸载，请重新选择。'); return !!value;}}
    catch (error) {if (ticket === epoch.current && revision === selectionRevision.current) setMessage(String(error));}
    finally {if (ticket === epoch.current && revision === selectionRevision.current) setReading(false);}
  }
  async function refresh() {
    const ticket = epoch.current, id = selectedRef.current, revision = selectionRevision.current;
    try {
      const [structure, sample] = await Promise.all([readInventory(), id ? read(id) : Promise.resolve(undefined)]);
      assertCurrent(ticket); if (revision !== selectionRevision.current) return;
      setInventory(previous => JSON.stringify(previous?.nodes) === JSON.stringify(structure.nodes) ? previous : structure);
      setDetail(previous => JSON.stringify(previous) === JSON.stringify(sample) ? previous : sample);
      if (id && !sample) {resetImage(); setMessage('原组件已卸载，请重新选择。');}
    } catch (error) {if (ticket === epoch.current && latest.current.active && latest.current.open) {setDetail(undefined); setInventory(undefined); resetImage(); setMessage(String(error));}}
  }
  useEffect(() => {
    epoch.current++; scopeUrl.current = document.location.href; observer.current = remote ? undefined : createBrowserReactObserver(document); remoteScope.current = '';
    selectedRef.current = undefined; setSelected(undefined); setDetail(undefined); setReading(false); setInventory(undefined); setRange(previous => ({depth: previous.depth}));
    return () => {epoch.current++; selectionRevision.current++; imagePending.current?.abort(); picker.current?.dispose(); picker.current = undefined; observer.current?.dispose(); observer.current = undefined;};
  }, [document, remote, pageUrl]);
  useEffect(() => {
    if (!active || !open) {stopPick(); resetImage(); return;}
    void refresh(); const timer = document.defaultView!.setInterval(() => {if (document.visibilityState !== 'hidden' && !compact) void refresh();}, 500);
    return () => document.defaultView!.clearInterval(timer);
  }, [document, remote, pageUrl, active, open, compact]);
  useEffect(() => {if (active && open && frame.selectedKind === 'react-local' && frame.selectedId) void select(frame.selectedId);}, [frame.selectedId, frame.selectedKind, remote, active, open]);
  useEffect(() => {
    if (!remote || !detail || !active || !open || picking) return;
    void remote.call('paint', {kind: 'react-local', id: detail.component.id}).catch(() => {});
    return () => {void remote.call('clear-paint').catch(() => {});};
  }, [remote, detail?.component.id, active, open, picking]);
  const projection = useMemo(() => inventory ? projectStudioStructure(inventory, range.rootId, range.depth) : undefined, [inventory, selected, range]);
  const hover = useRef<ReturnType<typeof createStructurePreview> | undefined>(undefined);
  useEffect(() => {
    if (remote || !active || !open || compact || picking) return;
    hover.current = createStructurePreview({document, select: id => {void select(id);}, obstacles: () => {const rect = root.current?.closest('.dv-tool-panels')?.getBoundingClientRect(); return rect ? [{x: rect.x, y: rect.y, width: rect.width, height: rect.height}] : [];}});
    return () => {hover.current?.dispose(); hover.current = undefined;};
  }, [document, remote, active, open, compact, picking]);
  useEffect(() => {
    if (!projection) {hover.current?.update({basis: 'runtime', capturedAt: new Date().toISOString(), nodes: [], gaps: [], truncated: false}, false); return;}
    if (!active || !open || compact || picking) return;
    hover.current?.update(view === 'structure' && paint ? projection : {...projection, nodes: projection.nodes.filter(node => node.id === selected)}, view === 'structure' && paint ? labels : true, selected);
    const update = () => {void refresh();}; document.defaultView!.addEventListener('scroll', update, true); document.defaultView!.addEventListener('resize', update);
    return () => {document.defaultView!.removeEventListener('scroll', update, true); document.defaultView!.removeEventListener('resize', update);};
  }, [document, remote, active, open, compact, picking, projection, selected, view, paint, labels]);
  function preview(id?: string) {
    if (remote) {void remote.call('paint', {kind: 'react-local', id: id ?? selected}).catch(() => {}); return;}
    if (!inventory) return;
    hover.current?.update(view === 'structure' && paint && projection ? projection : {...inventory, nodes: inventory.nodes.filter(node => node.id === (id ?? selected))}, id ? true : labels, id ?? selected);
  }
  function startPick() {
    if (picking) {stopPick(); return;}
    if (remote) {
      let live = true; const ticket = epoch.current;
      picker.current = {dispose() {live = false; void remote.call('cancel').catch(() => {}); document.dispatchEvent(new document.defaultView!.CustomEvent('dancingai:pick-state', {detail: {active: false, kind: 'react-local'}}));}};
      setPicking(true); document.dispatchEvent(new document.defaultView!.CustomEvent('dancingai:pick-state', {detail: {active: true, kind: 'react-local'}}));
      void remote.call<{id: string} | null>('pick', {kind: 'react-local'}).then(result => {if (live && ticket === epoch.current) {stopPick(); if (result) void select(result.id);}}).catch(error => {if (live && ticket === epoch.current) {stopPick(); setMessage(String(error));}}); return;
    }
    const highlight = createHtmlHighlight(document);
    const target = pickHtmlElement(document, {kind: 'react-local', onHover: element => highlight.show(element), onCancel: stopPick, onSelect: element => {
      const id = observer.current?.resolveElement(element); stopPick(); if (id) void select(id); else setMessage('此元素没有可读取的 React 组件。');
    }});
    picker.current = {dispose() {target.dispose(); highlight.dispose();}}; setPicking(true);
  }
  async function run(action: () => Promise<void>) {const ticket = epoch.current; setMessage(''); try {await action();} catch (error) {if (ticket === epoch.current && latest.current.active) setMessage(String(error));}}
  function payload() {return {...localReactPanelPayload(detail, inventory, view, range), page: remote ? {url: remote.url, title: remote.title} : {url: document.location.href, title: document.title, frame: readFrameContext(document)}, capturedAt: new Date().toISOString()};}
  async function copy(anchor: HTMLElement) {
    const value = payload(), text = formatInspectionPanelCopy(value, value.page.url) ?? (value.structure ? formatContextStructure(value.structure) : JSON.stringify(value, null, 2));
    try {await document.defaultView!.navigator.clipboard.writeText(text); copyNotice(anchor, '已复制');} catch {setManual(text);}
  }
  async function addPanel(anchor: HTMLElement) {
    const value = payload(), resource = {...studioResource(document, `react-${view}.json`, value, !remote ? detail?.feedbackAnchor : undefined, originalComponentEvidence(detail?.component.source)), page: value.page};
    await latest.current.addImage(resource); copyNotice(anchor, '已加入当前面板内容');
  }
  async function loadImage(role: ContextVisualRole) {
    const id = selectedRef.current; if (!id) return;
    imagePending.current?.abort(); const abort = new AbortController(); imagePending.current = abort;
    const ticket = epoch.current, revision = selectionRevision.current; setImage(undefined); setImageRole(role); setImageBusy(true); setMessage('');
    try {
      const sample = await read(id); if (!sample) throw Error('原组件已卸载。');
      const targetId = role === 'parent' ? sample.component.parentId : id;
      if (role === 'parent' && !targetId) throw Error('当前组件没有可读取的父组件。');
      let result: PromptResourceInput;
      if (remote) {
        if (role === 'page') throw Error('该 iframe 的原生 React 接口未提供页面范围截图。');
        const sources = await remote.invoke<{items: ObjectSource[]}>('objects.listSources');
        const source = sources.items.find(item => item.source.kind === 'local-component' && item.source.scopeId === remoteScope.current);
        if (!source) throw Error('原组件范围已结束。');
        result = await remote.invoke<PromptResourceInput>('objects.captureImage', {handle: {...source.source, id: targetId!}});
      } else if (role === 'page') {
        const captured = await captureHtmlVisuals(document, () => ticket === epoch.current, {element: document.documentElement, signal: abort.signal}, true, ['page']);
        const visual = captured.visual.find(image => image.role === 'page'); if (!visual) throw Error(captured.pageImageFailure);
        result = {source: 'file', name: 'react-page.png', mediaType: visual.mediaType, base64: visual.base64, capturedAt: visual.capturedAt, page: {url: document.location.href, title: document.title, frame: readFrameContext(document)}, gaps: captured.gaps};
      } else {
        if (!observer.current) throw Error('原观察器已结束。'); result = await captureLocalReactImage(document, observer.current, targetId!, abort.signal);
      }
      abort.signal.throwIfAborted(); assertCurrent(ticket); if (revision !== selectionRevision.current || !await read(id)) throw Error('原截图对象已变更。');
      abort.signal.throwIfAborted(); if (revision !== selectionRevision.current) throw Error('原截图对象已变更。'); setImage(result);
    } catch (error) {if (!abort.signal.aborted && ticket === epoch.current) setMessage(String(error));}
    finally {if (imagePending.current === abort) setImageBusy(false);}
  }
  function changeDepth(depth: number) {const next = Math.min(CONTEXT_MAX_NODES - 1, Math.max(0, depth)); setFiniteDepth(next); setRange({...range, depth: next});}
  const canRead = view === 'structure' ? !!projection?.nodes.length && (!range.rootId || !!detail) : !!detail;
  const pageId = usePageIds();
  const ids = (name: string) => pageId(`runtime-${name}`);
  const navigationTree = (inline: boolean) => <><input {...ids('structure-search')} aria-label="搜索页面结构" value={search} onChange={event => setSearch(event.currentTarget.value)} placeholder="搜索组件…" autoFocus={!inline}/><ReactStructureList area="navigation" structure={inventory && {...inventory, nodes: inventory.nodes.filter(node => node.label.toLowerCase().includes(search.toLowerCase()))}} selected={selected} select={id => {void select(id).then(selected => {if (selected && !inline) setNavigation(false);});}} preview={preview}/></>;
  return <div {...ids('inspector')} ref={root} className="dv-studio-panel hui-tool-column" aria-label="React 组件检查">
    <ToolPanelTools active={active}><IconButton {...ids('pick')} label="选择 Runtime 组件" aria-pressed={picking} onClick={startPick}><Crosshair/></IconButton>{!wide && <IconButton {...ids('structure-open')} ref={navigator} label="页面结构导航" aria-expanded={navigation} onClick={() => setNavigation(!navigation)}><ListTree/></IconButton>}</ToolPanelTools>
    <header {...ids('subject')} className="dv-studio-subject subject-heading"><Layers/><strong>{detail?.component.displayName ?? 'React 组件'}</strong><IconButton {...ids('refresh')} label="重新读取" onClick={() => void refresh()}><RefreshCw/></IconButton></header>
    {!compact && !picking && <>
      <nav {...ids('tabs')} className="hui-tool-tabs dv-studio-tabs view-tabs" role="tablist" aria-label="检查视图">{([['overview', '概览'], ['state', '属性与状态'], ['structure', '结构']] as const).map(([key, label]) => <button key={key} {...ids(`tab-${key}`)} aria-controls={ids("reader").id} role="tab" aria-selected={view === key} tabIndex={view === key ? 0 : -1} onKeyDown={navigateInspectionTabs} onClick={() => setView(key)}>{label}</button>)}</nav>
      {message && <p className="dv-studio-error" role="status">{message}</p>}
      <div className="dv-studio-reading-layout">
      {wide && <aside className="dv-studio-component-tree" aria-label="组件树">{navigationTree(true)}</aside>}
      <div {...ids("reader")} aria-labelledby={ids(`tab-${view}`).id} role="tabpanel" className="dv-studio-reader hui-tool-reader">
        {view === 'structure' ? <><div {...ids('structure-controls')} className="dv-studio-structure-controls"><IconButton {...ids('structure-focus')} label="聚焦所选组件" disabled={!selected || range.rootId === selected} onClick={() => setRange({...range, rootId: selected})}><Square/></IconButton><IconButton {...ids('structure-reset')} label="返回全局" disabled={!range.rootId} onClick={() => setRange({depth: range.depth})}><Monitor/></IconButton><small>{projection?.nodes.length ?? 0} 节点</small><StudioDepthControl depth={range.depth} onDepth={depth=>setRange({...range,depth})}/><IconButton {...ids('structure-boundaries')} label="显示结构边界" disabled={!!remote} title={remote ? 'iframe 原生接口当前仅支持单组件高亮' : undefined} aria-pressed={paint} onClick={() => setPaint(!paint)}>{paint ? <Eye/> : <EyeOff/>}</IconButton><IconButton {...ids('structure-labels')} label="显示外部名称标签" disabled={!paint || !!remote} aria-pressed={labels} onClick={() => setLabels(!labels)}><Tags/></IconButton></div><ReactStructureList area="structure" structure={projection} selected={selected} select={id => void select(id)} preview={preview}/></> : !detail ? <div className="dv-studio-empty">{reading ? '正在读取…' : selected ? (message ? '' : '未取得组件值，请重新读取。') : '从页面选择，或打开结构导航'}</div> : view === 'state' ? <div {...ids("values")} className="dv-live-values" key={detail.component.id}><section {...ids("props")}><h3>Props</h3><RuntimeValueTree value={detail.props} label="Props 键值"/></section>{detail.state !== undefined && <section {...ids("state")}><h3>组件状态</h3><RuntimeValueTree value={detail.state} label="组件状态值"/></section>}<section {...ids("hooks")}><h3>Hook 状态槽位</h3>{detail.slots.length ? <RuntimeValueTree label="Hook 状态槽位" value={Object.fromEntries(detail.slots.map(slot=>[`槽位 ${slot.index + 1}`,slot.preview]))}/> : <p className="dv-muted">未取得 Hook 槽位。</p>}</section></div> : <><h3>对象概况</h3><StudioValues value={detail.component}/><h3>读取范围</h3><pre>{detail.gaps.join('\n')}</pre><Button variant="quiet" onClick={() => void run(async () => {await latest.current.add(detail); setMessage('已加入完整组件信息。');})}>加入完整组件信息</Button></>}
      </div>
      </div>
      <footer {...ids('actions')} className="dv-studio-actions hui-tool-actions"><IconButton {...ids('copy')} label="复制当前面板内容" disabled={!canRead} onClick={event => {const anchor = event.currentTarget; void run(() => copy(anchor));}}><Copy/></IconButton><IconButton {...ids('screenshot-open')} ref={camera} label="截图并预览" disabled={!detail} onClick={() => {setImageOpen(true); void loadImage('selected');}}><Camera/></IconButton><small>{view === 'structure' ? `${range.rootId ? `聚焦：${inventory?.nodes.find(node => node.id === range.rootId)?.label ?? range.rootId}` : '全局'} · ${range.depth === null ? '全部' : `向下 ${range.depth} 层`}` : view === 'state' ? '属性与状态' : '概览'}</small><IconButton {...ids('add-to-feedback')} variant="primary" label="加入当前面板上下文" disabled={!canRead} onClick={event => {const anchor = event.currentTarget; void run(() => addPanel(anchor));}}><Plus/></IconButton></footer>
    </>}
    {!wide && active && open && !compact && !picking && navigation && <Popover {...ids('structure-popover')} triggerRef={navigator} open={navigation} onOpenChange={setNavigation} className="dv-studio-navigation" label="页面结构导航"><header><strong>页面结构</strong><IconButton {...ids('structure-close')} label="关闭结构导航" onClick={() => setNavigation(false)}><X/></IconButton></header>{message && <p role="status" className="dv-studio-error">{message}</p>}{navigationTree(false)}</Popover>}
    <Dialog {...ids('screenshot-dialog')} open={imageOpen} onOpenChange={open => {setImageOpen(open); if (!open) imagePending.current?.abort();}} title="截图" returnFocus={camera.current}><MediaReader className="dv-studio-capture" toolbar={<><nav aria-label="截图范围">{(['selected', 'parent', 'page'] as const).filter(role => !remote || role !== 'page').map(role => <Button key={role} {...ids(`screenshot-scope-${role}`)} variant="quiet" aria-pressed={imageRole === role} disabled={role === 'parent' && !detail?.component.parentId} onClick={() => void loadImage(role)}>{role === 'selected' ? '当前对象' : role === 'parent' ? '父级' : '页面'}</Button>)}</nav></>} footer={<><small>{image?.capturedAt ? new Date(image.capturedAt).toLocaleTimeString() : ''}</small><IconButton {...ids('screenshot-copy')} label="复制截图" disabled={!image} onClick={() => void run(async () => {const window = document.defaultView!, value = image!; if (!value.base64 || !value.capturedAt) throw Error('截图缺少原始图片字节或采集时间。'); const blob = await contextImagePng(document, {basis: 'dom-derived', capturedAt: value.capturedAt, mediaType: value.mediaType as 'image/png', base64: value.base64}); await window.navigator.clipboard.write([new window.ClipboardItem({'image/png': blob})]);})}><Copy/></IconButton>{image && <IconLink {...ids('screenshot-download')} label="下载截图" download={image.name} href={`data:${image.mediaType};base64,${image.base64}`}><Download size={14}/></IconLink>}<Button {...ids('screenshot-add-to-feedback')} variant="primary" disabled={!image || imageBusy} onClick={() => void run(async () => {await latest.current.addImage(image!); setImageOpen(false);})}><Plus size={13}/>加入反馈</Button></>}>{image ? <img src={`data:${image.mediaType};base64,${image.base64}`} alt={`${imageRole === 'selected' ? '当前对象' : imageRole === 'parent' ? '父级' : '页面'}截图`}/> : <div className="dv-studio-empty">{imageBusy ? '正在截图…' : '截图未取得'}{!imageBusy && <Button {...ids('screenshot-retry')} onClick={() => void loadImage(imageRole)}>重试</Button>}</div>}{message && <p role="alert">{message}</p>}</MediaReader></Dialog>
    <Dialog {...ids('copy-dialog')} open={manual !== undefined} onOpenChange={open => {if (!open) setManual(undefined);}} title="复制内容"><textarea className="dv-studio-source" aria-label="可复制的面板内容" readOnly value={manual ?? ''}/></Dialog>
  </div>;
}

function ReactStructureList({area, structure, selected, select, preview}: {area: "navigation" | "structure";structure?: InspectionStructure; selected?: string; select(id: string): void; preview(id?: string): void}) {
  const nodes = structure?.nodes ?? [], byId = new Map(nodes.map(node => [node.id, node]));
  function level(id: string) {let value = 0, parent = byId.get(id)?.parentId; const seen = new Set([id]); while (parent && byId.has(parent) && !seen.has(parent)) {seen.add(parent); value++; parent = byId.get(parent)?.parentId;} return value;}
  const ids = usePageIds();
  return <div {...ids(`runtime-${area}-tree`)} className="dv-studio-tree" onPointerLeave={() => preview()}>{nodes.map(node => <TreeRow key={node.id} {...ids(`runtime-${area}-node-${selectorKey(node.id)}`)} level={ level(node.id)} selected={selected === node.id} onPointerEnter={() => preview(node.id)} onFocus={() => preview(node.id)} onBlur={() => preview()} onClick={() => select(node.id)} label={node.label} icon={<Layers/>} trailing={<>{node.id === selected && <Check/>}</>}/>)}</div>;
}
