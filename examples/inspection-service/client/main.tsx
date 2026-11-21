/** The same business scene as design-workbench5312; the SDK is injected separately. */
import {createRoot} from 'react-dom/client';
import {ProjectWorkspace, scenarios, scenarioIds, type ScenarioId} from './scene/projects';
import './scene/ui/tokens.css';
import './scene/ui/ui.css';
import './style.css';

const query = new URLSearchParams(location.search);
const scenario = scenarioIds.includes(query.get('scenario') as ScenarioId) ? query.get('scenario') as ScenarioId : 'default';

function ExampleNavigation() {
  return <nav className="example-navigation" aria-label="示例导航">
    <a href="?tool=inspection&scenario=default&dancingai=true">构想 · Inspection 示例</a>
    <label>场景 <select aria-label="演示场景" value={scenario} onChange={event => {
      const url = new URL(location.href); url.searchParams.set('scenario', event.target.value); location.assign(url);
    }}>{scenarioIds.map(id => <option key={id} value={id}>{scenarios[id].label}</option>)}</select></label>
    <a href="/scenarios/" target="_blank" rel="noreferrer">操作场景与测试报告 ↗</a>
  </nav>;
}

function App() {
  return <><ExampleNavigation/><main><ProjectWorkspace scenario={scenario}/></main></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
