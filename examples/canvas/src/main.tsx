import {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import Konva from 'konva';
import {Canvas, Rect, FabricText, Group} from 'fabric';
import {DancingAI} from '@dancingai/inspection-page/react';
import {inspectKonva, inspectFabric} from '@dancingai/inspection/canvas';
import './style.css';
import {PixiExample} from './pixi-example.js';
import {ThreeExample} from './three-example.js';

function KonvaExample() {
  const container = useRef<HTMLDivElement>(null), controls = useRef<{zoom(): void; update(): void; remove(): void; unregister(): void} | undefined>(undefined);
  const [clicks, setClicks] = useState(0), [registered, setRegistered] = useState(true);
  useEffect(() => {
    const stage = new Konva.Stage({container: container.current!, width: 440, height: 270});
    const layer = new Konva.Layer(), group = new Konva.Group({name: 'Konva 分组', x: 25, y: 25});
    const background = new Konva.Rect({id: 'konva-background', name: 'Konva 底层矩形', width: 260, height: 160, fill: '#dce6f7', cornerRadius: 12});
    const rectangle = new Konva.Rect({id: 'konva-rectangle', name: 'Konva 前景矩形', x: 50, y: 45, width: 150, height: 85, fill: '#496bb4', rotation: 8});
    const text = new Konva.Text({id: 'konva-text', name: 'Konva 文字', x: 45, y: 190, text: '可检查的 Konva 文字', fontSize: 22, fill: '#243452'});
    group.add(background, rectangle); layer.add(group, text); stage.add(layer);
    rectangle.on('click', () => setClicks(value => value + 1));
    const lease = inspectKonva(stage, {label: 'Konva 画布'});
    let zoomed = false;
    controls.current = {zoom() {zoomed = !zoomed; stage.scale({x: zoomed ? 1.2 : 1, y: zoomed ? 1.2 : 1}); stage.position({x: zoomed ? 15 : 0, y: zoomed ? 8 : 0}); layer.batchDraw();},
      update() {rectangle.fill('#a9575b'); rectangle.width(180); layer.batchDraw();},
      remove() {rectangle.destroy(); layer.batchDraw();}, unregister() {lease.dispose(); setRegistered(false);}};
    // Acceptance uses the same public registration/adapter as an application consumer.
    Reflect.set(window, '__konvaExample', {stage, rectangle, lease});
    return () => {lease.dispose(); stage.destroy(); Reflect.deleteProperty(window, '__konvaExample');};
  }, []);
  return <section><h2>Konva</h2><p>分组、旋转、重叠图形和文字。业务点击：<output data-testid="konva-clicks">{clicks}</output></p>
    <div className="canvas-host" ref={container} data-testid="konva-host"/>
    <div className="actions"><button onClick={() => controls.current?.zoom()}>缩放 Konva</button><button onClick={() => controls.current?.update()}>修改 Konva 属性</button><button onClick={() => controls.current?.remove()}>删除 Konva 对象</button><button disabled={!registered} onClick={() => controls.current?.unregister()}>注销 Konva</button></div>
  </section>;
}
function FabricExample() {
  const element = useRef<HTMLCanvasElement>(null), controls = useRef<{zoom(): void; update(): void; remove(): void; unregister(): void} | undefined>(undefined);
  const [clicks, setClicks] = useState(0), [registered, setRegistered] = useState(true);
  useEffect(() => {
    const canvas = new Canvas(element.current!, {width: 440, height: 270, backgroundColor: '#faf8f4', selection: false});
    const background = new Rect({originX: 'left', originY: 'top', left: 0, top: 0, width: 260, height: 160, fill: '#e6e2d7'});
    const rectangle = new Rect({originX: 'left', originY: 'top', left: 50, top: 45, width: 150, height: 85, fill: '#527e65', angle: 8});
    Object.assign(background, {id: 'fabric-background', name: 'Fabric 底层矩形'});
    Object.assign(rectangle, {id: 'fabric-rectangle', name: 'Fabric 前景矩形'});
    const group = new Group([background, rectangle], {originX: 'left', originY: 'top', left: 25, top: 25, subTargetCheck: true, interactive: true});
    Object.assign(group, {name: 'Fabric 分组'});
    const text = new FabricText('可检查的 Fabric 文字', {originX: 'left', originY: 'top', left: 45, top: 215, fontSize: 22, fill: '#294333'});
    Object.assign(text, {id: 'fabric-text', name: 'Fabric 文字'});
    canvas.add(group, text); canvas.renderAll();
    canvas.on('mouse:down', () => setClicks(value => value + 1));
    const lease = inspectFabric(canvas, {label: 'Fabric 画布'});
    let zoomed = false;
    controls.current = {zoom() {zoomed = !zoomed; canvas.setViewportTransform(zoomed ? [1.2, 0, 0, 1.2, 15, 8] : [1, 0, 0, 1, 0, 0]);},
      update() {rectangle.set({fill: '#a9575b', width: 180}); rectangle.setCoords(); canvas.requestRenderAll();},
      remove() {group.remove(rectangle); canvas.requestRenderAll();}, unregister() {lease.dispose(); setRegistered(false);}};
    Reflect.set(window, '__fabricExample', {canvas, rectangle, lease});
    return () => {lease.dispose(); void canvas.dispose(); Reflect.deleteProperty(window, '__fabricExample');};
  }, []);
  return <section><h2>Fabric</h2><p>分组、旋转、重叠图形和文字。业务点击：<output data-testid="fabric-clicks">{clicks}</output></p>
    <div className="canvas-host" data-testid="fabric-host"><canvas ref={element}/></div>
    <div className="actions"><button onClick={() => controls.current?.zoom()}>缩放 Fabric</button><button onClick={() => controls.current?.update()}>修改 Fabric 属性</button><button onClick={() => controls.current?.remove()}>删除 Fabric 对象</button><button disabled={!registered} onClick={() => controls.current?.unregister()}>注销 Fabric</button></div>
  </section>;
}
function App() {
  return <><header><h1>Canvas 检查开发场</h1><p>展开页面工具，进入 React / Runtime Inspection，从来源下拉框选择画布，点准星选择对象；在结构页看层级，点相机看对象截图或透明导出。</p><p>无需服务端、DancingAI Vite 插件或联网；修改示例代码可热更新。</p></header>
    <main><KonvaExample/><FabricExample/><PixiExample/><ThreeExample/></main><DancingAI service={false}/></>;
}
createRoot(document.getElementById('root')!).render(<App/>);
