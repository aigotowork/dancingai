import React, {useState, StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {DancingAI} from '@dancingai/inspection-page/react';
function Counter({label}: {label: string}) {
  const [count,setCount]=useState(0);
  const [hidden,setHidden]=useState(0);
  return <section><h2>{label}</h2><button onClick={()=>setCount(value=>value+1)}>Count {count}</button><button onClick={()=>setHidden(value=>value+1)}>修改未显示的状态</button><button onClick={()=>console.log(hidden)}>读取状态</button></section>;
}
class ClassCounter extends React.Component {
  state={clicks:0};
  render(){return <button onClick={()=>this.setState({clicks:this.state.clicks+1})}>Class {this.state.clicks}</button>;}
}
function App() {
  const [shown,setShown]=useState(true);
  return <><h1>无需 DancingAI Vite 配置</h1><button onClick={()=>setShown(value=>!value)}>切换计数器</button>{shown&&<Counter label="Browser Counter"/>}<ClassCounter/>{!new URLSearchParams(location.search).has('inject')&&<DancingAI/>}</>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>);
