/** @aiPurpose Render one provider-neutral object consumer plus an explicit original-adapter comparison. */
import {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Surface, Button} from '@dancingai/ui';
import '@dancingai/ui/styles.css';
import {createDemo, type Demo} from './demo.js';
import type {Observation} from './core/contracts.js';
import './style.css';
import {NativeObjectPanel} from './native-panel.js';
import {ObjectWorkspace} from './workspace.js';

function JsonBlock({value,label}:{value:unknown;label:string}) {return <pre aria-label={label}>{JSON.stringify(value,null,2)}</pre>;}
function LegacyComparison({demo,selection}:{demo:Demo;selection?:Observation}) {
  const native=selection?.ref.source==='scene'?demo.legacy.scene.adapter.read(selection.ref.id):undefined;
  return <details className="legacy-comparison"><summary>与原 Konva 适配器对照</summary><p>同一个场景、同一个原对象id。新协议不重写原命中、属性或截图。</p>{native?<JsonBlock label="原适配器数据" value={native}/>:<p>选择一个Konva对象查看原数据；地图数据独立于原Canvas适配器。</p>}</details>;
}
function ExperimentPage() {
  const container=useRef<HTMLDivElement>(null),[demo,setDemo]=useState<Demo>(),[selection,setSelection]=useState<Observation>(),[registered,setRegistered]=useState(true);
  useEffect(()=>{const value=createDemo(container.current!);setDemo(value);Reflect.set(window,'__objectExperiment',value);Reflect.set(window,'objectInspection',value.native);return()=>{value.dispose();Reflect.deleteProperty(window,'__objectExperiment');if(Reflect.get(window,'objectInspection')===value.native)Reflect.deleteProperty(window,'objectInspection');};},[]);
  return <Surface density="compact" palette="sage"><main className="experiment-page"><header className="page-heading"><small>DancingAI / 独立实验</small><h1>对象洞察 · Konva 对照实验</h1><p>统一检查画布、地图和业务对象；角色可返回背包，背包可返回物品，继续读取数据或调用方法。</p></header>
    <div className="experiment-layout"><section className="scene-column"><h2>实际应用场景</h2><div ref={container} className="scene-host"/>{demo&&<><div className="actions"><Button disabled={!registered} variant="quiet" onClick={()=>demo.remove()}>删除角色</Button><Button disabled={!registered} variant="quiet" onClick={()=>{demo.unregister();setRegistered(false);}}>注销 Konva 来源</Button><Button disabled={registered} variant="quiet" onClick={()=>{demo.register();setRegistered(true);}}>重新注册来源</Button></div><p>试试：角色 → located-in 地图 → uses 共享规则 → applies-to 地图。业务对象来源可体验“获取背包 → 获取药水 → 使用药水”。移动参数示例：{'{"x":180,"y":100}'}。</p><NativeObjectPanel demo={demo} selection={selection}/><LegacyComparison demo={demo} selection={selection}/></>}</section>
    {demo&&<ObjectWorkspace inspector={demo.inspector} onSelection={setSelection}/>}</div>
  </main></Surface>;
}
createRoot(document.getElementById('root')!).render(<ExperimentPage/>);
