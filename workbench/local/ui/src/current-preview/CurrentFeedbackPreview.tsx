/** @aiPurpose Exercise public current Feedback presentation with labelled finite data and host-owned local selection. */
import {useRef, useState} from 'react';
import {FeedbackCollection, RecordContent, type FeedbackCollectionFilter} from '@dancingai/inspection-page/feedback-ui';
import {Button, Field, Notice, Select, Surface} from '@dancingai/ui';
import {sampleRead, sampleResult, type PreviewCase} from './fixtures';
import {FoundationPreview} from './FoundationPreview';
import '@dancingai/ui/styles.css';
import './preview.css';

/** @aiPurpose Keep loading, failure, coverage and local navigation available in DEV and Storybook. @aiUsage Demonstration only; it never mounts a service or writes browser storage. */
export function CurrentFeedbackPreview({initialCase = 'loaded'}: {initialCase?: PreviewCase}) {
  const [scene, setScene] = useState<PreviewCase>(initialCase);
  const [filter, setFilter] = useState<FeedbackCollectionFilter>({queue: 'all', search: ''});
  const [selected, setSelected] = useState<string>();
  const [page, setPage] = useState(1);
  const panel = useRef<HTMLDivElement>(null), opener = useRef<HTMLElement | null>(null);
  function back() {setSelected(undefined); requestAnimationFrame(() => opener.current?.focus());}
  return <Surface className="current-preview"><main>
    <header><h1>当前反馈 · 交互预览</h1><Notice title="展示样例 · 仅在内存中交互">以下内容用于检查界面状态，没有连接工作目录、历史 provider 或写入服务。</Notice></header>
    <Field label="模拟读取状态">{control => <Select {...control} value={scene} onChange={event => {setScene(event.target.value as PreviewCase); setSelected(undefined); setPage(1);}}>
      <option value="loaded">已载入</option><option value="empty">空结果</option><option value="loading">正在读取</option><option value="error">读取失败</option><option value="partial">部分结果</option>
    </Select>}</Field>
    <div ref={panel}>
      <div hidden={selected !== undefined}><FeedbackCollection
        value={scene === 'loading' || scene === 'error' ? undefined : sampleResult(scene)}
        loading={scene === 'loading'} error={scene === 'error' ? '展示样例：目录暂时不可用' : undefined}
        filter={filter} onFilterChange={setFilter} selected={selected}
        href={address => `?preview=controlled#${encodeURIComponent(address)}`}
        onSelect={address => {opener.current = document.activeElement as HTMLElement; setSelected(address); requestAnimationFrame(() => panel.current?.querySelector<HTMLButtonElement>('[data-preview-back]')?.focus());}}
        pagination={{page, pageSize: 2, onPageChange: setPage}}/></div>
      {selected !== undefined && <section aria-label="展示意见详情"><Button data-preview-back onClick={back}>返回反馈列表</Button><h2>展示意见正文</h2><RecordContent value={sampleRead(selected)}/></section>}
    </div>
    <FoundationPreview/>
  </main></Surface>;
}
