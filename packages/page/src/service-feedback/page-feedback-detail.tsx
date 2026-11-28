import {usePageIds, selectorKey} from '../automation.js';
import {useEffect, useRef, useState} from 'react';
import {Badge, Button, Dialog, Empty, IconButton, Notice} from '@dancingai/ui';
import {ArrowLeft, ChevronRight, ExternalLink, MessageSquare, Paperclip} from 'lucide-react';
import type {FeedbackClient} from '@dancingai/api/feedback';
import {createMessageHistory, type FeedbackMessage} from './history.js';
import {sentFeedbackStyles} from '../feedback-ui/context-composer/layouts/history-styles.js';

type Summary = {feedbackId: string; title?: string | undefined};
type DetailState = {kind: 'loaded'; message: FeedbackMessage} | {kind: 'error'};

export function PageFeedbackDetail({domId, pageUrl, items, client, spaceId, managementUrl, opener, onClose}: {
  domId: string; pageUrl: string; items: readonly Summary[]; client: FeedbackClient; spaceId: string;
  managementUrl?: string | undefined; opener: HTMLButtonElement; onClose(): void;
}) {
  const [selected, select] = useState(items.length === 1 ? items[0]!.feedbackId : undefined);
  const [state, setState] = useState<{id: string; value: DetailState}>();
  const [revision, retry] = useState(0);
  const row = useRef<HTMLButtonElement>(null), back = useRef<HTMLButtonElement>(null);
  const focusedRow = useRef<string | undefined>(undefined);
  const item = items.find(item => item.feedbackId === selected);
  const id = item?.feedbackId;
  const value = state?.id === id ? state?.value : undefined;
  const message = value?.kind === 'loaded' ? value.message : undefined;
  useEffect(() => {
    if (!id) return;
    const abort = new AbortController(), document = opener.ownerDocument;
    const current = () => !abort.signal.aborted && document.defaultView?.document === document && document.URL === pageUrl;
    void createMessageHistory(client, spaceId, current, managementUrl).readDetail(id, abort.signal).then(
      message => {if (current()) setState({id, value: {kind: 'loaded', message}});},
      () => {if (current()) setState({id, value: {kind: 'error'}});},
    );
    return () => abort.abort();
  }, [id, client, spaceId, managementUrl, opener, pageUrl, revision]);
  useEffect(() => {if (id && focusedRow.current) back.current?.focus(); else if (!id) row.current?.focus();}, [id]);
  const ids = usePageIds();
  const canGoBack = items.length > 1;
  const heading = message?.title || item?.title || '本页反馈';
  return <div onKeyDown={event => {if (event.key === 'Escape') event.stopPropagation();}}>
    <style>{detailStyles}</style>
    <Dialog {...ids("feedback-marker-dialog")} className="dv-page-feedback-dialog" open closeLabel="关闭详情" returnFocus={opener}
      onOpenChange={next => {if (!next) onClose();}}
      title={<span className="dv-page-feedback-heading">{item && canGoBack
        ? <IconButton {...ids("feedback-marker-back")} ref={back} label="返回本元素的反馈" variant="quiet" onClick={() => {select(undefined); setState(undefined);}}><ArrowLeft/></IconButton>
        : <MessageSquare aria-hidden="true"/>}{heading}</span>}
      footer={message?.href && <a className="hui-button" data-variant="primary" href={message.href} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true"/>打开反馈管理页</a>}>
      <div className="dv-page-feedback-meta">
        <Badge tone="warning">{canGoBack && !item ? `${items.length} 条待处理` : '待处理'}</Badge>
        <code title={domId}>#{domId}</code>
        {message?.createdAt && <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleDateString('zh-CN')}</time>}
      </div>
      {!item ? <ul className="dv-page-feedback-items" aria-label="此元素的待处理反馈">{items.map(candidate =>
        <li key={candidate.feedbackId}><button {...ids(`feedback-marker-open-${selectorKey(candidate.feedbackId)}`)} ref={candidate.feedbackId === focusedRow.current ? row : undefined} className="composer-history-row" type="button"
          onClick={() => {focusedRow.current = candidate.feedbackId; setState(undefined); select(candidate.feedbackId);}}>
          <strong>{candidate.title || '未命名反馈'}</strong><ChevronRight aria-hidden="true"/>
        </button></li>)}</ul>
      : message ? <FeedbackContent message={message}/>
      : value?.kind === 'error' ? <Notice tone="warning" title="无法读取这条反馈" role="alert"
        actions={<Button {...ids("feedback-marker-retry")} variant="quiet" onClick={() => {setState(undefined); retry(count => count + 1);}}>重试</Button>}/>
      : <p className="composer-history-state" role="status">正在读取反馈…</p>}
    </Dialog>
  </div>;
}

function FeedbackContent({message}: {message: FeedbackMessage}) {
  return <div className="dv-page-feedback-detail">
    {message.body ? <div className="dv-page-feedback-body">{message.body}</div> : <Empty title="无正文"/>}
    {(message.attachments.length > 0 || message.attachmentNotice) && <section className="dv-page-feedback-attachments" aria-label="附件">
      <h3>附件</h3>
      <ul>{message.attachments.map(({name, href, error}, index) => <li key={href ?? `${index}:${name}`}>
        {href ? <a className="hui-button" data-variant="quiet" href={href} target="_blank" rel="noopener noreferrer"><Paperclip aria-hidden="true"/><span>{name}</span><ExternalLink aria-hidden="true"/></a>
          : <span className="dv-page-feedback-unavailable"><Paperclip aria-hidden="true"/><span>{name}<small>{error || '读取地址不可用'}</small></span></span>}
      </li>)}</ul>
      {message.attachmentNotice && <p role="status">{message.attachmentNotice}</p>}
    </section>}
  </div>;
}

const detailStyles = `${sentFeedbackStyles}
.hui-root .dv-page-feedback-dialog{pointer-events:auto;inline-size:min(var(--hui-modal-width),calc(100vw - var(--hui-dialog-inset) * 2));overflow:hidden}
.hui-root .dv-page-feedback-dialog[open]{display:flex;flex-direction:column}
.dv-page-feedback-dialog .hui-dialog-header,.dv-page-feedback-dialog .hui-dialog-footer{flex:none;align-items:center}
.dv-page-feedback-dialog .hui-dialog-header h2{font-size:var(--hui-font-body)}
.dv-page-feedback-heading,.dv-page-feedback-meta,.dv-page-feedback-unavailable{display:flex;align-items:center;gap:var(--hui-space-small);min-width:0}
.dv-page-feedback-dialog svg{flex:none;width:var(--hui-icon-size);height:var(--hui-icon-size)}
.dv-page-feedback-heading>svg{color:var(--hui-accent)}
.dv-page-feedback-dialog .hui-dialog-body{min-height:0;overflow:auto;overscroll-behavior:contain}
.dv-page-feedback-dialog .hui-dialog-footer{display:flex;justify-content:flex-end}
.dv-page-feedback-meta{flex-wrap:wrap;margin-bottom:var(--hui-space-medium);color:var(--hui-muted);font-size:var(--hui-font-meta)}
.dv-page-feedback-meta code{min-width:0;overflow-wrap:anywhere}
.dv-page-feedback-meta time{margin-inline-start:auto}
.dv-page-feedback-items,.dv-page-feedback-attachments ul{list-style:none;padding:0;margin:0}
.dv-page-feedback-items{border:var(--hui-hairline) solid var(--hui-border);border-radius:var(--hui-radius);overflow:hidden}
.dv-page-feedback-items .composer-history-row{flex-direction:row;align-items:center;justify-content:space-between}
.dv-page-feedback-items li:last-child .composer-history-row{border-bottom:0}
.dv-page-feedback-body{white-space:pre-wrap;overflow-wrap:anywhere;font-size:var(--hui-font-body);line-height:var(--hui-line-body);padding:var(--hui-space-medium);background:var(--hui-canvas);border-radius:var(--hui-radius)}
.dv-page-feedback-attachments{margin-top:var(--hui-space-large);overflow-wrap:anywhere}
.dv-page-feedback-attachments h3{font-size:var(--hui-font-control);margin:0 0 var(--hui-space-tight)}
.dv-page-feedback-attachments .hui-button{justify-content:flex-start;width:100%;text-align:start}
.dv-page-feedback-unavailable{padding:var(--hui-space-small);color:var(--hui-muted)}
.dv-page-feedback-unavailable small{display:block}
`;
