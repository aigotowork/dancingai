/** @aiPurpose Demonstrate native Canvas models with original creation and drawing source locations. */
import {useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {DancingAI} from '@dancingai/inspection-page/react';
import {getDancingaiPageClient} from '@dancingai/inspection-page/client';
import {defineObjectSource} from '@dancingai/inspection/objects';
import {Rectangle,inspectCanvas2D} from './canvas2d';
function App(){
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const element=canvas.current!,context=element.getContext('2d')!;
  const objects=[defineObjectSource(new Rectangle('蓝色卡片',30,40,140,80,'#3976ce'))];
  const render=()=>{
   context.clearRect(0,0,element.width,element.height);
   for(const item of objects){
    defineObjectSource(item,{kind:'render',name:'Canvas rectangle draw'});
    context.fillStyle=item.color;
    context.fillRect(item.x,item.y,item.width,item.height);
   }
  };
  render();
  const registration=inspectCanvas2D(element,objects);
  return()=>registration.dispose();
 },[]);
 return <><h1>原生 Canvas 2D 适配</h1><canvas width={440} height={270} ref={canvas}/><DancingAI service={false} onReady={()=>{void getDancingaiPageClient()?.panels.open({panel:'objects'});}}/></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
