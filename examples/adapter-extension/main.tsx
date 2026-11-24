/** @aiPurpose Demonstrate native Canvas models with original creation and drawing source locations. */
import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {DancingAI} from '@dancingai/inspection-page/react';
import {getDancingaiPageClient} from '@dancingai/inspection-page/client';
import {defineObjectSource} from '@dancingai/inspection/objects';
import {Rectangle,inspectCanvas2D} from './canvas2d';
import './canvas.css';

function App(){
 const canvas=useRef<HTMLCanvasElement>(null),controls=useRef<{replace():void;dispose():void}>(undefined);
 const [clicks,setClicks]=useState(0);
 useEffect(()=>{
  const objects=[defineObjectSource(new Rectangle('后方卡片',16,16,125,80,'#8491a0')),defineObjectSource(new Rectangle('蓝色卡片',30,40,140,80,'#3976ce'))];
  const registration=inspectCanvas2D(canvas.current!,objects);
  registration.render();
  controls.current={
   replace(){objects[1]=defineObjectSource(new Rectangle('蓝色卡片',46,48,140,80,'#3976ce'));registration.render();},
   dispose:registration.dispose,
  };
  return()=>{controls.current=undefined;registration.dispose();};
 },[]);
 return <>
  <h1>原生 Canvas 2D 适配</h1>
  <canvas className="application-canvas" width={440} height={270} ref={canvas} onClick={()=>setClicks(count=>count+1)}/>
  <button onClick={()=>controls.current?.replace()}>替换蓝色卡片</button>
  <button onClick={()=>controls.current?.dispose()}>注销画布</button>
  <output aria-label="画布点击次数">{clicks}</output>
  <DancingAI service={false} onReady={()=>{void getDancingaiPageClient()?.panels.open({panel:'objects'});}}/>
 </>;
}
createRoot(document.getElementById('root')!).render(<App/>);
