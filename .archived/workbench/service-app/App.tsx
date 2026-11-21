/** @aiPurpose Compose one admitted service workspace without duplicating domain clients or authority. */
import {useEffect, useRef, useState} from 'react';
import {Surface} from '@dancingai/ui';
import '@dancingai/ui/styles.css';
import {WorkbenchFrame} from '../../../workbench/src/experience/WorkbenchFrame';
import {SelfInspection} from '../../../workbench/src/experience/SelfInspection';
import {ServiceBoundary, ServiceConnection, useService} from '../../../workbench/src/service-feedback/admission';
import {ServiceWorkbench, ServiceScope} from '../../../workbench/src/service-feedback/ServiceWorkbench';
import {isServiceHash, serviceHref, serviceLocation, type ServiceLocation} from '../../../workbench/src/service-feedback/navigation';

/** @aiPurpose Compose the current service shell. @aiUsage Mount once; admission replacement resets route memory and all resource views. */
export function App() {return <SelfInspection><Surface variant="workbench" theme="light" density="compact" className="experience-workbench"><ServiceBoundary><ServiceShell/></ServiceBoundary></Surface></SelfInspection>;}
export function ServiceShell() {
  const admission = useService();
  return <WorkbenchApp key={admission ? `${admission.generation}:${admission.namespace}` : 'unavailable'}/>;
}
function WorkbenchApp() {
  const [hash,setHash] = useState(window.location.hash);
  const admission = useService();
  const feedback = useRef('#/feedback'), contexts = useRef('#/contexts');
  useEffect(() => {const changed=()=>setHash(window.location.hash);window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);},[]);
  if (hash.startsWith('#/feedback?')) feedback.current=hash;
  if (hash.startsWith('#/contexts?')) contexts.current=hash;
  const valid = isServiceHash(hash);
  const area = serviceLocation(hash).history ? 'history' : serviceLocation(hash).area;
  const current = serviceLocation(hash);
  if (!current.spaceId && admission?.client.discovery.spaces.length === 1) current.spaceId = admission.client.discovery.spaces[0].id;
  const destination = (previous: string, area: ServiceLocation['area']) => serviceLocation(previous).spaceId === current.spaceId ? previous : serviceHref(current, {area,feedbackId:'',resource:'',sessionId:''});
  return <WorkbenchFrame area={area} profile="service" header={<><ServiceScope hash={hash}/><ServiceConnection/></>} href={area => area === 'feedback' ? destination(feedback.current,'feedback') : area === 'contexts' ? destination(contexts.current,'contexts') : serviceHref(current,{area,history:area === 'history'})}>
    {valid ? <ServiceWorkbench hash={hash}/> : <main className="service-workbench"><h1>工作区地址无效</h1><a href="#/feedback">打开资源工作区</a></main>}
  </WorkbenchFrame>;
}
