/** @aiPurpose Verify that structural views do not confuse graph cycles/references with ownership trees. */
import {it,expect} from 'vitest';
import {createInspector} from '../core/inspector.js';
import {structureRows} from '../structure.js';
it('preserves shared children and terminates contains cycles while ignoring uses edges',()=>{
 const inspector=createInspector(),edges:Record<string,string[]>={a:['b','c'],b:['c'],c:['a'],d:[]};
 inspector.register({id:'graph',label:'graph',isCurrent:()=>true,list:()=>({items:Object.keys(edges).map(id=>({id,label:id,type:'Item'})),truncated:false}),read:id=>edges[id]?{id,label:id,type:'Item',revision:'1',data:{},relations:[...edges[id].map(target=>({type:'contains',target:{source:'graph',id:target}})),{type:'uses',target:{source:'graph',id:'d'}}],gaps:[]}:undefined});
 const projected=structureRows(inspector,inspector.query('graph').items);
 expect(projected.truncated).toBe(false);expect(projected.rows).toHaveLength(6);expect(projected.rows.filter(row=>row.reference)).toHaveLength(2);expect(projected.rows.find(row=>row.item.id==='d')?.depth).toBe(0);
});
