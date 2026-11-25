/** Same-origin local profile: modern shell with independent Source, history and receipt consumers. */
import {lazy, Suspense, useEffect, useRef, useState, type MouseEvent} from 'react';
import {BrowserRouter, useLocation, useNavigate} from 'react-router';
import {Files, History as HistoryIcon, MessageSquare, RotateCcw, Settings2} from 'lucide-react';
import {Notice, TaskPage} from '@dancingai/ui';
import {ProductFrame, type ProductArea} from '../../../../../src/product/presentation/frame';
import {ConnectionsLayout, SourcePermission} from '../../../../../src/product/presentation/pages';
import {Panel} from '../../../../../src/product/presentation/ui';
import type {NavigationItem} from '../../../../../src/product/presentation/frame-regions';
import {ProductPage} from '../../../../../src/experience/ProductPage';
import {SourceTextWorkspace, SourceSaveRecovery} from './SourceTextWorkspace';
import {CurrentFeedback} from './CurrentFeedback';
import {History} from './History';
import {Recovery} from './Recovery';
import {isLocalPath, localHref, useLocalLocation} from './local-navigation';
import type {LocalSession} from './LocalOverview';
import type {HostConfiguration} from '../../files/composition/configuration';
import '@dancingai/ui/styles.css';
import '../../../../../src/experience/experience.css';
import './focused.css';

const FilesWorkspace = lazy(() => import('./FilesWorkspace').then(module => ({default: module.FilesWorkspace})));
const pathAreas: Readonly<Record<string, ProductArea>> = {
  '/files': 'files', '/reviews': 'files', '/current': 'files', '/feedback': 'feedback',
  '/history': 'history', '/recovery': 'recovery', '/connections': 'connections',
};
type Admission = {session: LocalSession; configuration: HostConfiguration};

export function ProductLocalApp() {
  return <BrowserRouter><LocalProfile/></BrowserRouter>;
}

function LocalProfile() {
  const location = useLocation(), route = useLocalLocation(), navigate = useNavigate();
  const [state, setState] = useState<Admission>(), [error, setError] = useState('');
  const remembered = useRef(new Map<ProductArea,string>());
  const legacyFile = location.hash.startsWith('#workbench/v1/');
  const session = state?.session;
  const homeArea = session && !session.sourceFiles && !session.current
    ? session.history ? 'history' : session.recovery ? 'recovery' : 'overview'
    : 'overview';
  const area: ProductArea = legacyFile ? 'files' : route.pathname.startsWith('/projects/') ? 'history'
    : pathAreas[route.pathname] ?? (location.hash || route.pathname === '/overview' ? 'overview' : homeArea);
  if (area !== 'overview') remembered.current.set(area, location.pathname + location.search + location.hash);
  const href = (target: ProductArea) => remembered.current.get(target) ?? localHref('/' + target);
  const navigation: NavigationItem[] = [];
  if (state?.session.sourceFiles) navigation.push(['files', '项目文件', Files, '工作区']);
  if (state?.session.current) navigation.push(['feedback', '反馈处理', MessageSquare, '工作区']);
  if (state?.session.history) navigation.push(['history', '历史记录', HistoryIcon, '工作区']);
  if (state?.session.recovery || state?.session.sourceFiles) navigation.push(['recovery', '操作回执', RotateCcw, '维护']);
  navigation.push(['connections', '连接与来源', Settings2, '维护']);

  useEffect(() => {
    const controller = new AbortController();
    async function json<T>(path: string) {
      const response = await fetch(path, {cache: 'no-store', signal: controller.signal});
      if (!response.ok) throw Error(`本机配置不可用（${response.status}）`);
      return response.json() as Promise<T>;
    }
    void Promise.all([json<LocalSession>('/api/focused/session'), json<HostConfiguration>('/api/governance/config')])
      .then(([session, configuration]) => {if (!controller.signal.aborted) setState({session, configuration});})
      .catch(error => {if (!controller.signal.aborted) setError(String(error));});
    return () => controller.abort();
  }, []);

  function followLocalLink(event: MouseEvent) {
    const anchor = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !anchor || anchor.hasAttribute('download') || anchor.target) return;
    const url = new URL(anchor.href);
    if (url.origin !== window.location.origin || url.searchParams.has('profile') && url.search !== window.location.search || anchor.getAttribute('href')?.startsWith('#workbench/v1/')) return;
    // Preserve the real fragment changed by the independent legacy file reader.
    if (legacyFile) remembered.current.set('files', window.location.pathname + window.location.search + window.location.hash);
    if (url.hash.startsWith('#/') || url.hash.startsWith('#workbench/v1/')) {
      event.preventDefault(); void navigate(url.pathname + url.search + url.hash);
    } else if (!url.hash && isLocalPath(url.pathname)) {
      event.preventDefault(); void navigate(localHref(url.pathname + url.search));
    }
  }

  return <div className="local-product" onClick={followLocalLink}><ProductFrame area={area}
    navigation={navigation} navigationHref={href} home={navigation[0]?.[0]}
    identity={{workspace:state?.configuration.label ?? '本机来源', actor:'本机配置', detail:state?.session.instanceId}}
    connected={!!state} connectionLabel={state ? '本机配置' : '未准入'} status={state?.session.instanceId ?? error}>
    {error ? <Notice title="工作台配置不可用" tone="warning">{error}</Notice> : !state ? <p role="status">读取明确本机配置…</p> :
      <LocalContent area={area} route={route.pathname} legacyFile={legacyFile} state={state} href={href}/>}
  </ProductFrame></div>;
}

function LocalContent({area, route, legacyFile, state: {session, configuration}, href}: {
  area: ProductArea; route: string; legacyFile: boolean; state: Admission; href(area: ProductArea): string;
}) {
  if (area === 'files' || area === 'feedback') {
    const currentFeedback = area === 'feedback' || route === '/current' || route === '/reviews';
    const task = legacyFile ? configuration.sources.length ?
      <Suspense fallback={<p role="status">读取原文件位置…</p>}><FilesWorkspace configuration={configuration}/></Suspense> :
      <Notice title="原来源未配置"/> : currentFeedback ? session.current ? <CurrentFeedback/> : <Notice title="未配置当前反馈"/> :
      session.sourceFiles ? <SourceTextWorkspace instanceId={session.instanceId} configuration={configuration} hasCurrentFeedback={session.current}/> : <Notice title="未配置文件来源"/>;
    return <TaskPage className="product-task local-workspace-task" heading={<h1>{legacyFile || currentFeedback ? '文件反馈与评审' : '项目文件'}</h1>}>{task}</TaskPage>;
  }
  if (area === 'history') return <ProductPage className="product-catalogue-page" title="历史记录">
    {session.history ? <History/> : <Notice title="未配置关闭历史副本"/>}
  </ProductPage>;
  if (area === 'recovery') return <ProductPage className="local-recovery-page" title="操作恢复">
    <Recovery hasJournal={session.recovery} currentSaves={session.sourceFiles ? <SourceSaveRecovery instanceId={session.instanceId}/> : undefined}/>
  </ProductPage>;
  if (area === 'connections') return <ConnectionsLayout
    feedback={<Panel title="本机配置"><p>{window.location.origin}</p><a href="?profile=feedback#/connections">选择反馈服务</a></Panel>}
    native={<Panel title="Native"><p>本机profile不提供在线Native。</p></Panel>}
    sources={<Panel title="明确Source">{configuration.sources.map(s => <SourcePermission key={s.id} id={s.id} title={s.label} permission={s.writable ? '允许条件保存' : '只读'} action={<a href={localHref('/files?' + new URLSearchParams({source:s.id}))}>阅读文件</a>}/>)}</Panel>}
    access={<Panel title="原历史">{session.history ? <a href={href('history')}>阅读关闭副本</a> : <p>未配置</p>}</Panel>}/>;
  return <ProductPage title="本机工作台"><Panel title={configuration.label ?? '本机来源'}><div className="product-actions">
    {session.sourceFiles && <a href={href('files')}>文件与条件保存</a>}
    {session.current && <a href={href('feedback')}>当前反馈</a>}
    {session.history && <a href={href('history')}>关闭副本与原版本</a>}
    {(session.recovery || session.sourceFiles) && <a href={href('recovery')}>核对原请求</a>}
    <a href={href('connections')}>连接与权限</a>
  </div></Panel></ProductPage>;
}
