/** @aiPurpose Drive addressable development scenes over the actual source-mounted Runtime UI. */
import {useEffect, useRef, useState} from 'react';
import {Button, Select, Surface} from '@dancingai/ui';
import {mountDancingAIDevelopment} from '@dancingai/inspection-page/experience-source';
import {PlaygroundLayout} from './layouts/playground-layout';
import {ComponentSample} from './sample';

const scenes = [{id: 'runtime', name: 'React / Runtime'}, {id: 'feedback', name: '反馈'}, {id: 'html', name: 'HTML 选取'}, {id: 'css', name: 'CSS 调试'}] as const;
type Scene = typeof scenes[number]['id'];
const readScene = (): Scene => {const value = new URL(location.href).searchParams.get('scene'); return scenes.find(scene => scene.id === value)?.id ?? 'runtime';};

function DevelopmentSubject({scene, generation}: {scene: Scene; generation: number}) {
  const parent = useRef<HTMLDivElement>(null), mounted = useRef<ReturnType<typeof mountDancingAIDevelopment> | undefined>(undefined);
  const previous = useRef({scene, generation});
  const [status, setStatus] = useState('连接中'), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus('连接中'); setError('');
    previous.current = {scene, generation};
    let mount: ReturnType<typeof mountDancingAIDevelopment> | undefined;
    const failed = (cause: unknown) => {if (active) {setError(String(cause)); setStatus('连接失败'); mount?.dispose();}};
    try {
      mount = mountDancingAIDevelopment(parent.current!, {initialTask: scene});
      mounted.current = mount;
      void mount.ready.then(() => {if (active) setStatus('就绪');}, failed);
    } catch (cause) {failed(cause);}
    return () => {active = false; mount?.dispose(); mounted.current = undefined;};
  }, [attempt]);
  useEffect(() => {
    if (previous.current.scene === scene && previous.current.generation === generation) return;
    previous.current = {scene, generation};
    let active = true;
    setStatus('连接中'); setError('');
    void mounted.current?.resetScene(scene).then(() => {if (active) setStatus('就绪');}, cause => {if (active) {setError(String(cause)); setStatus('连接失败');}});
    return () => {active = false;};
  }, [scene, generation]);
  return <><div className="playground-scene-status" role="status">{status}{error && <>：{error} <Button variant="quiet" onClick={() => setAttempt(value => value + 1)}>重新连接</Button></>}</div><div className="playground-subject" ref={parent} data-scene={scene}/></>;
}

/** @aiPurpose Select a reproducible source-backed scene and inspect it using DancingAI itself. @aiUsage The URL selects the initial task; resetting only recreates the development scene and keeps persisted feedback. */
export function Playground() {
  const [scene, setScene] = useState(readScene), [generation, setGeneration] = useState(0), [viewport, setViewport] = useState('narrow'), [longContent, setLongContent] = useState(false);
  useEffect(() => {const change = () => setScene(readScene()); window.addEventListener('popstate', change); return () => window.removeEventListener('popstate', change);}, []);
  function selectScene(value: Scene) {const url = new URL(location.href); url.searchParams.set('scene', value); history.pushState(null, '', url); setScene(value);}
  const navigation = <><a className="playground-brand" href="/">DancingAI <span>Playground</span></a><nav aria-label="开发场景">{scenes.map(item => <Button key={item.id} variant={item.id === scene ? 'primary' : 'quiet'} aria-current={item.id === scene ? 'page' : undefined} onClick={() => selectScene(item.id)}>{item.name}</Button>)}</nav><a className="playground-management" href="/dancingai/ui/" target="_blank" rel="noreferrer">反馈管理 ↗</a></>;
  const toolbar = <><h1>{scenes.find(item => item.id === scene)!.name}</h1><label>视口<Select aria-label="场景视口" value={viewport} onChange={event => setViewport(event.target.value)}><option value="wide">自适应</option><option value="narrow">390px</option></Select></label><label className="playground-checkbox"><input type="checkbox" checked={longContent} onChange={event => setLongContent(event.target.checked)}/>长内容</label><Button variant="quiet" onClick={() => setGeneration(value => value + 1)}>重置场景</Button></>;
  return <Surface density="compact" palette="sage"><div className="playground" data-viewport={viewport}><PlaygroundLayout navigation={navigation} toolbar={toolbar} subject={<DevelopmentSubject scene={scene} generation={generation}/>} sample={<ComponentSample key={`${scene}:${generation}`} longContent={longContent}/>}/></div></Surface>;
}
