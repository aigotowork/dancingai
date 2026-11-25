/** Assemble the service Workbench from admitted scope and independently supplied tooling. */
import {lazy, Suspense, useEffect, useMemo, useRef, useState} from 'react';
import {addressedProject, BROWSER_EXTENSION_SUFFIX} from '@dancingai/api/service';
import {Code2, GitBranch, History, Layers, MessageSquare} from 'lucide-react';
import {useProductAdmission} from './admission-controller';
import {projectControls} from './project-controls';
import {AdmittedServiceProvider} from '../../service-feedback/service-context';
import {isServiceHash, serviceLocation, serviceHref, type ServiceLocation} from '../../service-feedback/navigation';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {ProductFrame, Button, ProviderBoundary, PageHeading, FeedbackDisclosure, type ProductArea} from '../presentation';
import type {NavigationItem} from '../presentation/frame-regions';
import {ProductSourceBuilds} from './source-builds';
import {ProductSettings, ProductRecovery} from './secondary';
import {useProjectSource, type ProjectSource} from './project-source';
import {NotificationProvider} from '../presentation/notifications';
import {readMountedWorkbenchBootstrap, type BootstrapState} from '../../service-feedback/connection/bootstrap';
import {AccountGate, type ProjectAccount} from './account/session';
import "../presentation/service-workspaces.css";
const DancingAI = lazy(() => import('@dancingai/inspection-page/react').then(m => ({default:m.DancingAI})));
const ProductServiceFiles = lazy(() => import('./files').then(m => ({default:m.ProductServiceFiles})));
const ProductFeedback = lazy(() => import('./feedback').then(m => ({default:m.ProductFeedback})));
const ProductContexts = lazy(() => import('./contexts').then(m => ({default:m.ProductContexts})));
const ProductContextReader = lazy(() => import('./contexts').then(m => ({default:m.ProductContextReader})));
const ProductAuthenticatedHistory = lazy(() => import('./history').then(m => ({default:m.ProductAuthenticatedHistory})));

function workbenchSourceBuild(endpoint: string) {
  const projectId = addressedProject(endpoint);
  const buildId = import.meta.env.DANCINGAI_WORKBENCH_BUILD_ID;
  return projectId && typeof buildId === 'string' ? {projectId, buildId} : undefined;
}

function createFeedbackAccountSession() {
  let identity: string | null | undefined;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => identity,
    subscribe(listener: () => void) {listeners.add(listener); return () => {listeners.delete(listener);};},
    update(next: string | null) {
      if (next === identity) return;
      identity = next;
      for (const listener of listeners) listener();
    },
  };
}
type FeedbackAccountSession = ReturnType<typeof createFeedbackAccountSession>;

export function ProductApp() {
  const [bootstrap] = useState(() => readMountedWorkbenchBootstrap(document, window.location));
  const [accountSession] = useState(createFeedbackAccountSession);
  const mounted = bootstrap.state === 'ready' ? bootstrap.value : undefined;
  if (bootstrap.state === 'invalid') return <main><ProviderBoundary title="工作台入口无效" description={bootstrap.message}/></main>;
  const accountConsole = mounted?.accounts && mounted.endpoint === mounted.managedBase;
  const feedbackAccountSession = mounted?.accounts && mounted.managedBase && mounted.selfFeedbackEndpoint &&
    new URL(mounted.selfFeedbackEndpoint).origin === window.location.origin ? accountSession : undefined;
  const extensionDownload = mounted?.browserExtension && mounted.managedBase ? mounted.managedBase + BROWSER_EXTENSION_SUFFIX : undefined;
  return <NotificationProvider>{mounted?.accounts && mounted.managedBase
    ? <AccountGate base={mounted.managedBase} project={mounted.endpoint !== mounted.managedBase} server={mounted.server.name} extensionDownload={extensionDownload} onSessionChange={feedbackAccountSession?.update}>
      {account => <ProductWorkspace bootstrap={bootstrap} account={account} feedbackAccountSession={feedbackAccountSession}/>}
    </AccountGate>
    : <ProductWorkspace bootstrap={bootstrap}/>}
    {accountConsole && mounted.selfFeedbackEndpoint && <Suspense fallback={null}><DancingAI endpoint={mounted.selfFeedbackEndpoint} feedbackAccountSession={feedbackAccountSession} sourceBuild={workbenchSourceBuild(mounted.selfFeedbackEndpoint)}/></Suspense>}
  </NotificationProvider>;
}

type InspectionState='fallback'|'unavailable';
function WorkbenchInspection({runtimeEndpoint,feedbackEndpoint,feedbackAccountSession,onState,onMounted}:{runtimeEndpoint?:string;feedbackEndpoint?:string;feedbackAccountSession?: FeedbackAccountSession;onState(state?:InspectionState):void;onMounted(mounted:boolean):void}) {
  const [browserOnly,setBrowserOnly] = useState(false);
  const useRuntime = !!runtimeEndpoint && !browserOnly;
  function failed() {
    if (useRuntime) setBrowserOnly(true);
    onMounted(false);
    onState(useRuntime?'fallback':'unavailable');
  }
  const endpoint = useRuntime ? runtimeEndpoint : feedbackEndpoint;
  return <DancingAI {...(endpoint ? {endpoint, sourceBuild:workbenchSourceBuild(endpoint), feedbackAccountSession: useRuntime ? undefined : feedbackAccountSession} : {service:false as const})} renderError={()=>null} onError={failed}
    onReady={()=>{onMounted(true);onState(browserOnly?'fallback':undefined);}}/>;
}

function workspaceAreas(admission: ServiceAdmission | undefined, spaceId: string, source: ProjectSource) {
  const native = admission?.client.discovery.inspection;
  const history = !!spaceId && !!native?.clientPath && native.mode === 'authenticated'
    && native.spaceBindings.filter(binding => binding.spaceId === spaceId).length === 1;
  const navigation: NavigationItem[] = [['feedback','反馈处理',MessageSquare,'反馈']];
  if (spaceId) navigation.push(['contexts','现场材料',Layers,'反馈']);
  if (spaceId && source.state === 'available') navigation.push(['files','项目源码',Code2,'开发']);
  if (spaceId) navigation.push(['source-builds','源码版本',GitBranch,'开发']);
  if (history) navigation.push(['history','历史记录',History,'开发']);
  return {navigation, history};
}

function ProductWorkspace({bootstrap, account, feedbackAccountSession}: {bootstrap: BootstrapState; account?: ProjectAccount; feedbackAccountSession?: FeedbackAccountSession}) {
  const endpoint = new URLSearchParams(location.search).get('endpoint') ?? new URL('dancingai/',location.origin+'/').href;
  const connection = useProductAdmission(bootstrap, endpoint, account?.recheck);
  const [hash,setHash] = useState(() => location.hash);
  const recognized = isServiceHash(hash);
  const route = useMemo(() => serviceLocation(recognized ? hash : ''), [hash, recognized]);
  const [inspectWorkbench,setInspectWorkbench] = useState(true), [inspectionReady,setInspectionReady] = useState(false);
  const [inspectionMounted,setInspectionMounted] = useState(false);
  const [inspectionIssue,setInspectionIssue] = useState<InspectionState>(), [inspectionAttempt,setInspectionAttempt] = useState(0);
  const positions = useRef(new Map<string, ServiceLocation>());
  const admission = connection.admission;
  const mounted = bootstrap.state === 'ready' ? bootstrap.value : undefined;
  const inspectionEndpoint = mounted?.access.mode === 'public' && mounted.profile === 'inspection' ? mounted.endpoint : undefined;
  const spaces = admission?.client.discovery.spaces ?? [];
  const space = route.spaceId ? spaces.find(item => item.id === route.spaceId) : spaces[0];
  const source = useProjectSource(recognized && space ? admission : undefined);
  const current = {...route, spaceId:route.spaceId || space?.id || ''};
  const area = current.area === 'overview' || current.area === 'connections' ? 'feedback' : current.area;
  const viewLocation = {...current, area};
  const linkedContext = area === 'contexts' && !!current.resource && !!current.returnFeedbackId;
  const scopeKey = JSON.stringify([admission?.namespace,current.spaceId]);
  const connectionSettled = !!admission || !!connection.error;

  useEffect(() => {
    // Give the first workspace view and its reads priority over the Inspection module graph.
    if (!connectionSettled || inspectionReady || !inspectWorkbench) return;
    if (typeof window.requestIdleCallback === 'function') {
      const task = window.requestIdleCallback(() => setInspectionReady(true), {timeout: 1000});
      return () => window.cancelIdleCallback(task);
    }
    const task = window.setTimeout(() => setInspectionReady(true), 0);
    return () => window.clearTimeout(task);
  }, [connectionSettled, inspectionReady, inspectWorkbench]);
  useEffect(() => {
    const changed = () => setHash(location.hash);
    window.addEventListener('hashchange',changed);
    return () => window.removeEventListener('hashchange',changed);
  }, []);
  useEffect(() => {if (route.area === 'connections') connection.setSettingsOpen(true);}, [route]);
  useEffect(() => {
    // A context opened from feedback belongs to that feedback. Remember the standalone catalogue separately.
    if (recognized && space && !linkedContext && ['feedback','contexts','files','history','source-builds'].includes(current.area)) {
      positions.current.set(JSON.stringify([scopeKey,current.area]), current);
    }
  }, [hash, scopeKey, space, recognized, linkedContext]);

  const areas = workspaceAreas(admission, space?.id ?? '', source);
  const href = (target:ProductArea) => {
    if (target === current.area && !linkedContext) return serviceHref(current);
    return serviceHref(positions.current.get(JSON.stringify([scopeKey,target])) ?? {...serviceLocation(''),area:target,spaceId:current.spaceId});
  };
  const switchSpace = (id:string) => {
    if (id === space?.id) return;
    window.location.hash = serviceHref({...serviceLocation('#/feedback'), spaceId:id}, {area:['feedback','contexts','files','history','source-builds'].includes(area) ? area : 'feedback'});
  };
  const settings = () => connection.setSettingsOpen(true);
  function closeSettings(open:boolean) {
    connection.setSettingsOpen(open);
    if (!open && current.area === 'connections') window.location.hash = href('feedback');
  }

  const scopeSelect = spaces.length > 0 && <select aria-label="工作范围" value={space?.id ?? ''} onChange={e=>switchSpace(e.target.value)}>
    {!space && <option value="" disabled>选择工作范围</option>}
    {spaces.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
  </select>;
  const projectSelect = connection.managedBase && <select id={projectControls.switch} aria-label="当前项目" value={space?.id ?? ''} onChange={event => event.target.value ? void connection.switchProject(event.target.value) : settings()}>
    <option value="">连接项目…</option>{connection.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
  </select>;
  const content = !recognized
    ? <div className="area-page"><PageHeading title="工作台入口已不可用"/><ProviderBoundary title="此地址不再受支持"
      actions={<a href="#/feedback">打开反馈队列</a>}/></div>
    : !admission
    ? <div className="area-page"><PageHeading title={account ? '项目工作台' : connection.managedBase ? '选择项目' : '连接工作台'}/>
      <ProviderBoundary title={connection.pending ? '正在连接服务' : '尚未连接反馈服务'} description={connection.error}
        actions={!connection.pending && (account ? <Button onClick={() => void connection.connect()}>重试连接</Button>
          : <Button id={connection.managedBase ? projectControls.openConnection : undefined} onClick={settings}>打开连接设置</Button>)}/></div>
    : !space
      ? <div className="area-page"><PageHeading title="选择工作范围"/><ProviderBoundary title="当前身份无法访问原范围" description={current.spaceId} actions={scopeSelect || <Button onClick={settings}>更改服务连接</Button>}/></div>
      : <WorkspaceContent key={scopeKey} admission={admission} location={viewLocation} source={source} areas={areas} settings={settings}/>;
  const overlay = <FeedbackDisclosure open={connection.settingsOpen} onOpenChange={closeSettings} title="连接设置">
    <ProductSettings connection={connection} location={current} source={source} areas={areas} close={()=>connection.setSettingsOpen(false)}
      inspectWorkbench={inspectWorkbench} setInspectWorkbench={value=>{setInspectWorkbench(value);setInspectionIssue(undefined);setInspectionMounted(false);}}
      inspectionIssue={inspectionIssue} retryInspection={()=>{setInspectionIssue(undefined);setInspectionAttempt(value=>value+1);}}/>
  </FeedbackDisclosure>;
  const frame = <ProductFrame area={linkedContext?'feedback':area} navigation={areas.navigation} home="feedback" navigationHref={href}
    identity={{workspace:space?.name ?? '工作范围', description:admission?.client.discovery.server.name, actor:account?.user.username ?? admission?.client.discovery.actor.displayName ?? admission?.client.discovery.actor.id ?? '未连接'}}
    connected={!!admission} connectionLabel={admission?'连接设置':connection.pending?'连接中':'连接服务'} connectionAction={settings}
    topbarActions={account?.actions || projectSelect || spaces.length>1&&scopeSelect} overlays={overlay} bottomTools={inspectWorkbench&&inspectionMounted}>
    <Suspense fallback={<p className="workbench-inline-state" role="status">正在加载工作区…</p>}>{content}</Suspense>
  </ProductFrame>;
  return <><AdmittedServiceProvider admission={admission}>{frame}</AdmittedServiceProvider>
    {inspectWorkbench && inspectionReady && <Suspense fallback={null}><WorkbenchInspection key={JSON.stringify([inspectionEndpoint,mounted?.selfFeedbackEndpoint,inspectionAttempt])}
      runtimeEndpoint={inspectionEndpoint} feedbackEndpoint={mounted?.selfFeedbackEndpoint} feedbackAccountSession={feedbackAccountSession} onState={setInspectionIssue} onMounted={setInspectionMounted}/></Suspense>}</>;
}

function WorkspaceContent({admission,location,source,areas,settings}:{admission:ServiceAdmission; location:ServiceLocation; source:ProjectSource; areas:ReturnType<typeof workspaceAreas>; settings():void}) {
  const {area} = location;
  if (area === 'source-builds') return <ProductSourceBuilds admission={admission} location={location}/>;
  if (area === 'files') return <ProductServiceFiles admission={admission} location={location} provider={source}/>;
  if (area === 'history' && areas.history) return <ProductAuthenticatedHistory admission={admission} location={location}/>;
  if (area === 'recovery') return <ProductRecovery admission={admission} location={location}/>;
  if (area === 'contexts') {
    if (!location.resource || !location.returnFeedbackId) return <ProductContexts admission={admission} location={location}/>;
    const original = <div className="area-page"><PageHeading title="原现场"/><ProductContextReader admission={admission} location={location} address={location.resource}/></div>;
    return <ProductFeedback admission={admission} location={{...location, area:'feedback', feedbackId:location.returnFeedbackId,
      collection:location.conversationId ? 'conversations' : 'annotations'}} contextFallback={original}/>;
  }
  if (area === 'resources') return <div className="area-page"><PageHeading title="资源与能力"/><ProviderBoundary
    title="资源和操作说明" actions={<><a href={new URL('docs/guides/feedback-workflow.md',admission.endpoint).href}>阅读反馈与检查指南</a><Button onClick={settings}>查看当前能力</Button></>}/></div>;
  if (area === 'history') {
    return <div className="area-page"><PageHeading title="历史记录"/><ProviderBoundary title="当前范围未提供认证历史"
      actions={<><Button onClick={settings}>查看连接设置</Button><a href={serviceHref(location,{area:'contexts'})}>查看保存的现场</a></>}/></div>;
  }
  return <ProductFeedback admission={admission} location={location}/>;
}
