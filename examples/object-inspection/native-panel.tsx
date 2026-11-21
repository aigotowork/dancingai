/** @aiPurpose Make native-object discovery and direct JS method chains reviewable beside the inspection UI. */
import {useEffect,useRef,useState} from 'react';
import {Button} from '@dancingai/ui';
import type {Demo} from './demo.js';
import type {Observation,ObjectRef} from './core/contracts.js';
import type {Character} from './character.js';

/** @aiPurpose Show the exact selected handle and native description, plus executable direct-JS examples. @aiUsage Fixed example code calls real business objects; free-form scripts run through the browser's existing console/automation host. */
export function NativeObjectPanel({demo,selection}:{demo:Demo;selection?:Observation}){
 const [description,setDescription]=useState<unknown>(),[result,setResult]=useState<unknown>(),[notice,setNotice]=useState('');
 const bag=useRef<ObjectRef|undefined>(undefined);
 useEffect(()=>{setDescription(undefined);setNotice('');},[selection?.ref.source,selection?.ref.generation,selection?.ref.id]);
 useEffect(()=>()=>{if(bag.current){try{demo.native.release(bag.current);}catch{}}},[demo]);
 function attempt(action:()=>void){try{setNotice('');action();}catch(error){setNotice(String(error));}}
 function inspectSelected(){if(!selection)throw Error('请先选择一个对象。');setDescription(demo.native.describe(selection.ref));}
 function usePotion(){
  const api=demo.native,handle=api.find({type:'Character'});if(!handle)throw Error('未找到角色。');
  const hero=api.get(handle) as Character;
  const inventory=hero.getInventory(),potion=inventory.getItem();
  const before=potion.quantity,outcome=potion.use();
  if(bag.current)api.release(bag.current);
  bag.current=api.retain(inventory,handle);
  setResult({before,remaining:potion.quantity,outcome,bagHandle:bag.current,note:'返回值由脚本显式选择；背包与物品没有自动序列化。'});
 }
 function readRetained(){if(!bag.current)throw Error('请先运行JS方法链。');const inventory=demo.native.get(bag.current) as ReturnType<Character['getInventory']>;setResult({quantity:inventory.getItem().quantity,description:demo.native.describe(inventory)});}
 function release(){if(!bag.current)throw Error('没有保留的背包句柄。');demo.native.release(bag.current);bag.current=undefined;setResult({released:true,note:'业务背包未销毁；再次运行示例可保留新句柄。'});}
 const script=`const api = window.objectInspection;\nconst handle = api.find({ type: "Character" });\nconst hero = api.get(handle);\nconst bag = hero.getInventory();\nconst potion = bag.getItem();\npotion.use();\nreturn { remaining: potion.quantity };`;
 return <section className="native-object-panel" aria-label="原生对象访问"><header><h2>AI 原生对象访问</h2><small>describe + 原对象 + 普通 JS</small></header>
  <p>选中对象：{selection?.label??'尚未选择'}。支持原生对象的来源可以直接 get；只有快照的来源会明确提示。</p>
  <div className="actions"><Button variant="quiet" disabled={!selection} onClick={()=>attempt(inspectSelected)}>描述选中原对象</Button></div>
  {selection&&<details><summary>选中对象句柄与访问代码</summary><pre>{`const handle = ${JSON.stringify(selection.ref,null,2)};\nconst object = window.objectInspection.get(handle);\nconst info = window.objectInspection.describe(object);`}</pre></details>}
  {description!==undefined&&<details open><summary>原对象 describe 结果</summary><pre aria-label="原生对象描述">{JSON.stringify(description,null,2)}</pre></details>}
  <details open><summary>直接 JS 链式操作示例</summary><pre>{script}</pre><p className="muted">下面的按钮直接执行这条业务调用路径。会消耗一瓶药水；自由编写脚本可使用浏览器控制台或 Agent 的浏览器执行环境。</p></details>
  <div className="actions"><Button onClick={()=>attempt(usePotion)}>运行 JS：使用一瓶药水</Button><Button variant="quiet" onClick={()=>attempt(readRetained)}>读取已保留的背包</Button><Button variant="quiet" onClick={()=>attempt(release)}>释放背包句柄</Button></div>
  {result!==undefined&&<pre aria-label="原生 JS 返回结果">{JSON.stringify(result,null,2)}</pre>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
