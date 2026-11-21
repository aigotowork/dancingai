import {expect,it} from 'vitest';
import {createObjectInspection,createNativeObjectAccess} from '@dancingai/inspection/objects';
import {createObjectWorkspaceAdapter} from '../src/context-workspace/objects/adapter.js';
import {readObjectStructure,objectStructureMaterial} from '../src/context-workspace/objects/structure.js';
import {JSDOM} from 'jsdom';

it('projects only contains into the same depth used by outlines and material, keeping other relations out',()=>{
  const dom=new JSDOM('<main/>',{url:'http://localhost/'}),inspection=createObjectInspection();
  inspection.register({id:'scene',label:'Scene',isCurrent:()=>true,list:()=>({items:['a','b','c','map'].map(id=>({id,label:id,type:'Node'})),truncated:false}),inspect:id=>({id,label:id,type:'Node',data:null,gaps:[],relations:id==='a'?[{type:'contains',target:{source:'scene',id:'b'}},{type:'uses',target:{source:'scene',id:'map'}}]:id==='b'?[{type:'contains',target:{source:'scene',id:'c'}}]:[]})});
  Reflect.set(dom.window,'dancingai',{inspection:{...inspection,objects:createNativeObjectAccess(inspection)}});
  const adapter=createObjectWorkspaceAdapter(dom.window.document),handle=adapter.reference('scene','a');
  for(const depth of [0,1,2,null]) {
    const range={depth,scene:false},observed=readObjectStructure(adapter,handle,range).structure;
    expect(observed.nodes.map(node=>node.id)).toEqual(depth===0?['a']:depth===1?['a','b']:['a','b','c']);
    expect(objectStructureMaterial(adapter,handle,range,observed).structure).toBe(observed);
  }
  expect(readObjectStructure(adapter,handle,{depth:0,scene:true}).structure.nodes.map(node=>node.id)).toEqual(['a','map']);
  adapter.dispose();inspection.dispose();dom.window.close();
});
