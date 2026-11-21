/** @aiPurpose Own a real Konva scene and explicitly registered experiment providers for comparative development. */
import Konva from 'konva';
import {createNativeAccess} from './core/native-access.js';
import {Character} from './character.js';
import {createObjectProvider} from './core/object-protocol.js';
import {inspectKonva} from '@dancingai/inspection/canvas';
import {createInspector} from './core/inspector.js';
import {InspectionError, type Json, type Operation} from './core/contracts.js';
import {createKonvaProvider} from './adapters/konva.js';
import {createMapProvider} from './adapters/maps.js';

/** @aiPurpose Compose existing Konva behavior with new object/provider inspection. @aiUsage Owns its demo scene only; no existing runtime or user application is changed. */
export function createDemo(container: HTMLDivElement) {
  const stage=new Konva.Stage({container,id:'stage',width:520,height:320}),layer=new Konva.Layer({id:'layer',name:'场景层'}),group=new Konva.Group({id:'game',name:'游戏场景',x:20,y:20});
  const terrain=new Konva.Rect({id:'terrain',name:'地形',width:470,height:250,fill:'#e3ebdf',cornerRadius:12});
  const hero=new Konva.Rect({id:'hero',name:'角色 · 探索者',x:90,y:100,width:70,height:56,fill:'#45694e',rotation:8,cornerRadius:8});
  const title=new Konva.Text({id:'title',name:'场景标题',x:30,y:285,text:'Konva：原适配器 → 统一对象协议',fontSize:17,fill:'#324439'});
  group.add(terrain,hero);layer.add(group,title);stage.add(layer);
  let clicks=0;hero.on('click',()=>{clicks++;});
  const legacy=inspectKonva(stage,{label:'原Konva场景'}),inspector=createInspector();
  const originalId=(businessId:string)=>legacy.scene.adapter.inventory().nodes.find(node=>node.businessId===businessId)?.id;
  const revision=()=>JSON.stringify(legacy.scene.adapter.read(originalId('hero')!)?.properties);
  const move: Operation={id:'move',label:'移动角色',effect:'write',inputSchema:{type:'object',properties:{x:{type:'number',minimum:0,maximum:380},y:{type:'number',minimum:0,maximum:180}},required:['x','y'],additionalProperties:false},
    execute(input:Json,expectedRevision:string) {
      if (!input||typeof input!=='object'||Array.isArray(input)) throw new InspectionError('INVALID','位置必须为{x,y}。');
      const position=input as Record<string,Json>;
      if (Object.keys(position).some(key=>key!=='x'&&key!=='y')||typeof position.x!=='number'||typeof position.y!=='number'||!Number.isFinite(position.x)||!Number.isFinite(position.y)||position.x<0||position.x>380||position.y<0||position.y>180) throw new InspectionError('INVALID','位置范围：x 0–380，y 0–180。');
      if (expectedRevision!==revision()) throw new InspectionError('CONFLICT','实际写入前角色已变化。');
      hero.position({x:position.x,y:position.y});layer.draw();return {x:hero.x(),y:hero.y()};
    }};
  const character=new Character(()=>({x:hero.x(),y:hero.y()}),point=>{hero.position(point);layer.draw();});
  const objectLease=inspector.register(createObjectProvider({id:'gameplay',label:'业务对象（自身协议）',roots:[character],reference:id=>inspector.reference('gameplay',id)}));
  const nativeNodes=new Map([stage,layer,group,terrain,hero,title].map(node=>[node.id(),node]));
  const provider=createKonvaProvider(legacy.scene,{id:'scene',getObject:detail=>detail.node.businessId?nativeNodes.get(detail.node.businessId):undefined,exportNode:detail=>detail.node.businessId?nativeNodes.get(detail.node.businessId):undefined,relations:detail=>detail.node.businessId==='hero'||detail.node.businessId==='terrain'?[{type:'located-in',target:{source:'maps',id:'world'}}]:[],operations:detail=>detail.node.businessId==='hero'?[move]:[]});
  let sceneLease=inspector.register(provider);
  const mapsLease=inspector.register(createMapProvider(()=>{const id=originalId('hero');return id?{source:'scene',id}:null;}));
  const native=createNativeAccess(inspector);
  return {stage,hero,terrain,legacy,inspector,native,character,originalId,get clicks(){return clicks;},
    unregister(){sceneLease.dispose();},register(){sceneLease=inspector.register(provider);},
    remove(){hero.destroy();layer.draw();},
    dispose(){native.dispose();objectLease.dispose();sceneLease.dispose();mapsLease.dispose();legacy.dispose();stage.destroy();}};
}
export type Demo=ReturnType<typeof createDemo>;
