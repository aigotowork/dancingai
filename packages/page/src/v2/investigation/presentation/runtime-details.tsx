/** Read props and rendered content together; Hook state keeps its independent capture authority. */
import {useEffect} from 'react';
import {IconButton} from '@dancingai/ui';
import {RefreshCw} from 'lucide-react';
import type {ComponentDetailResult} from '@dancingai/inspection-contracts/protocol';
import type {PageV2Scope} from '../../contracts.js';
import {readRuntimeExploration} from '../../../context-workspace/provider.js';
import {ReadNotice, useRead} from '../shared.js';
import {NativeProperties, ObservationStamp, RuntimeDisclosure} from './values.js';

export function RuntimeDetails({scope, componentId}: {scope: PageV2Scope; componentId: string}) {
  const {state, read} = useRead<ComponentDetailResult>(scope);
  const refresh = () => read(async () => {
    const result = await readRuntimeExploration(scope, {kind: 'detail', componentId});
    if (result.kind !== 'detail' || result.componentId !== componentId) throw new Error('组件详情响应与当前对象不匹配。');
    return result;
  });
  useEffect(() => {void refresh();}, [scope, componentId]);
  const result = state.status === 'ready' ? state.data : undefined;
  return <section className="dv-runtime-facts" aria-label="组件属性与渲染内容">
    <div className="dv-runtime-section-heading"><h3>属性</h3>{result && <ObservationStamp at={result.capturedAt}/>}
      <IconButton label="重新读取属性与内容" variant="quiet" disabled={state.status === 'loading'} onClick={() => void refresh()}><RefreshCw size={14}/></IconButton>
    </div>
    <ReadNotice state={state}/>
    {result && <>
      {result.props.status === 'found' ? <NativeProperties value={result.props.value}/> : <p className="dv-muted">Props 不可用：{result.props.reason}</p>}
      <RenderedContent dom={result.dom}/>
    </>}
  </section>;
}
export function RenderedContent({dom}: {dom: ComponentDetailResult['dom']}) {
  return <section className="dv-runtime-content" aria-label="Runtime DOM 语义">
    <div className="dv-runtime-section-heading"><h3>渲染内容</h3>{dom.status === 'found' && <small className="dv-muted">{dom.value.roots.length} 个根节点</small>}</div>
    {dom.status === 'unavailable' ? <p className="dv-muted">DOM 不可用：{dom.reason}</p> : <>
      {!dom.value.roots.length && <p className="dv-muted">未返回渲染根节点。</p>}
      {dom.value.roots.map((root, index) => <article className="dv-runtime-dom-root" key={index}>
        <p className="dv-runtime-dom-identity"><code>&lt;{root.tag}&gt;</code>{root.role && <span>{root.role}</span>}{root.name && <strong>{root.name}</strong>}</p>
        {root.description && <p className="dv-muted">{root.description}</p>}
        <p className="dv-runtime-rendered-text">{root.text || <span className="dv-muted">无文本内容</span>}</p>
      </article>)}
      {dom.value.truncated && <p className="dv-warning">渲染内容已截断。</p>}
      {!!dom.value.gaps.length && <RuntimeDisclosure className="dv-runtime-limitations" label={`DOM 观察限制 · ${dom.value.gaps.length}`}><ul>{dom.value.gaps.map((gap, index) => <li key={index}>{gap}</li>)}</ul></RuntimeDisclosure>}
    </>}
  </section>;
}
