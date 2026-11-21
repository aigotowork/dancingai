/** Real business components for the public built Page selection consumer. */
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import Inspection from '@dancingai/inspection-page/react';

function SelectionAlpha() {
  const [value, setValue] = useState(0);
  return <article><h2>Alpha</h2><button id="selection-alpha" onClick={() => setValue(value + 1)}>Alpha business {value}</button></article>;
}
function SelectionBeta() {
  const [value, setValue] = useState(0);
  return <article><h2>Beta</h2><button id="selection-beta" onClick={() => setValue(value + 1)}>Beta business {value}</button></article>;
}
function SelectionDuringBusy() {return <aside id="selection-during-busy">Mounted during a real refresh</aside>;}
function SelectionLate() {return <aside id="selection-late">A newly mounted current component</aside>;}
function App() {
  const [duringBusy, setDuringBusy] = useState(false), [late, setLate] = useState(false);
  return <main style={{maxWidth: 420, padding: 24}}>
    <h1>Public Page selection lifecycle</h1>
    <SelectionAlpha/><SelectionBeta/>
    <button id="selection-add-during-busy" onClick={() => setDuringBusy(true)}>Mount during refresh</button>
    <button id="selection-add-late" onClick={() => setLate(true)}>Mount new target</button>
    <button id="selection-remove-late" onClick={() => setLate(false)}>Remove new target</button>
    {duringBusy && <SelectionDuringBusy/>}{late && <SelectionLate/>}
    <Inspection service={false}/>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
