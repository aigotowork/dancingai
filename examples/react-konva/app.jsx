import {useLayoutEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Stage, Layer, Rect} from 'react-konva';
import {inspectKonva} from '@dancingai/inspection/canvas';
import {DancingAI} from '@dancingai/inspection-page/react';

function SceneCard({name, marker, x, y, fill, onClick}) {
  return <Rect name={name} x={x} y={y} width={120} height={68} fill={fill} onClick={onClick}/>;
}

function Demo() {
  const stage = useRef(null);
  const [enabled, setEnabled] = useState(true);
  const [optedIn, setOptedIn] = useState(true);
  const [front, setFront] = useState(true);
  const [stepped, setStepped] = useState(false);
  const [clicks, setClicks] = useState(0);
  useLayoutEffect(() => {
    if (!enabled || !stage.current) return;
    const lease = inspectKonva(stage.current, {label: 'React Konva', linkReactOwner: optedIn});
    return () => lease.dispose();
  }, [enabled, optedIn]);
  return <>
    <h1>React Konva 对象关联</h1>
    <Stage ref={stage} width={300} height={180}>
      <Layer>
        <SceneCard name="后方矩形" marker="rear-owner" x={20} y={35} fill="#a3a3a3"/>
        {front && <SceneCard name="前景矩形" marker={stepped ? 'updated-owner' : 'front-owner'} x={stepped ? 70 : 50} y={55} fill="#3b82f6" onClick={() => setClicks(value => value + 1)}/>}
      </Layer>
    </Stage>
    <div>
      <button onClick={() => setEnabled(value => !value)}>{enabled ? '注销画布' : '注册画布'}</button>
      <button onClick={() => setOptedIn(value => !value)} aria-pressed={optedIn}>React 关联</button>
      <button onClick={() => setFront(value => !value)}>{front ? '卸载前景组件' : '挂载前景组件'}</button>
      <button onClick={() => setStepped(value => !value)}>更新前景组件</button>
      <output data-testid="canvas-clicks">{clicks}</output>
    </div>
    <DancingAI service={false}/>
  </>;
}

createRoot(document.getElementById('app')).render(<Demo/>);
