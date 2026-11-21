import {useEffect, useImperativeHandle, useRef, useState, type Ref} from 'react';
import {primaryStore, secondaryStore} from './stores';
type PanelApi = {getSnapshot(): {count: number; label: string}; setValue(value: unknown): {count: number}; reset(): void};
function MetricTile({label, value}: {label: string; value: number}) {return <div className="metric"><span>{label}</span><strong>{value}</strong></div>;}
function CounterPanel({label, store, ref}: {label: string; store: typeof primaryStore; ref: Ref<PanelApi>}) {
  const [count, setCount] = useState(store.getState().count);
  useEffect(() => store.subscribe(state => setCount(state.count)), [store]);
  useImperativeHandle(ref, () => ({getSnapshot: () => ({count: store.getState().count, label}), setValue(value: unknown) {if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 99) throw Error('count must be an integer from 0 to 99'); store.setState({count: value}); return {count: value};}, reset() {store.setState({count: 0});}}), [label, store]);
  return <article aria-label={label}><h2>{label}</h2><div className="metrics"><MetricTile label="计数" value={count}/><MetricTile label="双倍" value={count * 2}/></div><button onClick={() => store.setState({count: count + 1})}>增加 {label}</button><output aria-label={`${label}计数`}>{count}</output></article>;
}
export function ExplorationApp() {const primary = useRef<PanelApi>(null), secondary = useRef<PanelApi>(null); return <><h1>可探索的计数页面</h1><p>主面板和对照面板各有独立状态与公开方法。</p><div className="panels"><CounterPanel key="primary" label="主面板" store={primaryStore} ref={primary}/><CounterPanel key="secondary" label="对照面板" store={secondaryStore} ref={secondary}/></div></>;}
