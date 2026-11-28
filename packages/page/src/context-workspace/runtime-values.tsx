import {usePageIds} from '../automation.js';
import {useEffect, useState, type ReactNode} from 'react';
import {isGetComponentStateResult, type ComponentDetailResult, type GetComponentStateResult} from '@dancingai/inspection-contracts/protocol';
import type {PageV2Scope} from '../v2/contracts.js';
import {ObservationStamp, RawValue, ValueRows, valueEntries, NativeValue} from '../v2/investigation/presentation/values.js';
import {readRuntimeExploration} from './provider.js';

const refreshInterval = 160;

export function RuntimeValueTree({value, label, hideInstrumentation = false}: {value: unknown; label: string; hideInstrumentation?: boolean}) {
  const entries = valueEntries(value)?.filter(entry => !hideInstrumentation || !entry.name.startsWith('data-dancingai-'));
  if (!entries) return <NativeValue value={value} inline/>;
  const truncated = value !== null && typeof value === 'object' && '$type' in value && value.$type === 'record' && 'truncated' in value ? value.truncated : undefined;
  return <>{entries.length ? <ValueRows entries={entries} label={label} inline/> : <code>{Array.isArray(value) ? '[]' : '{}'}</code>}
    {truncated !== undefined && <p className="dv-warning">记录已截断：<NativeValue value={truncated} inline/></p>}
  </>;
}

type Reading<T> = {data?: T; pending: boolean; error?: string};

function useRuntimeValues(scope: PageV2Scope, componentId: string, active: boolean, revision: number) {
  const [props, setProps] = useState<Reading<ComponentDetailResult>>({pending: true});
  const [hooks, setHooks] = useState<Reading<GetComponentStateResult>>({pending: true});
  useEffect(() => {
    if (!active || !scope.isCurrent()) return;
    const lifetime = new AbortController();
    const current = () => !lifetime.signal.aborted && scope.isCurrent();
    const params = {componentId};
    const refreshLane = <T,>(read: () => Promise<T>, isTransient: (result: T) => boolean, set: (update: (previous: Reading<T>) => Reading<T>) => void) => {
      let busy = false, queued = false;
      const refresh = async () => {
        if (!current()) return;
        if (busy) {queued = true; return;}
        busy = true;
        set(previous => previous.data ? {data: previous.data, pending: true} : {pending: true});
        try {
          let data = await read();
          if (!current()) return;
          if (isTransient(data)) {
            data = await read();
            if (isTransient(data)) throw Error('组件正在更新，请稍后重试。');
          }
          if (current()) set(() => ({data, pending: false}));
        } catch (error) {
          if (current()) set(previous => ({...previous, pending: false, error: error instanceof Error ? error.message : String(error)}));
        } finally {
          busy = false;
          if (queued) {queued = false; void refresh();}
        }
      };
      return refresh;
    };
    const refreshProps = refreshLane(async () => {
      const result = await readRuntimeExploration(scope, {kind: 'detail', ...params}, lifetime.signal);
      if (result.kind !== 'detail' || result.componentId !== componentId) throw Error('属性响应与当前组件不匹配。');
      return result;
    }, result => result.props.status === 'unavailable' && result.props.reason === 'stale/association-invalidated', setProps);
    const refreshHooks = refreshLane(async () => {
      const result = await scope.transport.request({method: 'get_component_state', sessionId: scope.session.id, params});
      if (!isGetComponentStateResult(result, params)) throw Error('状态响应与当前组件不匹配。');
      return result;
    }, result => result.status === 'error' && result.error.code === 'collection-invalidated', setHooks);
    const refresh = () => {void refreshProps(); if (scope.capabilities.includes('hook-state')) void refreshHooks();};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = scope.subscribeComponentChanges?.(() => {
      if (!current() || timer !== undefined) return;
      timer = setTimeout(() => {timer = undefined; refresh();}, refreshInterval);
    });
    refresh();
    return () => {lifetime.abort(); clearTimeout(timer); unsubscribe?.();};
  }, [scope, componentId, active, revision]);
  return {props, hooks};
}

export function RuntimeValues({scope, componentId, active, revision}: {scope: PageV2Scope; componentId: string; active: boolean; revision: number}) {
  const ids = usePageIds();
  const {props, hooks} = useRuntimeValues(scope, componentId, active, revision);
  const hookResult = hooks.data, propResult = props.data;
  return <div {...ids("runtime-values")} className="dv-live-values">
    <section {...ids("runtime-props")} aria-label="Props" aria-busy={props.pending}>
      <h3>Props {propResult && <ObservationStamp at={propResult.capturedAt} label="快照"/>}</h3>
      <ReadingNotice reading={props}/>
      {propResult?.props.status === 'found' ? <><RuntimeValueTree value={propResult.props.value} label="Props 键值" hideInstrumentation/><RawValue label="原始 Props" value={propResult.props.value}/></> : propResult && <p className="dv-muted">Props 不可用：{propResult.props.reason}</p>}
    </section>
    <section {...ids("runtime-hooks")} aria-label="Hook 状态" aria-busy={scope.capabilities.includes('hook-state') && hooks.pending}>
      <h3>Hook 状态 {hookResult?.status === 'found' && <ObservationStamp at={hookResult.snapshot.capturedAt} label={hookResult.cacheStatus === 'hit' ? '缓存快照' : '快照'}/>}</h3>
      {scope.capabilities.includes('hook-state') ? <><ReadingNotice reading={hooks}/>{hookResult && <HookValues result={hookResult}/>}</> : <p className="dv-muted">当前 Runtime 不支持 Hook 状态读取。</p>}
    </section>
  </div>;
}

function ReadingNotice({reading}: {reading: Reading<unknown>}) {
  return <>{reading.pending && <p className="dv-muted" role="status">{reading.data ? '正在更新，保留上次快照…' : '正在读取…'}</p>}{reading.error && <p role="alert" className="dv-error">{reading.data ? '更新失败，保留上次快照：' : '读取失败：'}{reading.error}</p>}</>;
}

function HookValues({result}: {result: GetComponentStateResult}): ReactNode {
  if (result.status === 'not-found') return <p className="dv-muted">组件已不在当前页面。</p>;
  if (result.status === 'unavailable') return <p className="dv-muted">当前 Runtime 未提供状态采集器。</p>;
  if (result.status === 'error') return <p className="dv-error" role="alert">状态读取失败：{result.error.message}</p>;
  const hooks = result.snapshot.hooks ?? [], external = result.snapshot.relatedGlobalState ?? [];
  return <>
    {hooks.length ? <ValueRows label="Hook 值" entries={hooks.map(hook => ({name: hook.name ?? `槽位 ${hook.index + 1}`, value: hook.value, ...(hook.kind ? {observation: hook.kind} : {})}))} inline/> : <p className="dv-muted">未返回 Hook 状态值。</p>}
    {!!external.length && <><h4>外部状态</h4><ValueRows label="外部状态" entries={external.map(store => ({name: store.adapter, value: store.value}))} inline/></>}
    {result.adapterErrors.map(error => <p className="dv-warning" key={error.adapterId}>{error.adapterId}：{error.message}</p>)}
    <RawValue label="原始状态快照" value={result}/>
  </>;
}
