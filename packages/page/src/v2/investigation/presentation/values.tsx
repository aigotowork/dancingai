/** Native values stay exact; everyday scalar facts do not require disclosure. */
import {useRef,useState,type ReactNode} from 'react';
import {DetailDisclosure} from '@dancingai/ui';
import {Braces,FileJson,Maximize2} from 'lucide-react';
import {Json, timeText} from '../shared.js';

export interface ValueEntry {name: string; value: unknown; observation?: string}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export function valueEntries(value: unknown): ValueEntry[] | null {
  if (Array.isArray(value)) return value.map((item, index) => ({name: `[${index}]`, value: item}));
  if (!record(value)) return null;
  if (value.$type === 'record' && Array.isArray(value.entries)) {
    return value.entries.map(entry => ({name: entry.key, value: entry.value}));
  }
  return '$type' in value ? null : Object.entries(value).map(([name, item]) => ({name, value: item}));
}
export function NativeValue({value, inline = false}: {value: unknown; inline?: boolean}) {
  const entries = valueEntries(value);
  if (entries) {
    const summary = Array.isArray(value) ? `Array(${entries.length})` : `{ ${entries.length} 个属性 }`;
    const content = <>
      {entries.length ? <ValueRows entries={entries} label="嵌套值" inline={inline}/> : <p className="dv-muted">{Array.isArray(value) ? '空数组 []' : '空对象 {}'}</p>}
      {record(value) && value.$type === 'record' && value.truncated !== undefined && <p className="dv-warning">序列化记录已截断：<NativeValue value={value.truncated}/></p>}
    </>;
    return inline ? <InlineValue summary={summary}>{content}</InlineValue> : <RuntimeDisclosure label="值详情" summary={<><Braces/><code>{summary}</code><Maximize2/></>} className="dv-runtime-object">{content}</RuntimeDisclosure>;
  }
  if (record(value) && typeof value.$type === 'string') {
    const label = value.$type === 'undefined' ? 'undefined' : value.$type === 'function' ? `ƒ ${value.value ?? ''}` : inline ? inlineMarker(value.$type, value.value) : `$type: ${value.$type}${typeof value.value === 'string' ? ` · ${value.value}` : ''}`;
    return <span className="dv-runtime-marker" data-value-kind={value.$type}><code>{label}</code>
      {Object.keys(value).some(key => !['$type', 'value'].includes(key)) && <RawValue value={value} label="序列化标记原值"/>}
    </span>;
  }
  if(typeof value==='string'&&value.length>120)return inline ? <InlineValue summary={`${JSON.stringify(value.slice(0, 64)).slice(0, -1)}…"`}><Json value={value}/></InlineValue> : <RuntimeDisclosure label="完整值" summary={<code>{JSON.stringify(value)}</code>}><Json value={value}/></RuntimeDisclosure>;
  return <code className="dv-runtime-scalar" data-value-kind={value === null ? 'null' : typeof value}>{typeof value === 'string' ? JSON.stringify(value) : String(value)}</code>;
}
function inlineMarker(kind: string, value: unknown) {
  if (kind === 'redacted') return '已隐藏';
  if (kind === 'circular') return '循环引用';
  if (kind === 'dom-node') return 'DOM 节点';
  if (kind === 'max-depth' || kind === 'max-total') return '已到采集上限';
  return typeof value === 'string' ? `${kind} · ${value}` : kind;
}
function InlineValue({summary, children}: {summary: string; children: ReactNode}) {
  const [expanded, setExpanded] = useState(false);
  return <details className="dv-runtime-object" onToggle={event => setExpanded(event.currentTarget.open)}><summary><code>{summary}</code></summary>{expanded && children}</details>;
}
export function ValueRows({entries, label, inline = false}: {entries: readonly ValueEntry[]; label: string; inline?: boolean}) {
  return <dl className="dv-runtime-values" aria-label={label}>{entries.map((entry, index) => <div className="dv-runtime-value-row" key={`${entry.name}:${index}`}>
    <dt title={entry.observation}>{entry.name}</dt><dd><NativeValue value={entry.value} inline={inline}/></dd>
  </div>)}</dl>;
}
export function NativeProperties({value}: {value: unknown}) {
  const entries = valueEntries(value);
  return <>{entries ? entries.length ? <ValueRows entries={entries} label="Props 键值"/> : <p className="dv-muted">无 Props · {Array.isArray(value) ? '空数组 []' : '空对象 {}'}</p> : <NativeValue value={value}/>}
    {record(value) && value.$type === 'record' && value.truncated !== undefined && <p className="dv-warning">Props 记录已截断：<NativeValue value={value.truncated}/></p>}
    <RawValue value={value} label="原始 Props"/>
  </>;
}
export function RawValue({value, label}: {value: unknown; label: string}) {
  return <RuntimeDisclosure label={label} className="dv-runtime-raw" summary={<><FileJson/><span>{label}</span><Maximize2/></>}><Json value={value}/></RuntimeDisclosure>;
}
export function ObservationStamp({at, label}: {at: number; label?: string}) {
  return <small className="dv-runtime-freshness" title={timeText(at)}><time dateTime={new Date(at).toISOString()}>{new Date(at).toLocaleTimeString('zh-CN', {hour12: false})}</time>{label && ` · ${label}`}</small>;
}

/** Open supporting material separately, retaining compact rows and the selected task. */
export function RuntimeDisclosure({label,summary,children,className=''}:{label:string;summary?:ReactNode;children:ReactNode;className?:string}){
 return <DetailDisclosure label={label} summary={summary} triggerClassName="dv-runtime-detail-trigger" className={`dv-runtime-disclosure ${className}`} dialogClassName="dv-runtime-detail-dialog">{children}</DetailDisclosure>;
}
