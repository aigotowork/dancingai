/** Render the canonical component tree and read results for the selected online Document. */
import {useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode} from 'react';
import {ChoiceGroup, CodeBlock} from '@dancingai/ui';
import {RPC_ERROR_CODES, type RuntimeSession} from '@dancingai/inspection-contracts/protocol';
import type {ComponentWorkspaceReader, DevtoolsComponentSummary} from '@dancingai/inspection-page/inspection-ui/workspace/components';
import type {InspectionPeer} from '../../inspection/AdmittedInvestigation';
import * as UI from '../presentation';
import {openNativeComponentReader} from './native-session';
import type {ServiceAdmission} from '../../service-feedback/admission';
import type {ServiceLocation} from '../../service-feedback/navigation';
import {nativeFeedbackPolicy, prepareNativeFeedbackDraft, type NativeFeedbackField} from './native-feedback';

type DocumentReaderProps = {
  peer: InspectionPeer;
  session: RuntimeSession;
  isSelected(): boolean;
  documentPanel: ReactNode;
  admission: ServiceAdmission;
  location: ServiceLocation;
  onDraft(id: string): void;
};

export function NativeObjectInspector(props: DocumentReaderProps) {
  const [attempt, retry] = useState(0);
  return <NativeDocumentReader key={attempt} {...props} retry={() => retry(value => value + 1)}/>;
}

function NativeDocumentReader(props: DocumentReaderProps & {retry(): void}) {
  const {peer, session, isSelected, documentPanel, retry} = props;
  const [opened, setOpened] = useState<Awaited<ReturnType<typeof openNativeComponentReader>>>();
  const [failure, setFailure] = useState('');
  const selected = useRef(isSelected);
  useLayoutEffect(() => {selected.current = isSelected;}, [isSelected]);
  useLayoutEffect(() => {
    let active = true, reader: ComponentWorkspaceReader | undefined;
    const current = () => active && selected.current();
    void openNativeComponentReader(peer, session, current, reason => {
      reader?.dispose(); setOpened(undefined); setFailure(reason);
    }).then(value => {
      if (!current()) {value.reader.dispose(); return;}
      reader = value.reader;
      setOpened(value);
      if (value.info.capabilities.includes('component-index')) void reader.commands.refreshComponents();
    }).catch(error => {if (current()) setFailure(error instanceof Error ? error.message : '无法读取原文档。');});
    return () => {active = false; reader?.dispose();};
  }, [peer, session.projectId, session.id, session.connectedAt]);

  if (!opened) return <><UI.InspectionTree>{failure
    ? <><p role="alert">{failure}</p><UI.Button onClick={retry}>重试原文档</UI.Button></> : <p role="status">正在确认文档能力…</p>}</UI.InspectionTree>{documentPanel}</>;
  if (!opened.info.capabilities.includes('component-index')) return <><UI.InspectionTree><p>此文档未提供组件索引。</p>
    <UI.Button onClick={retry}>重新读取文档能力</UI.Button></UI.InspectionTree>{documentPanel}</>;
  return <NativeComponentReader {...props} reader={opened.reader}/>;
}

function NativeComponentReader(props: DocumentReaderProps & {reader: ComponentWorkspaceReader; retry(): void}) {
  const {reader, retry, documentPanel} = props;
  const state = useSyncExternalStore(reader.subscribe, reader.getState), view = reader.getView();
  const [tab, setTab] = useState<'source' | 'state'>('source');
  const tree = view.componentTree, treeResult = state.componentTree;
  const hasMore = (treeResult.status === 'ready' || treeResult.status === 'empty') && !!treeResult.data.nextCursor && tree.roots.length < 1000;
  const component = view.selectedComponent;
  const source = view.componentSource, resource = state.componentState;
  const missing = (resource.status === 'ready' && resource.data.status === 'not-found') ||
    source.failure?.code === RPC_ERROR_CODES.componentNotFound || source.failure?.code === RPC_ERROR_CODES.scopedResourceNotFound;
  const stateAvailable = view.capabilities.some(item => item.id === 'hook-state' && item.status === 'available');
  function choose(id: string) {
    setTab('source');
    void reader.commands.selectComponent(id);
  }
  return <>
    <UI.InspectionTree meta={tree.roots.length ? `${tree.roots.length} 个根组件` : undefined}
      actions={<UI.Button onClick={retry}>刷新组件</UI.Button>}>
      {tree.status === 'loading' && <p role="status">正在读取组件…</p>}
      {tree.failure && <p role="alert">组件读取失败：{tree.failure.message}</p>}
      {tree.status === 'empty' && <p>此文档没有已索引的组件。</p>}
      <ul className="native-component-list">{tree.roots.map(item => <NativeComponentNode key={item.id} item={item} state={state}
        reader={reader} choose={choose}/>)}</ul>
      {hasMore && <UI.Button onClick={() => void reader.commands.refreshComponents({more: true})}>读取更多根组件</UI.Button>}
      {tree.truncated && <p>仅显示已读取的组件。</p>}
    </UI.InspectionTree>
    <div className="native-detail">
    <details className="native-document-details"><summary>文档信息</summary>{documentPanel}</details>
    <UI.InspectionInspector identity={<strong>{component?.displayName ?? '选择组件'}</strong>} tabs={component && !missing &&
      <ChoiceGroup<'source' | 'state'> label="组件材料" value={tab} onValueChange={setTab}
        choices={[{value: 'source', label: '源码位置'}, {value: 'state', label: '状态'}]}/>}>
      {missing ? <p role="alert">原组件已卸载或不再可读。请刷新组件。</p>
        : component && (tab === 'source' ? <NativeSource value={source}/> : <NativeState available={stateAvailable}
          resource={resource} refresh={() => void reader.commands.refreshComponentState()}/>)}
      {component && !missing && <NativeFeedback key={component.id} {...props}/>}
    </UI.InspectionInspector>
    </div>
  </>;
}

function NativeComponentNode({item, state, reader, choose}: {item: DevtoolsComponentSummary; state: ReturnType<ComponentWorkspaceReader['getState']>; reader: ComponentWorkspaceReader; choose(id: string): void}) {
  const [open, setOpen] = useState(false);
  const children = state.componentChildren[item.id];
  const loaded = children?.status === 'ready' || children?.status === 'empty' ? children.data : [];
  return <li><div className="native-component-row">
    {item.childCount > 0 && <UI.Button variant="quiet" aria-label={`${open ? '折叠' : '展开'} ${item.displayName}`} aria-expanded={open}
      onClick={() => {setOpen(!open); if (!open) void reader.commands.expandComponent(item.id);}}>{open ? '−' : '+'}</UI.Button>}
    <button className="native-component-name" type="button" aria-pressed={state.selectedComponentId === item.id}
      onClick={() => choose(item.id)}>{item.displayName}</button>
  </div>
    {open && <>
      {children?.status === 'loading' && <p role="status">正在读取子组件…</p>}
      {children?.status === 'error' && <UI.Button onClick={() => void reader.commands.expandComponent(item.id)}>重试读取子组件</UI.Button>}
      {loaded.length > 0 && <ul className="native-component-list">{loaded.map(value =>
        <NativeComponentNode key={value.id} item={value} state={state} reader={reader} choose={choose}/>)}</ul>}
      {state.componentChildrenCursor?.[item.id] && loaded.length < 1000 &&
        <UI.Button onClick={() => void reader.commands.expandComponent(item.id, {more: true})}>读取更多子组件</UI.Button>}
    </>}
  </li>;
}

function NativeSource({value}: {value: ReturnType<ComponentWorkspaceReader['getView']>['componentSource']}) {
  if (value.status === 'loading') return <p role="status">正在读取源码位置…</p>;
  if (value.failure) return <p role="alert">源码位置读取失败：{value.failure.message}</p>;
  if (!value.source) return <p>原文档未提供此组件的源码位置。</p>;
  const {file, line, column} = value.source;
  return <CodeBlock className="code-reading" label="运行时提供的位置" value={`${file}:${line}${column === undefined ? '' : ':' + column}`}/>;
}

function NativeState({available, resource, refresh}: {available: boolean; resource: ReturnType<ComponentWorkspaceReader['getState']>['componentState']; refresh(): void}) {
  if (!available) return <p>此文档未提供组件状态读取。</p>;
  const result = resource.status === 'ready' ? resource.data : undefined;
  return <div className="native-state">
    <UI.Button pending={resource.status === 'loading'} disabled={resource.status === 'loading'} onClick={refresh}>{result ? '刷新状态' : '读取状态'}</UI.Button>
    {resource.status === 'error' && <p role="alert">状态读取失败：{resource.failure.message}</p>}
    {result?.status === 'error' && <p role="alert">状态读取失败：{result.error.message}</p>}
    {result?.status === 'unavailable' && <p>该组件未注册状态采集器。</p>}
    {result?.status === 'found' && <>
      {result.adapterErrors.length > 0 && <p role="status">部分状态未能读取。</p>}
      <CodeBlock className="code-reading" label="已读取的具名状态" value={JSON.stringify(result.snapshot, null, 2)}/>
    </>}
  </div>;
}


function NativeFeedback({admission, location, session, peer, reader, isSelected, onDraft}: DocumentReaderProps & {reader: ComponentWorkspaceReader}) {
  const [fields, setFields] = useState<NativeFeedbackField[]>([]);
  const [pending, setPending] = useState(false), [error, setError] = useState('');
  const selected = useRef(isSelected);
  useLayoutEffect(() => {selected.current = isSelected;}, [isSelected]);
  const active = useRef(true);
  useLayoutEffect(() => {active.current = true; return () => {active.current = false;};}, []);
  const state = reader.getState();
  const policy = nativeFeedbackPolicy(admission, location.spaceId, session);
  if (!policy) return <p className="native-reading-note">只读 · 当前服务未授权将在线组件材料带入反馈。</p>;
  const ready = (field: NativeFeedbackField) => field === 'identity' ||
    (field === 'state' ? state.componentState.status === 'ready' && state.componentState.data.status === 'found'
      : state.componentSource.status === 'ready' && state.componentSource.data !== null);
  async function prepare() {
    if (pending) return;
    setPending(true); setError('');
    try {
      const id = await prepareNativeFeedbackDraft({admission, spaceId: location.spaceId, session, peer, reader, fields,
        isSelected: () => active.current && selected.current()});
      if (active.current) onDraft(id);
    } catch (error) {
      if (active.current) setError(error instanceof Error ? error.message : '无法准备组件材料。');
    } finally {if (active.current) setPending(false);}
  }
  return <div className="native-feedback">
    <fieldset disabled={pending}>
      <legend>带入反馈的材料</legend>
      {([['identity', '组件身份'], ['state', '已读状态'], ['source', '源码位置']] as const).filter(([field]) => policy.fields.includes(field))
        .map(([field, label]) => <label key={field}><input type="checkbox" checked={fields.includes(field) && ready(field)}
          disabled={!ready(field)} onChange={event => setFields(values => event.target.checked ? [...values, field] : values.filter(value => value !== field))}/>{label}</label>)}
    </fieldset>
    <UI.Button disabled={pending || !fields.length || fields.some(field => !ready(field))} pending={pending} onClick={() => void prepare()}>反馈此组件</UI.Button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
