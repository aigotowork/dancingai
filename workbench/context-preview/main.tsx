/** Preview composition consumes native-derived Mock reads and the actual production Context components. */
import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Surface,Button,Notice} from '@dancingai/ui';
import '@dancingai/ui/styles.css';
import '../src/experience/experience.css';
import '../src/service-feedback/service.css';
import '../src/service-feedback/product.css';
import '../prototype/src/styles.css';
import './preview.css';
import {ContextBrowser} from '../src/service-feedback/ContextBrowser';
import {createContextMock} from '../src/service-feedback/contexts/context-mock';
import type {ContextBrowserInitialView} from '../src/service-feedback/contexts/context-view.contract';
import {serviceLocation,serviceHref} from '../src/service-feedback/navigation';
import {ContextReference} from './ContextReference';

const source=createContextMock();
const params=new URLSearchParams(window.location.search),fixture=source.fixture;
const requested=params.get('context');
const resource=requested?(fixture.display.find(item=>item.alias===requested)?.resourceAddress??requested):fixture.initialResource;
const requestedLane=params.get('lane');
const initialView:ContextBrowserInitialView={lane:fixture.reads.find(result=>result.lane===requestedLane)?.lane??fixture.initialLane,search:params.get('q')??'',pane:params.get('pane')==='list'?'list':'detail',imageOpen:params.get('image')==='open'};
const initialLocation=serviceLocation('#/contexts');
initialLocation.spaceId=fixture.spaceId;
initialLocation.resource=resource;
initialLocation.returnFeedbackId=fixture.display.find(item=>item.resourceAddress===resource)?.feedbackId??'';
if(!window.location.hash)history.replaceState(null,'',window.location.pathname+window.location.search+serviceHref(initialLocation));

/** Only development observations: no authority, persistence or simulated write result is exposed. */
declare global {interface Window {__contextPreview:{snapshot():{baseline:string;fixture:typeof fixture;calls:typeof source.calls;generation:number;route:string};reset():void}}}
function ContextPreview(){
 const [hash,setHash]=useState(window.location.hash),[epoch,setEpoch]=useState(0);
 useEffect(()=>{const changed=()=>setHash(window.location.hash);window.addEventListener('hashchange',changed);return()=>window.removeEventListener('hashchange',changed);},[]);
 function reset(){source.reset();history.replaceState(null,'',window.location.pathname+window.location.search+serviceHref(initialLocation));setHash(window.location.hash);setEpoch(value=>value+1);}
 useEffect(()=>{window.__contextPreview={snapshot:()=>({baseline:source.fixture.baselineId,fixture:source.fixture,calls:source.calls,generation:source.generation,route:window.location.hash}),reset};});
 const location=serviceLocation(hash),reference=window.location.pathname.startsWith('/reference');
 return <Surface variant="workbench" density="compact" theme="light" className={`context-preview ${reference?'prototype-root':''}`}>
  <header className="context-preview-controls"><a href={'/reference'+window.location.search}>参考构图</a><a href={'/candidate'+window.location.search}>实际组件</a><Button variant="quiet" onClick={reset}>重置同源样本</Button><code data-preview-baseline={fixture.baselineId}>{fixture.baselineId}</code></header>
  <main className="context-preview-stage" data-ui-page="contexts" data-preview-mode={reference?'reference':'candidate'}>
   {location.area==='contexts'?(reference?<ContextReference key={epoch} source={source} location={location} initialView={initialView}/>:<ContextBrowser key={epoch} admission={source} location={location} initialView={initialView}/>):<Notice title="已返回关联反馈入口"><code>{location.feedbackId}</code><p>此隔离预览只运行材料阅读；反馈操作由正式工作台拥有。</p><a href={serviceHref(initialLocation)}>返回材料预览</a></Notice>}
  </main>
 </Surface>;
}
createRoot(document.getElementById('root')!).render(<ContextPreview/>);
