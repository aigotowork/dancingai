/** Real scene instances shared by the application and public Canvas adapters. */
import {useEffect, useRef, useState} from 'react';
import Konva from 'konva';
import {Canvas, Rect} from 'fabric';
import {Application, Graphics, Rectangle} from 'pixi.js';
import {Scene, PerspectiveCamera, WebGLRenderer, Mesh, BoxGeometry, MeshBasicMaterial, Raycaster} from 'three';
import {inspectKonva, inspectFabric, inspectPixi, inspectThree} from '@dancingai/inspection/canvas';
export function CanvasProbes() {
  const konvaRoot = useRef<HTMLDivElement>(null), fabricRoot = useRef<HTMLCanvasElement>(null);
  const pixiRoot = useRef<HTMLDivElement>(null), threeRoot = useRef<HTMLDivElement>(null);
  const controls = useRef<{remove():void; unregister():void} | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    const stage = new Konva.Stage({container:konvaRoot.current!,width:240,height:140}), layer = new Konva.Layer(), red = new Konva.Rect({x:20,y:20,width:80,height:50,fill:'red',name:'Canvas rectangle'});
    stage.add(layer); layer.add(red); layer.draw();
    const canvas = new Canvas(fabricRoot.current!,{width:240,height:140}), blue = new Rect({left:30,top:20,width:70,height:50,fill:'blue'}); canvas.add(blue); canvas.renderAll();
    const scene = new Scene(), camera = new PerspectiveCamera(45,240/140,.1,100), renderer = new WebGLRenderer();
    camera.position.z=4;renderer.setSize(240,140);renderer.setClearColor('#ffffff');threeRoot.current!.append(renderer.domElement);
    const geometry = new BoxGeometry(1.4,1.1,.4), material = new MeshBasicMaterial({color:'#385d9c'}), mesh = new Mesh(geometry,material);
    mesh.name='Canvas rectangle';scene.add(mesh);renderer.render(scene,camera);
    const leases = [inspectKonva(stage,{label:'Agent Konva'}),inspectFabric(canvas,{label:'Agent Fabric'}),inspectThree({scene,camera,renderer,raycaster:new Raycaster()},{label:'Agent Three'})];
    const app = new Application();let active=true,pixiReady=false,graphic: Graphics | undefined;
    void (async()=>{
      await app.init({width:240,height:140,background:'#ffffff',preference:'webgl',resolution:1});
      if(!active){app.destroy(true,{children:true});return;}
      pixiRoot.current!.append(app.canvas);
      graphic=new Graphics({label:'Canvas rectangle'}).rect(0,0,80,50).fill('#8c4da7');graphic.position.set(20,20);graphic.eventMode='static';graphic.hitArea=new Rectangle(0,0,80,50);
      app.stage.addChild(graphic);app.render();leases.push(inspectPixi(app,{label:'Agent Pixi'}));pixiReady=true;
    })().catch(cause=>{if(active)setError(String(cause));});
    controls.current = {remove(){red.destroy();layer.draw();canvas.remove(blue);canvas.renderAll();mesh.removeFromParent();renderer.render(scene,camera);graphic?.removeFromParent();if(pixiReady)app.render();},unregister(){for(const lease of leases)lease.dispose();}};
    return () => {active=false;controls.current?.unregister();stage.destroy();void canvas.dispose();if(pixiReady)app.destroy(true,{children:true});renderer.dispose();renderer.domElement.remove();geometry.dispose();material.dispose();};
  },[]);
  return <section aria-label="Canvas probes"><h2>Canvas objects</h2><div ref={konvaRoot}/><canvas ref={fabricRoot}/><div ref={pixiRoot}/><div ref={threeRoot}/>{error&&<p role="alert">{error}</p>}<button onClick={()=>controls.current?.remove()}>Remove Canvas objects</button><button onClick={()=>controls.current?.unregister()}>Unregister Canvas scenes</button></section>;
}
