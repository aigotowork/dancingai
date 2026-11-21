/** Admit one endpoint; the presentation owns its connection form and Frame. */
import {useEffect,useRef,useState} from 'react';
import {discoverFeedbackService,openFeedbackClient,ServiceConnectionError,type FeedbackClient} from '@dancingai/api/feedback';
import {createServiceLayout, parseServiceEndpoint, projectEndpoint, projectMount, SERVICE_PROTOCOL, type ServiceAccess} from '@dancingai/api/service';
import type {ServiceAdmission} from '../../service-feedback/admission';
import type {BootstrapState} from '../../service-feedback/connection/bootstrap';
import {isServiceHash,serviceHref,serviceLocation} from '../../service-feedback/navigation';
type Discovery = FeedbackClient['discovery'];
type RecoverySession = {namespace: string; binding: string; generation: number; hash: string};
const recoveryBinding = (endpoint: string, discovery: Discovery) => JSON.stringify([endpoint, discovery.server.id, discovery.actor.id, discovery.access?.mode]);
function connectionMessage(error: unknown): string {
  if (error instanceof ServiceConnectionError) {
    if (error.status === 401) return '宿主会话已结束或访问身份未获认证，请重新连接。';
    if (error.status === 403) return '当前访问被拒绝，请重新确认身份和工作范围。';
    if (error.status === 404) return '所选服务位置不存在，请核对完整地址。';
    if (error.code === 'unsupported-service-protocol') return `服务协议不受支持；此工作台需要 ${SERVICE_PROTOCOL}。`;
    if (error.status === 409) return '服务实例、位置或访问身份已变化，请重新连接。';
  }
  if (error instanceof TypeError) return '无法连接服务，请检查网络和服务地址。';
  return error instanceof Error ? error.message : String(error);
}
function authority(discovery: Discovery) {
  return JSON.stringify([discovery.protocol, discovery.endpoint, discovery.server.id, discovery.actor, discovery.profile, discovery.access,
    [...discovery.spaces].sort((a, b) => a.id.localeCompare(b.id)), discovery.inspection]);
}
function resetResourceLocation() {
  if (!isServiceHash(window.location.hash)) return;
  const location = serviceLocation(window.location.hash);
  window.location.hash = serviceHref(location, {spaceId: '', feedbackId: '', conversationId: '', resource: '', returnFeedbackId: '', sessionId: '', history: false, page: 1, filter: {queue: 'all', search: ''}});
}


export function useProductAdmission(bootstrap: BootstrapState, defaultEndpoint?: string, onSessionLost?: () => void) {
  const initial = bootstrap.state === 'ready' ? bootstrap.value : undefined;
  const managedSession = !!initial?.accounts;
  const managedBase = managedSession ? undefined : initial?.managedBase;
  const [projectId, setProjectId] = useState(() => managedBase && initial?.endpoint ? projectMount(managedBase, new URL(initial.endpoint).pathname)?.id ?? '' : '');
  const [projects, setProjects] = useState<{id: string; name: string}[]>([]);
  const projectTokens = useRef(new Map<string, string>());
  const [admission, setAdmission] = useState<ServiceAdmission>();
  const [endpoint, setEndpoint] = useState(initial?.endpoint ?? defaultEndpoint ?? '');
  const [mode, setMode] = useState<ServiceAccess['mode']>(initial?.access.mode ?? (defaultEndpoint?'public':'session'));
  const [token, setToken] = useState(''), [pending, setPending] = useState(false), [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(!initial || !!managedBase);
  const generation = useRef(0), lifetime = useRef<AbortController | undefined>(undefined);
  const currentAdmission = useRef<ServiceAdmission | undefined>(undefined);
  const [recoverySessions, setRecoverySessions] = useState<RecoverySession[]>([]);

  useEffect(()=>{const remember=()=>{const current=currentAdmission.current,observedHash=window.location.hash;if(!current||serviceLocation(observedHash).area==='connections')return;setRecoverySessions(values=>values.map(value=>value.namespace===current.namespace?{...value,hash:observedHash}:value))};window.addEventListener('hashchange',remember);return()=>window.removeEventListener('hashchange',remember)},[]);

  function withdraw(message = '', resetLocation = true) {
    const previous = currentAdmission.current, observedHash=window.location.hash;
    if (previous) setRecoverySessions(values => values.map(value => value.namespace === previous.namespace ? {...value, hash: serviceLocation(observedHash).area==='connections'?value.hash:observedHash} : value));
    currentAdmission.current = undefined;
    generation.current++; lifetime.current?.abort(); lifetime.current = undefined;
    setAdmission(undefined); setPending(false); setError(message);
    if (resetLocation) resetResourceLocation();
  }
  function selectEndpoint(value: string) {withdraw(); setToken(''); setEndpoint(value);}
  function selectMode(value: ServiceAccess['mode']) {withdraw('', !!admission); setToken(''); setMode(value);}

  function selectProject(id: string) {setProjectId(id); setToken(projectTokens.current.get(id) ?? '');}
  async function switchProject(id: string) {
    if (id === admission?.client.discovery.project?.id) return;
    selectProject(id);
    await connect(id, projectTokens.current.get(id) ?? '');
  }
  async function connect(id = projectId, credential = token) {
    withdraw('', false);
    const current = generation.current, controller = new AbortController(); lifetime.current = controller;
    const isCurrent = () => generation.current === current && !controller.signal.aborted;
    setPending(true);
    try {
      let selected: string;
      try {selected = managedSession ? initial!.endpoint : managedBase ? projectEndpoint(managedBase, id) : parseServiceEndpoint(endpoint).url;} catch {throw Error(managedBase ? '请输入有效的项目 ID。' : '请填写完整、无凭据和查询参数的 HTTPS 或本机 HTTP 服务地址。');}
      if ((mode === 'token' || mode === 'native') && !credential.trim()) throw Error('请提供当前服务的访问凭据。');
      const credentials: RequestCredentials = managedSession ? 'same-origin' : mode === 'session' ? new URL(selected).origin === window.location.origin ? 'same-origin' : 'include' : 'omit';
      const headers = !managedSession && (mode === 'token' || mode === 'native') ? {authorization: 'Bearer ' + credential} : undefined;
      const options = {endpoint: selected, headers, credentials, signal: controller.signal,
        onAccessError: (error: ServiceConnectionError) => {
          if (!isCurrent()) return;
          withdraw(connectionMessage(error), false);
          if (managedSession && error.status === 401) onSessionLost?.();
        }};
      const discovery = await discoverFeedbackService(options), access = discovery.access;
      // Managed discovery may advertise its public bearer interface while accepting the console cookie.
      if (!access || (access.mode !== mode && !(managedSession && access.mode === 'token'))) throw Error('访问方式与服务公布的方式不符，请选择服务要求的方式。');
      if (managedSession && (!discovery.project?.capabilities.read || discovery.server.id !== initial?.server.id)) throw Error('当前账户无法进入此项目。');
      if (managedBase && (!discovery.project?.capabilities.read || discovery.server.id !== initial?.server.id)) throw Error('请选择此项目的管理令牌。');
      if (!managedSession && !managedBase && initial && selected === initial.endpoint && (discovery.protocol !== initial.protocol || discovery.endpoint !== initial.endpoint || discovery.server.id !== initial.server.id || discovery.profile !== initial.profile || access.mode !== initial.access.mode)) throw Error('管理页入口与已认证的服务实例或配置不符，请刷新本页。');
      const client = await openFeedbackClient({...options, serverId: discovery.server.id, expectedActorId: discovery.actor.id});
      if (authority(client.discovery) !== authority(discovery)) throw Error('访问身份或范围在准入期间变化，请重新连接。');
      if (isCurrent()) {
        setEndpoint(selected);
        const binding = recoveryBinding(selected, discovery), namespace = managedBase ? binding : JSON.stringify([binding, current]);
        if (managedBase && discovery.project) {
          const {id, name} = discovery.project;
          projectTokens.current.set(id, credential);
          setProjects(values => [...values.filter(project => project.id !== id), {id, name}].sort((a, b) => a.id.localeCompare(b.id)));
          const changing = projectMount(managedBase, window.location.pathname)?.id !== id;
          const remembered = recoverySessions.find(value => value.binding === binding)?.hash;
          const hash = changing ? remembered || '#/feedback' : window.location.hash;
          window.history.replaceState(null, '', createServiceLayout(selected).uiPath + hash);
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        }
        const next: ServiceAdmission = {endpoint: selected, namespace,
          client, generation: current, signal: controller.signal, isCurrent, withdraw: message => {if (isCurrent()) withdraw(message);}};
        setRecoverySessions(values => [...values.filter(value => value.namespace !== namespace), {binding, namespace, generation: current, hash: window.location.hash}]);
        currentAdmission.current = next; setAdmission(next); setSettingsOpen(false);
        if(!initial && defaultEndpoint && mode==='public'){const url=new URL(window.location.href);url.searchParams.set('endpoint',selected);window.history.replaceState(null,'',url);}
      }
    } catch (error) {
      if (isCurrent()) {controller.abort(); setError(connectionMessage(error));}
    } finally {if (generation.current === current) setPending(false);}
  }

  useEffect(() => {
    if (!managedBase && (initial ? initial.access.mode === 'session' || initial.access.mode === 'public' : defaultEndpoint)) void connect();
    return () => {generation.current++; lifetime.current?.abort();};
  }, []);
  useEffect(() => {
    if (!admission) return;
    let checking = false;
    const revalidate = async () => {
      if (checking || document.visibilityState === 'hidden' || !admission.isCurrent()) return;
      checking = true;
      try {
        const fresh = await admission.client.discover();
        if (!fresh.spaces.some(space => space.id === admission.client.discovery.project?.id) && admission.client.discovery.project)
          if (admission.isCurrent()) withdraw('当前项目已不可用，请重新连接。', false);
      } catch { /* The SDK already withdraws an invalid identity. A failed probe leaves the current link available. */ }
      finally {checking = false;}
    };
    const changed = () => {void revalidate();};
    window.addEventListener('focus', changed); document.addEventListener('visibilitychange', changed);
    return () => {window.removeEventListener('focus', changed); document.removeEventListener('visibilitychange', changed);};
  }, [admission]);

  function restore(session: RecoverySession) {
    if (!admission?.isCurrent() || recoveryBinding(admission.endpoint, admission.client.discovery) !== session.binding) return;
    const previous = currentAdmission.current, observedHash=window.location.hash;
    if (previous) setRecoverySessions(values => values.map(value => value.namespace === previous.namespace ? {...value, hash: serviceLocation(observedHash).area==='connections'?value.hash:observedHash} : value));
    const next = {...admission, namespace: session.namespace};
    // Restore literal UI memory only after new admission; the new client reauthorizes every read/lookup.
    if (isServiceHash(session.hash)) window.location.hash = session.hash;
    currentAdmission.current = next; setAdmission(next); setSettingsOpen(false);
  }

  const discovery = admission?.client.discovery, needsToken = mode === 'token' || mode === 'native';
  const priorSessions = admission ? recoverySessions.filter(value => value.namespace !== admission.namespace && value.binding === recoveryBinding(admission.endpoint, admission.client.discovery)) : [];
  return {managedBase,managedSession,projectId,projects,selectProject,switchProject,admission,endpoint,mode,token,pending,error,settingsOpen,setSettingsOpen,selectEndpoint,selectMode,setToken,connect,withdraw,discovery,needsToken,priorSessions,restore};
}
