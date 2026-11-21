/** @aiPurpose Keep idea tags and page provenance together in the editor title row. */
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {useRef} from 'react';
import {Button, Input, Select} from '@dancingai/ui';
import {Tags, Link} from 'lucide-react';

type MetadataOptions = {tags(): readonly string[]; available(): readonly string[]; source?: {title: string; url: string}; change(tags: string[]): void};
function closeDisclosure(event: React.KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== 'Escape' || event.nativeEvent.isComposing || !event.currentTarget.open) return;
  event.preventDefault(); event.stopPropagation(); event.currentTarget.open = false;
  event.currentTarget.querySelector('summary')?.focus();
}
function IdeaTagEditor({options}: {options: MetadataOptions}) {
  const custom = useRef<HTMLInputElement>(null), tags = options.tags();
  const available = [...new Set(['反馈', '灵感', '任务', '参考', ...options.available()])].filter(tag => !tags.includes(tag));
  const full = tags.length >= 20;
  return <details className="ideas-tags" aria-label="草稿标签" onKeyDown={closeDisclosure}>
    <summary className="ideas-metadata-toggle" title="编辑草稿标签" aria-label={tags.length ? `编辑草稿标签，已选 ${tags.length} 个` : '编辑草稿标签'}><Tags size={14} aria-hidden="true"/>{tags.length > 0 && <span>{tags.length}</span>}</summary>
    <div className="ideas-metadata-popup ideas-tag-options">
      {tags.map(tag => <Button key={tag} className="ideas-tag" aria-label={`移除标签 ${tag}`} variant="quiet" onClick={() => options.change(tags.filter(value => value !== tag))}>#{tag} ×</Button>)}
      <Select aria-label="选择草稿标签" value="" disabled={full} onChange={event => {if (event.target.value) options.change([...tags, event.target.value]);}}><option value="">选择标签…</option>{available.map(tag => <option key={tag} value={tag}>{tag}</option>)}</Select>
      <Input ref={custom} aria-label="添加草稿标签" placeholder="+ 自定义标签" maxLength={40} disabled={full} onKeyDown={event => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault(); const value = event.currentTarget.value.replace(/^#/, '').trim();
        if (value && !tags.includes(value)) {options.change([...tags, value]); if (custom.current) custom.current.value = '';}
      }}/>
      {full && <small>每条最多 20 个标签</small>}
    </div>
  </details>;
}
function IdeaSource({source}: {source: MetadataOptions['source']}) {
  return <details className="ideas-source" onKeyDown={closeDisclosure}>
    <summary className="ideas-metadata-toggle" title="草稿来源" aria-label="草稿来源"><Link size={14} aria-hidden="true"/></summary>
    <div className="ideas-metadata-popup ideas-source-options">{source ? <><strong>{source.title}</strong><a href={source.url} target="_blank" rel="noreferrer">{source.url}</a></> : '无页面来源'}</div>
  </details>;
}
/** @aiPurpose Present per-idea metadata without owning its persistence. @aiUsage The collection supplies optimistic tags and the original source; edits use its CAS operation. */
function IdeaMetadata({options}: {options: MetadataOptions}) {
  return <><IdeaTagEditor options={options}/><IdeaSource source={options.source}/></>;
}
const metadataStyles = `@scope (.ideas-metadata) {
:scope{--idea-meta-control:28px;--idea-meta-icon:14px;--idea-meta-gap:4px;--idea-meta-popup:268px;--idea-meta-inset:32px;--idea-meta-padding:10px;--idea-meta-font:12px;--idea-meta-layer:4;--idea-meta-border:1px;display:flex;align-items:center;gap:var(--idea-meta-gap);flex:none}
.ideas-tags,.ideas-source{position:relative;flex:none}.ideas-metadata-toggle{display:flex;align-items:center;justify-content:center;gap:var(--idea-meta-gap);min-width:var(--idea-meta-control);height:var(--idea-meta-control);padding:0;color:var(--hui-muted);list-style:none;cursor:pointer;border-radius:var(--hui-radius);font-size:var(--idea-meta-font)}.ideas-metadata-toggle::-webkit-details-marker{display:none}.ideas-metadata-toggle svg{display:block;flex:none}.ideas-metadata-toggle:hover,.ideas-metadata-toggle:focus-visible,details[open]>.ideas-metadata-toggle{background:var(--hui-selected);color:var(--hui-accent)}
.ideas-metadata-popup{position:absolute;top:100%;right:0;box-sizing:border-box;width:var(--idea-meta-popup);max-width:calc(100vw - var(--idea-meta-inset));padding:var(--idea-meta-padding);border:var(--idea-meta-border) solid var(--hui-border);border-radius:var(--hui-radius);background:var(--hui-surface);box-shadow:var(--hui-shadow);font-size:var(--idea-meta-font);z-index:var(--idea-meta-layer)}
.ideas-tag-options{display:flex;flex-wrap:wrap;gap:var(--idea-meta-gap)}.ideas-tag-options .hui-input{width:100%;min-width:0;font-size:var(--idea-meta-font)}.ideas-tag-options small{color:var(--hui-muted)}.ideas-tag{font-size:var(--idea-meta-font);min-height:var(--idea-meta-control)}.ideas-source-options{display:flex;flex-direction:column;gap:var(--idea-meta-gap);overflow-wrap:anywhere;white-space:normal}.ideas-source-options a{color:var(--hui-accent)}
}`;
export function createIdeaMetadata(document: Document, options: MetadataOptions) {
  const element = document.createElement('div'); element.className = 'ideas-metadata';
  const root = createRoot(element);
  const render = () => flushSync(() => root.render(<><style>{metadataStyles}</style><IdeaMetadata options={options}/></>));
  render();
  return {element, render, dispose() {queueMicrotask(() => root.unmount());}};
}
