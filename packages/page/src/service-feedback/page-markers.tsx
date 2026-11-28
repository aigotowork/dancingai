import {usePageIds, selectorKey} from '../automation.js';
import {useEffect, useLayoutEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {MessageSquare} from 'lucide-react';
import type {FeedbackClient} from '@dancingai/api/feedback';
import {feedbackPageUrlSchema} from '@dancingai/inspection-contracts/context';
import {INSPECTION_LAYERS} from '@dancingai/inspection/overlay';
import {Surface} from '@dancingai/ui';
import {installStyles} from '@dancingai/ui/styles';
import {isHtmlTool} from '../context-workspace/html/targets.js';
import {PageFeedbackDetail} from './page-feedback-detail.js';

import {pageFeedbackChanged} from './page-marker-events.js';
type PageResult = Awaited<ReturnType<FeedbackClient['listPageFeedback']>>;
type Item = PageResult['items'][number];
type Marker = {id: string; x: number; y: number; items: Item[]};
const pageUrl = (document: Document) => feedbackPageUrlSchema.safeParse(document.URL).data;

/** Only exact, unique native IDs, even if an ineligible element also has the ID. */
export function matchFeedbackElements(document: Document, ids: ReadonlySet<string>): Map<string, Element> {
  const matches = new Map<string, Element | null>();
  for (const element of document.querySelectorAll('[id]')) {
    const id = element.id;
    if (ids.has(id)) matches.set(id, !matches.has(id) && !isHtmlTool(element) ? element : null);
  }
  return new Map([...matches].flatMap(([id, element]) => element ? [[id, element]] : []));
}

export function PageFeedbackMarkers({document, client, spaceId, managementUrl, onNotice, contained = false}: {
  document: Document; client: FeedbackClient; spaceId: string; managementUrl?: string | undefined; onNotice?(notice: string): void; contained?: boolean;
}) {
  const ids = usePageIds();
  const window = document.defaultView!;
  const [result, setResult] = useState<PageResult>();
  const [notice, setNotice] = useState('');
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [open, setOpen] = useState<{id: string; pageUrl: string; opener: HTMLButtonElement}>();
  const current = () => window.document === document && window.top === window;
  useLayoutEffect(() => {
    if (!contained) return;
    const styles = installStyles(document);
    return () => styles.release();
  }, [contained, document]);
  useEffect(() => {onNotice?.(notice);}, [notice, onNotice]);
  useEffect(() => () => onNotice?.(''), [onNotice]);
  useEffect(() => {
    let previous: string | undefined, pending: AbortController | undefined, retired = false, lastRead = 0;
    function refresh(force = false) {
      const url = current() ? pageUrl(document) : undefined;
      if (retired || (!force && url === previous && (pending || Date.now() - lastRead < 30000))) return;
      if (url !== previous) {
        setResult(undefined); setMarkers([]); setOpen(undefined);
        previous = url;
      }
      pending?.abort(); pending = undefined;
      if (!url) {setNotice('当前页面地址不支持反馈定位。'); return;}
      const request = pending = new AbortController();
      lastRead = Date.now();
      setNotice('正在读取本页反馈…');
      const accepts = () => !retired && !request.signal.aborted && current() && pageUrl(document) === url;
      void client.listPageFeedback({spaceId, pageUrl: url}, {signal: request.signal}).then(value => {
        if (!accepts()) return;
        const items = value.items.filter(item => item.status === 'open');
        setResult({...value, items});
        setNotice(!value.complete ? '仅显示部分待处理反馈' : !items.length ? '本页没有可定位的待处理反馈' : '');
      }, () => {
        if (!accepts()) return;
        setResult(undefined); setMarkers([]); setOpen(undefined); setNotice('无法读取本页反馈。');
      }).finally(() => {if (pending === request) pending = undefined;});
    }
    const force = () => refresh(true), navigate = () => refresh();
    const lifecycle = new AbortController();
    for (const event of ['popstate', 'hashchange']) window.addEventListener(event, navigate, {signal: lifecycle.signal});
    for (const event of ['focus', 'pageshow', pageFeedbackChanged]) window.addEventListener(event, force, {signal: lifecycle.signal});
    const navigation = Reflect.get(window, 'navigation') as EventTarget | undefined;
    navigation?.addEventListener('currententrychange', navigate, {signal: lifecycle.signal});
    const timer = window.setInterval(() => {if (!document.hidden) navigate();}, 1000);
    refresh(true);
    return () => {retired = true; lifecycle.abort(); pending?.abort(); window.clearInterval(timer);};
  }, [document, client, spaceId]);

  useEffect(() => {
    if (!result?.items.length) {setMarkers([]); return;}
    const byId = new Map<string, Item[]>();
    for (const item of result.items) for (const id of item.domIds) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id)!.push(item);
    }
    let frame = 0, rematch = true, elements = new Map<string, Element>();
    const resize = new window.ResizeObserver(() => schedule());
    function schedule(match = false) {
      rematch ||= match;
      if (!frame) frame = window.requestAnimationFrame(paint);
    }
    function paint() {
      frame = 0;
      if (!current() || result!.pageUrl !== pageUrl(document)) {setMarkers([]); return;}
      if (rematch) {
        rematch = false;
        resize.disconnect();
        elements = matchFeedbackElements(document, new Set(byId.keys()));
        for (const element of elements.values()) resize.observe(element);
        resize.observe(document.documentElement);
      }
      const positions: Marker[] = [];
      for (const [id, element] of elements) {
        if (!element.isConnected || element.id !== id || !element.getClientRects().length || window.getComputedStyle(element).visibility !== 'visible') continue;
        const {top, right, bottom, left, width, height} = element.getBoundingClientRect();
        if (!(width > 0 && height > 0 && bottom > 0 && right > 0 && top < window.innerHeight && left < window.innerWidth)) continue;
        positions.push({id, items: byId.get(id)!, x: Math.round(Math.max(24, Math.min(window.innerWidth - 24, right))), y: Math.round(Math.max(14, Math.min(window.innerHeight - 14, top)))});
      }
      setMarkers(positions);
    }
    const observer = new window.MutationObserver(records => schedule(records.some(record => record.type === 'childList' || record.attributeName === 'id')));
    observer.observe(document.documentElement, {subtree: true, childList: true, attributes: true, attributeFilter: ['id', 'class', 'style', 'hidden', 'open']});
    const position = () => schedule();
    window.addEventListener('scroll', position, {capture: true, passive: true});
    window.addEventListener('resize', position);
    schedule();
    return () => {observer.disconnect(); resize.disconnect(); window.cancelAnimationFrame(frame); window.removeEventListener('scroll', position, true); window.removeEventListener('resize', position);};
  }, [document, result]);

  const selected = open && result?.pageUrl === open.pageUrl && open.pageUrl === pageUrl(document)
    ? markers.find(marker => marker.id === open.id) : undefined;
  const dots = <>
    <style>{markerStyles}</style>
    {result?.pageUrl === pageUrl(document) && markers.map(marker => {
      const count = marker.items.length;
      return <button key={marker.id} {...ids(`feedback-marker-${selectorKey(marker.id)}`)} type="button" className="dv-page-feedback-dot"
        style={{left: marker.x, top: marker.y}} aria-label={`本页反馈：${marker.id}，${count} 条待处理`}
        title={`${count} 条待处理反馈`} onClick={event => {
          const url = pageUrl(document);
          if (!url || url !== result?.pageUrl || !matchFeedbackElements(document, new Set([marker.id])).has(marker.id)) return;
          setOpen({id: marker.id, pageUrl: url, opener: event.currentTarget});
        }}><MessageSquare size={13} aria-hidden="true" />{count > 1 && <span>{count}</span>}</button>;
    })}
  </>;
  return <>
    {/* Escape the embedded host's layout containment. Keep page markers below the floating Studio controls. */}
    {contained ? createPortal(<Surface variant="studio" density="compact" className="dv-page-feedback-viewport"
      {...ids("feedback-markers")} data-dancingai-overlay-root="page-feedback" style={{zIndex: INSPECTION_LAYERS.structure}}>{dots}</Surface>, document.body)
      : <div {...ids("feedback-markers")} data-dancingai-overlay-root="page-feedback">{dots}</div>}
    {selected && open && <PageFeedbackDetail key={selected.id} domId={selected.id} pageUrl={open.pageUrl} items={selected.items}
      client={client} spaceId={spaceId} managementUrl={managementUrl} opener={open.opener} onClose={() => setOpen(undefined)}/>}
  </>;
}

const markerStyles = `
.hui-root.dv-page-feedback-viewport{position:fixed;inset:0;background:transparent;pointer-events:none}
.dv-page-feedback-dot{all:unset;position:fixed;transform:translate(-50%,-50%);z-index:var(--hui-layer-overlay,20);box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:2px;min-width:24px;height:24px;padding:0 4px;border-radius:999px;border:1px solid currentColor;font:600 11px system-ui;color:var(--hui-accent);background:var(--hui-surface);cursor:pointer;pointer-events:auto}
.dv-page-feedback-dot:focus-visible{outline:2px solid var(--hui-accent);outline-offset:2px}
`;
