import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
function FrameCounter({label}) {const [count,setCount]=useState(0);return <section><h2>{label}</h2><button onClick={()=>setCount(count+1)}>Frame count {count}</button></section>;}
createRoot(document.querySelector('#root')).render(<FrameCounter label="iframe React 无插桩"/>);
