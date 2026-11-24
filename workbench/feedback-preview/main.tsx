/** Run current product readers against the isolated, contract-owned Feedback fixture. */
import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MessageSquare,Layers,RotateCcw} from 'lucide-react';
import {Surface,Button,Select} from '@dancingai/ui';
import '@dancingai/ui/styles.css';
import {ProductFrame} from '../src/product/presentation';
import {NotificationProvider} from '../src/product/presentation/notifications';
import {ProductFeedback} from '../src/product/application/feedback';
import {ProductContexts,ProductContextReader} from '../src/product/application/contexts';
import {ProductRecovery} from '../src/product/application/secondary';
import {AdmittedServiceProvider} from '../src/service-feedback/service-context';
import {serviceHref,serviceLocation} from '../src/service-feedback/navigation';
import {createFeedbackMock,FEEDBACK_MOCK_SCENARIOS} from '../src/service-feedback/feedback/feedback-mock';
import './preview.css';

const params = new URLSearchParams(location.search);
const source = createFeedbackMock({scenario:FEEDBACK_MOCK_SCENARIOS.find(value=>value===params.get('scenario')) ?? 'default'});
const fixture = source.fixture;
const initial = serviceLocation('#/feedback');
initial.spaceId = fixture.spaceId;
initial.collection = params.get('collection')==='annotations' ? 'annotations' : 'conversations';
initial.feedbackId = params.get('feedback') ?? fixture.initialFeedbackId;
initial.conversationId = initial.collection==='conversations' ? params.get('conversation') ?? fixture.initialConversationId : '';
if (!location.hash) history.replaceState(null,'',serviceHref(initial));

declare global {
  interface Window {__feedbackPreview:{snapshot():{fixture:typeof fixture; calls:typeof source.calls; scenario:typeof source.scenario; generation:number; route:string}}}
}

function FeedbackPreview() {
  const [hash,setHash] = useState(location.hash), [generation,setGeneration] = useState(source.generation);
  useEffect(()=>{
    const changed = () => setHash(location.hash);
    addEventListener('hashchange',changed);
    window.__feedbackPreview = {snapshot:()=>({fixture:source.fixture,calls:source.calls,scenario:source.scenario,generation:source.generation,route:location.hash})};
    return ()=>removeEventListener('hashchange',changed);
  },[]);
  function reset(scenario = source.scenario) {
    source.reset(scenario);
    history.replaceState(null,'',serviceHref(initial));
    setHash(location.hash);
    setGeneration(source.generation);
  }
  const current = serviceLocation(hash);
  const linked = current.area==='contexts' && !!current.returnFeedbackId && !!current.resource;
  const area = linked ? 'feedback' : current.area;
  const admission = source.admission;
  const feedback = linked ? {...current,area:'feedback' as const,feedbackId:current.returnFeedbackId} : current;
  return <Surface variant="workbench" density="compact" theme="light" className="feedback-preview-host">
    <header className="feedback-preview-controls">
      <Select aria-label="受控场景" value={source.scenario} onChange={event=>reset(FEEDBACK_MOCK_SCENARIOS.find(s=>s===event.target.value))}>
        {FEEDBACK_MOCK_SCENARIOS.map(s=><option key={s}>{s}</option>)}
      </Select>
      <Button variant="quiet" onClick={()=>reset()}>重置场景</Button>
      <code>{fixture.baselineId} · 受控供给</code>
    </header>
    <div className="feedback-preview-stage">
      <NotificationProvider key={generation}>
        <AdmittedServiceProvider admission={admission}>
          <ProductFrame area={area} home="feedback" navigationHref={target=>serviceHref(target==='feedback'?initial:current,{area:target})}
            identity={{workspace:fixture.discovery.spaces[0].name,actor:fixture.discovery.actor.id}} connected
            navigation={[[ 'feedback','反馈处理',MessageSquare,'工作区'],['contexts','现场材料',Layers,'工作区'],['recovery','操作恢复',RotateCcw,'维护']]}>
            {area==='recovery' ? <ProductRecovery admission={admission} location={current}/>
              : area==='contexts' ? <ProductContexts admission={admission} location={current}/>
                : <ProductFeedback admission={admission} location={feedback}
                  contextFallback={linked?<ProductContextReader admission={admission} location={current} address={current.resource}/>:undefined}/>}
          </ProductFrame>
        </AdmittedServiceProvider>
      </NotificationProvider>
    </div>
  </Surface>;
}
createRoot(document.getElementById('root')!).render(<FeedbackPreview/>);
