/** @aiPurpose Assemble public domain features with explicit source selection, exact navigation and scoped presentation. */
import {useEffect, useMemo, useState} from 'react';
import {objectLocation} from './application/index.ts';
import type {ObjectLocation} from './application/index.ts';
import {WorkbenchRoot, Button, Icon, Notice, SelectField} from './design-system/index.ts';
import {feedbackModule} from './features/feedback/index.ts';
import {createHostNavigation} from './composition/navigation.ts';
import type {ViewContext} from './composition/navigation.ts';
import {SourceWorkspace} from './composition/SourceWorkspace.tsx';
import type {HostConfiguration} from './composition/configuration.ts';
import './file-workspace.css';

/** @aiPurpose Own browser navigation and source selection while original domains own their data and effects. @aiUsage Configuration comes only from this host; unknown links stay visible and do not acquire paths from the URL. */
export function App({configuration}: {configuration: HostConfiguration}) {
  const router = useMemo(() => createHostNavigation(configuration), [configuration]);
  const [entry, setEntry] = useState(router.navigation.current());
  const sourceId = entry.target.kind === 'object' ? entry.target.location.source : entry.scope.id;
  const source = configuration.sources.find(s => s.id === sourceId);
  useEffect(() => {
    const pop = () => {if (location.hash.startsWith('#workbench/v1/')) setEntry(router.pop());};
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [router]);
  useEffect(() => {
    const restore = () => {
      for (const saved of entry.context.scroll) for (const element of document.querySelectorAll<HTMLElement>('.gw-pane')) if (element.getAttribute('aria-label') === saved.id) element.scrollTop = saved.top;
      const clue = entry.context.focus;
      if (!clue) return true;
      const target = (clue.id ? document.getElementById(clue.id) : null) ?? [...document.querySelectorAll<HTMLElement>('button,input,textarea,select,a')].find(element => element.tagName === clue.tag && (clue.label ? element.getAttribute('aria-label') === clue.label : element.innerText?.trim() === clue.text));
      if (target && target.getClientRects().length && !target.closest('[hidden]')) {target.focus(); return true;}
      return false;
    };
    const observer = new MutationObserver(() => {if (restore()) observer.disconnect();});
    const frame = requestAnimationFrame(() => {if (!restore()) observer.observe(document.getElementById('root')!, {childList: true, subtree: true});});
    const timeout = window.setTimeout(() => observer.disconnect(), 5000);
    return () => {cancelAnimationFrame(frame); clearTimeout(timeout); observer.disconnect();};
  }, [entry]);
  function open(location: ObjectLocation, context?: ViewContext) {setEntry(router.open(location, context));}
  function selectModule(module: 'feedback', id = source?.id ?? configuration.sources[0]!.id) {
    const last = router.remembered.get(`${id}:${module}`);
    open(last ?? objectLocation(feedbackModule, id, {directory: '.', mode: 'direct'}));
  }
  function selectSource(id: string) {
    selectModule('feedback', id);
  }
  const directory = entry.target.kind === 'object' && entry.target.location.module === 'feedback' ? feedbackModule.codec.decode(entry.target.location.locator) : undefined;
  const admissionDirectory = directory?.kind === 'valid' ? directory.locator.directory : '.';
  return <WorkbenchRoot className="file-workspace"><header className="file-workspace-toolbar">
    <SelectField label="工作范围" value={source?.id ?? ''} onChange={event => selectSource(event.target.value)}>{!source && <option value="">原来源未配置</option>}{configuration.sources.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</SelectField>
    <span className="file-workspace-access">{source?.writable ? '可编辑' : '只读'}</span>
    <Button id="host-back" variant="quiet" disabled={!router.navigation.canGoBack()} onClick={() => history.back()}><Icon name="back"/>返回</Button>
  </header><div className="file-workspace-content">
    {entry.target.kind === 'unavailable' ? <Notice title="无法解释此位置" tone="warning">{entry.target.resolution.kind === 'module_unavailable' ? `模块 ${entry.target.resolution.module} 尚未装配。` : entry.target.resolution.message}</Notice>
      : !source ? <Notice title="原来源未配置" tone="warning">深链保留原来源身份，不会自动打开其他文件路径。</Notice>
      : <SourceWorkspace key={`${source.id}:${admissionDirectory}`} source={source} entry={entry} open={open} href={location => router.registry.encode(location)} />}
  </div></WorkbenchRoot>;
}
