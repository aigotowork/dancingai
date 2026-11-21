/** Isolated real-engine consumer of the formal core; no feedback service or UI integration. */
import React, {createRef, forwardRef, useImperativeHandle} from 'react';
import {createRoot} from 'react-dom/client';
import Konva from 'konva';
import {Canvas, Rect} from 'fabric';
import {Application, Graphics} from 'pixi.js';
import {Scene, PerspectiveCamera, WebGLRenderer, Mesh, BoxGeometry, MeshBasicMaterial, Raycaster} from 'three';
import {inspectKonva, inspectFabric, inspectPixi, inspectThree} from '@dancingai/inspection/canvas';
import {createNativeObjectProvider} from '@dancingai/inspection/objects';
import {acquireDocumentObjectInspection} from '@dancingai/inspection/objects/browser';
import {installDebugTools} from '@dancingai/inspection/client';

const first=acquireDocumentObjectInspection(document),second=acquireDocumentObjectInspection(document);
const stage=new Konva.Stage({container:document.getElementById('konva') as HTMLDivElement,width:240,height:150}),layer=new Konva.Layer(),konva=new Konva.Rect({name:'Native Konva',x:10,y:10,width:40,height:30,fill:'red'});layer.add(konva);stage.add(layer);const kl=inspectKonva(stage);
const fabricCanvas=new Canvas(document.getElementById('fabric') as HTMLCanvasElement,{width:240,height:150}),fabric=new Rect({left:10,top:10,width:40,height:30,fill:'blue'});fabricCanvas.add(fabric);const fl=inspectFabric(fabricCanvas);
const pixiApp=new Application();await pixiApp.init({width:240,height:150,preference:'webgl'});document.body.append(pixiApp.canvas);const pixi=new Graphics({label:'Native Pixi'}).rect(0,0,40,30).fill('green');pixiApp.stage.addChild(pixi);pixiApp.render();const pl=inspectPixi(pixiApp);
const scene=new Scene(),camera=new PerspectiveCamera(45,240/150,.1,100),renderer=new WebGLRenderer();camera.position.z=6;renderer.setSize(240,150);document.body.append(renderer.domElement);const three=new Mesh(new BoxGeometry(1,1,1),new MeshBasicMaterial({color:'purple'}));three.name='Native Three';scene.add(three);renderer.render(scene,camera);const tl=inspectThree({scene,camera,renderer,raycaster:new Raycaster()});
class Counter extends React.Component {count=0;increment(){return ++this.count;}render(){return <button>Class counter</button>;}}
const counterRef=createRef<Counter>(),imperativeRef=createRef<{ping():string}>();
const Imperative=forwardRef<{ping():string}>(function Imperative(_,ref){useImperativeHandle(ref,()=>({ping:()=> 'pong'}));return <span>Imperative component</span>;});
function Plain(){return <p>Plain function</p>;}
const root=createRoot(document.getElementById('react-root')!);root.render(<><Counter ref={counterRef}/><Imperative ref={imperativeRef}/><Plain/></>);
const inventory={potion:{quantity:3,use(){return --this.quantity;}},getItem(){return this.potion;}},character={getInventory(){return inventory;}};
const custom=first.inspection.register(createNativeObjectProvider({id:'gameplay',label:'Game',objects:[{id:'hero',label:'Hero',type:'Character',object:character}]}));
const apiStore={value:1,increment(){return ++this.value;}};
const runtime=installDebugTools({appName:'formal-object-test',serverUrl:'ws://127.0.0.1:1',definitionSource:{getSnapshot:()=>({generation:1,definitions:[]}),subscribe:()=>()=>{}},adapterContext:{publicApis:[{id:'store',kind:'custom-store',handle:apiStore}]}});
Reflect.set(window,'formal',{first,second,stage,konva,fabric,fabricCanvas,pixi,pixiApp,three,scene,renderer,leases:[kl,fl,pl,tl],custom,character,inventory,counterRef,imperativeRef,runtime,apiStore});
