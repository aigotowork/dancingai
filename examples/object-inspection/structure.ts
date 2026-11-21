/** @aiPurpose Project only explicit contains edges into bounded navigable rows, preserving cycles and shared references. */
import type {ObjectRef,Summary} from './core/contracts.js';
import type {Inspector} from './core/inspector.js';
type Item=Summary&{readonly ref:ObjectRef};
export interface StructureRow {item:Item;depth:number;reference:boolean;}
/** @aiPurpose Derive a local structure view, not a global relation tree. @aiUsage Operates on loaded objects only; reference rows end repeats and output has a fixed budget. */
export function structureRows(inspector:Inspector,items:readonly Item[]):{rows:StructureRow[];truncated:boolean}{
 const byId=new Map(items.map(item=>[item.id,item])),children=new Map<string,Item[]>(),targets=new Set<string>();
 for(const item of items){try{const links=inspector.read(item.ref).relations.filter(link=>link.type==='contains'&&link.target?.source===item.ref.source&&link.target.generation===item.ref.generation);const values=links.map(link=>byId.get(link.target!.id)).filter((value):value is Item=>!!value);children.set(item.id,values);for(const child of values)targets.add(child.id);}catch{}}
 const visited=new Set<string>(),rows:StructureRow[]=[];let truncated=false;
 function visit(item:Item,depth:number){if(rows.length>=400||depth>32){truncated=true;return;}const reference=visited.has(item.id);rows.push({item,depth,reference});if(reference)return;visited.add(item.id);for(const child of children.get(item.id)??[])visit(child,depth+1);}
 for(const item of items)if(!targets.has(item.id))visit(item,0);
 for(const item of items)if(!visited.has(item.id))visit(item,0);
 return {rows,truncated};
}
