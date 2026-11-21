/** @aiPurpose Protect a selected same-file React leaf from semantic inventory filtering. */
import {expect,it,vi} from 'vitest';
import {createRuntimeInspectionProvider} from '../src/context-workspace/provider.js';
import type {PageV2Scope} from '../src/v2/contracts.js';
it('retains the selected same-source leaf while continuing to filter unrelated technical wrappers',async()=>{
 const record=(id:string,parentId?:string)=>({id,displayName:id,useSiteId:`dus_${'a'.repeat(32)}`,flags:{},lastSeenAt:1,childCount:parentId?0:2,source:{file:'frame-regions.tsx',line:1},...(parentId?{parentId}:{})});
 const request=vi.fn(async()=>({kind:'inventory',components:[record('Sidebar'),record('NavigationItem','Sidebar'),record('Wrapper','Sidebar')],boxes:[],truncated:false}));
 const scope={key:'scope',session:{id:'session'},transport:{request},isCurrent:()=>true} as unknown as PageV2Scope;
 const provider=createRuntimeInspectionProvider(scope,document);
 const graph=await provider.readStructure({depth:2000,technical:false,selectedId:'NavigationItem'});
 expect(request.mock.calls[0]?.[0]).toMatchObject({params:{kind:'inventory',technical:true}});
 expect(graph.nodes.map(node=>node.id)).toEqual(['Sidebar','NavigationItem']);
 expect(graph.nodes[1]).toMatchObject({parentId:'Sidebar',semantic:true});
});
