import {usePageIds, selectorKey} from '../../automation.js';
/** Lightweight retained-message reader; opening and copying never write to the draft or service. */
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Button, IconButton, Textarea} from '@dancingai/ui';
import {ArrowLeft, Clock3, Copy, X} from 'lucide-react';
import {copyText} from '../copy-text.js';
import {formatPromptConversation} from './format.js';
import type {CompositionHistory, ParkedFeedbackHistory} from './contracts.js';

type HistoryItems = Awaited<ReturnType<CompositionHistory['list']>>;
export function SubmissionHistory({document, source}: {document: Document; source: CompositionHistory}) {
  const ids = usePageIds();
  const trigger = useRef<HTMLButtonElement>(null), close = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const panel = trigger.current?.closest('.composer-panel');
    const background = panel ? [...panel.children].filter(node => !node.classList.contains('composer-history')).map(node => ({node, inert: node.hasAttribute('inert')})) : [];
    background.forEach(({node}) => node.setAttribute('inert', ''));
    close.current?.focus();
    return () => {
      background.forEach(({node, inert}) => {if (!inert) node.removeAttribute('inert');});
      if (trigger.current?.isConnected) trigger.current.focus({preventScroll: true});
    };
  }, [open]);
  const target = trigger.current?.closest<HTMLElement>('.composer-panel');
  return <>
    <Button {...ids("feedback-sent-open")} ref={trigger} className="composer-history-trigger" variant="quiet" aria-expanded={open} onClick={() => setOpen(true)}><Clock3 size={14}/><span>已发送</span></Button>
    {open && target && createPortal(<section {...ids("feedback-sent-overlay")} className="composer-history" role="region" aria-label="已发送" onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) {event.preventDefault(); event.stopPropagation(); setOpen(false);}
    }}>
      <header className="composer-history-heading"><strong>已发送</strong><IconButton {...ids("feedback-sent-close")} ref={close} label="关闭已发送" variant="quiet" onClick={() => setOpen(false)}><X size={14}/></IconButton></header>
      <SentFeedbackReader document={document} source={source}/>
    </section>, target)}
  </>;
}

/** Shared read-only content, used by the workspace's Sent tab and standalone composers. */
export function SentFeedbackReader({document, source}: {document: Document; source?: CompositionHistory}) {
  const ids = usePageIds();
  const [listing, setListing] = useState<HistoryItems>(), [selected, setSelected] = useState('');
  const [message, setMessage] = useState<{id: string; text: string; href?: string}>(), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [scope, setScope] = useState(0);
  useEffect(() => source?.subscribeScope?.(() => {
    setSelected(''); setMessage(undefined); setListing(undefined); setError(''); setNotice(''); setScope(value => value + 1);
  }), [source]);
  const [revision, setRevision] = useState(0), back = useRef<HTMLButtonElement>(null);
  useEffect(() => {if (selected) back.current?.focus();}, [selected]);
  useEffect(() => {
    if (!source) return;
    const controller = new AbortController(); setError(''); setNotice('');
    if (selected) {
      setMessage(undefined);
      source.read(selected, controller.signal).then(value => {if (!controller.signal.aborted) setMessage({id: selected, ...value});}, failed);
    } else {
      setListing(undefined);
      source.list(controller.signal).then(value => {if (!controller.signal.aborted) setListing(value);}, failed);
    }
    function failed(reason: unknown) {if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '无法读取已发送反馈');}
    return () => controller.abort();
  }, [selected, source, revision, scope]);
  const text = message?.id === selected ? message.text : undefined;
  const title = listing?.items.find(item => item.id === selected)?.title ?? '反馈详情';
  return <div {...ids("feedback-sent-reader")} className="composer-history-content">
    {selected && <header className="composer-history-heading"><IconButton {...ids("feedback-sent-back")} ref={back} label="返回已发送列表" variant="quiet" onClick={() => setSelected('')}><ArrowLeft size={14}/></IconButton><strong>{title}</strong></header>}
    {!selected && source?.parked && <ParkedFeedback key={scope} source={source.parked}/>}
    {!source ? <p className="composer-history-state">连接反馈服务后可查看已发送反馈。本地草稿仍会保留。</p> : error ? <div className="composer-history-state" role="alert"><p>{error}</p><Button {...ids("feedback-sent-retry")} variant="quiet" onClick={() => setRevision(value => value + 1)}>重新读取</Button></div> : selected ?
      text === undefined ? <p className="composer-history-state" role="status">正在读取…</p> : <HistoryMessage text={text}/> :
      !listing ? <p className="composer-history-state" role="status">正在读取…</p> : <HistoryList listing={listing} select={setSelected}/>}
    {selected && text !== undefined && !error && <footer className="composer-history-actions"><span role="status">{notice}</span>
      {message?.href && <a {...ids("feedback-sent-open-detail")} className="hui-button" href={message.href} target="_blank" rel="noopener noreferrer">打开反馈详情</a>}
      <Button {...ids("feedback-sent-copy")} variant="quiet" onClick={async event => {
        try {await copyText(document, text, event.currentTarget); setNotice('已复制');} catch {setNotice('复制失败，可选择正文复制');}
      }}><Copy size={14}/>复制提示词</Button></footer>}
  </div>;
}

function HistoryMessage({text}: {text: string}) {
  const ids = usePageIds();
  return <Textarea {...ids("feedback-sent-body")} className="composer-history-message" aria-label="已发送反馈正文" readOnly value={text}/>;
}
function HistoryList({listing, select}: {listing: HistoryItems; select(id: string): void}) {
  const ids = usePageIds();
  return <div {...ids("feedback-sent-list")} className="composer-history-list" role="list" aria-label="已发送反馈列表">
    {!listing.items.length && <p className="composer-history-state">暂无已发送反馈</p>}
    {listing.items.map(item => <div role="listitem" key={item.id}><button {...ids(`feedback-sent-item-${selectorKey(item.id)}`)} type="button" className="composer-history-row" onClick={() => select(item.id)}>
      <strong>{item.title}</strong>{item.preview && <span>{item.preview}</span>}{item.createdAt && <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('zh-CN', {year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false})}</time>}
    </button></div>)}
    {!listing.complete && <p className="composer-history-state">仅显示本次载入的反馈</p>}
  </div>;
}

function ParkedFeedback({source}: {source: ParkedFeedbackHistory}) {
  const ids = usePageIds();
  const [entries, setEntries] = useState<Awaited<ReturnType<ParkedFeedbackHistory['list']>>>([]);
  const [selected, setSelected] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    void source.list().then(items => {if (!controller.signal.aborted) setEntries(items);}, () => {if (!controller.signal.aborted) setNotice('无法读取待核对记录。');});
    return () => {controller.abort(); pending.current?.abort(); pending.current = undefined;};
  }, [source]);
  const entry = entries.find(item => item.id === selected);
  async function lookup(id: string) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true); setNotice('正在核对…');
    try {
      const result = await source.lookup(id, controller.signal);
      if (controller.signal.aborted) return;
      setEntries(items => items.map(item => item.id === id ? {...item, result} : item));
      setNotice(result.state === 'saved' ? '原请求已保存。' : result.message);
    } catch {if (!controller.signal.aborted) setNotice('请连接原项目后核对。');}
    finally {if (pending.current === controller) {pending.current = undefined; setBusy(false);}}
  }
  if (!entries.length && !notice) return null;
  return <section {...ids("feedback-parked-list")} className="composer-history-list" aria-label="待核对反馈">
    <strong>待核对</strong>
    {entries.map(item => <Button key={item.id} {...ids(`feedback-parked-item-${selectorKey(item.id)}`)} variant="quiet" data-control="feedback-parked-request" aria-expanded={selected === item.id}
      onClick={() => {pending.current?.abort(); pending.current = undefined; setBusy(false); setSelected(value => value === item.id ? '' : item.id); setNotice('');}}>{item.title}</Button>)}
    {entry && <>
      <p>{entry.id}</p>
      <Textarea readOnly aria-label="原稿快照" value={entry.content.map(content => formatPromptConversation(content)).join('\n\n')}/>
      <Textarea readOnly aria-label="原请求回执" value={JSON.stringify(entry.result, (key, value) => key === 'bytesBase64' ? '[已保留]' : value, 2)}/>
      <Button {...ids("feedback-parked-lookup")} data-control="feedback-lookup-parked" variant="quiet" disabled={busy} onClick={() => void lookup(entry.id)}>核对原请求</Button>
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
