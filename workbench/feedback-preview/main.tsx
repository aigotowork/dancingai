/** Complete actual Workbench and same-source reference; all domain supply comes from the contract-owned Mock. */
import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Surface,Button,Select} from '@dancingai/ui';
import '@dancingai/ui/styles.css';
import '../src/workbench.css';
import '../src/experience/experience.css';
import '../src/service-feedback/service.css';
import '../src/service-feedback/product.css';
import './preview.css';
import {SelfInspection} from '../src/experience/SelfInspection';
import {ServiceShell} from '../../.archived/workbench/service-app/App';
import {WorkbenchFrame} from '../src/experience/WorkbenchFrame';
import {AdmittedServiceProvider} from '../src/service-feedback/admission';
import {ServiceScope} from '../src/service-feedback/ServiceWorkbench';
import {serviceHref,serviceLocation} from '../src/service-feedback/navigation';
import {feedbackEditors} from '../src/service-feedback/FeedbackDetail';
import {createFeedbackMock,FEEDBACK_MOCK_SCENARIOS} from '../src/service-feedback/feedback/feedback-mock';
import {FeedbackReference} from './FeedbackReference';

const params=new URLSearchParams(location.search);
const source=createFeedbackMock({scenario:FEEDBACK_MOCK_SCENARIOS.find(value=>value===params.get('scenario'))??'default'});
const fixture=source.fixture;
const initial=serviceLocation('#/feedback');
initial.spaceId=fixture.spaceId;
initial.collection=params.get('collection')==='annotations'?'annotations':'conversations';
initial.feedbackId=params.get('feedback')??fixture.initialFeedbackId;
initial.conversationId=initial.collection==='conversations'?(params.get('conversation')??fixture.initialConversationId):'';
initial.filter.search=params.get('search')??'';
if(!location.hash)history.replaceState(null,'',location.pathname+location.search+serviceHref(initial));
function seedDraft(){const value=params.get('draft');if(value===null)return;const route=serviceLocation(location.hash),key=JSON.stringify([source.namespace,route.spaceId,route.feedbackId]);if(!feedbackEditors.get(key))feedbackEditors.set(key,{body:value,status:'',attempts:[]});}
seedDraft();
declare global {interface Window {__feedbackPreview:{snapshot():{fixture:typeof fixture;calls:typeof source.calls;scenario:typeof source.scenario;generation:number;route:string};reset():void}}}
function FeedbackPreview(){
 const [hash,setHash]=useState(location.hash),[epoch,setEpoch]=useState(0);
 useEffect(()=>{const changed=()=>setHash(location.hash);addEventListener('hashchange',changed);return()=>removeEventListener('hashchange',changed);},[]);
 function reset(scenario=source.scenario){source.reset(scenario);history.replaceState(null,'',location.pathname+location.search+serviceHref(initial));setHash(location.hash);seedDraft();setEpoch(value=>value+1);}
 useEffect(()=>{window.__feedbackPreview={snapshot:()=>({fixture:source.fixture,calls:source.calls,scenario:source.scenario,generation:source.generation,route:location.hash}),reset};});
 const current=serviceLocation(hash),reference=location.pathname.startsWith('/reference')&&current.area==='feedback';
 useEffect(()=>{
  if(reference&&params.get('disclosure')!=='create')return;
  const action=params.get('disclosure');
  const selectors:Record<string,string>={evidence:'button[aria-label="证据与材料"]',handling:'button[aria-label="处理与人工核对"],button[aria-label="读取与比较处理依据"]',more:'button[aria-label="更多操作"]',create:'[data-ui-block="feedback-filters"] button[aria-haspopup="dialog"]'};
  const selector=action?selectors[action]:undefined;if(!selector)return;
  let applied=false;const observer=new MutationObserver(()=>apply());
  function apply(){if(action==='create'&&!document.querySelector(reference?'[data-reference-ready="true"]':'[data-ui-block="feedback-reading"][aria-busy="false"]'))return;const target=document.querySelector<HTMLButtonElement>(selector!);if(!applied&&target&&!target.disabled){applied=true;observer.disconnect();target.click();}}
  observer.observe(document.getElementById('root')!,{childList:true,subtree:true});apply();return()=>observer.disconnect();
 },[epoch,reference]);
 return <SelfInspection localOnly><Surface variant="workbench" density="compact" theme="light" className="feedback-preview-host">
  <header className="feedback-preview-controls"><a href={'/candidate'+location.search}>实际工作台</a><a href={'/reference'+location.search}>同源参考</a><Select aria-label="受控场景" value={source.scenario} onChange={event=>{const next=FEEDBACK_MOCK_SCENARIOS.find(value=>value===event.target.value);if(next)reset(next);}}>{FEEDBACK_MOCK_SCENARIOS.map(value=><option key={value} value={value}>{value}</option>)}</Select><Button variant="quiet" onClick={()=>reset()}>重置受控样本</Button><code>{fixture.baselineId} · 受控Mock</code></header>
  <div className="feedback-preview-stage" data-preview-mode={reference?'reference':'candidate'}>
   <AdmittedServiceProvider key={epoch} admission={source.admission}>
    {reference?<WorkbenchFrame area="feedback" profile="service" header={<ServiceScope hash={hash}/>} href={area=>serviceHref(current,{area})}><FeedbackReference source={source} location={current} onNavigate={next=>{location.hash=serviceHref(next);}}/></WorkbenchFrame>:<ServiceShell/>}
   </AdmittedServiceProvider>
  </div>
 </Surface></SelfInspection>;
}
createRoot(document.getElementById('root')!).render(<FeedbackPreview/>);
