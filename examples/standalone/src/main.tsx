import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {DancingAI} from '@dancingai/inspection-page/react';
function Counter() {const [count,setCount]=useState(0);return <main><h1>Independent service</h1><button onClick={()=>setCount(count+1)}>Count {count}</button></main>;}
createRoot(document.getElementById('root')!).render(<><Counter/><DancingAI /></>);
