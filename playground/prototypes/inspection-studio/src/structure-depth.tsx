/** @aiPurpose Adjust descendant depth by any nonnegative integer, with a reversible all-depth shortcut. */
import {useEffect,useRef} from 'react';
import {Minus,Plus,Infinity as InfinityIcon} from 'lucide-react';
import {Tool} from './controls';
import type {StructureDepth} from './fixtures';

/** @aiPurpose Keep numeric depth continuous rather than a preset menu. @aiUsage Parent owns scope; all toggles back to the last finite depth and +/- resumes finite editing. */
export function StructureDepthControl({depth,onDepth}:{depth:StructureDepth;onDepth:(depth:StructureDepth)=>void}){
 const finite=useRef(typeof depth==='number'?depth:2);useEffect(()=>{if(typeof depth==='number')finite.current=depth;},[depth]);
 function step(amount:number){onDepth(Math.max(0,(typeof depth==='number'?depth:finite.current)+amount));}
 return <div className="structure-depth-control" role="group" aria-label="结构深度控制"><Tool label="减少结构深度" disabled={depth===0} onClick={()=>step(-1)}><Minus/></Tool><input aria-label="结构包含深度" title="从当前根向下的层数；当前根为 0" type="number" min={0} step={1} disabled={depth==='all'} value={depth==='all'?'':depth} placeholder="∞" onChange={event=>{const value=event.currentTarget.valueAsNumber;if(Number.isFinite(value))onDepth(Math.max(0,Math.trunc(value)));}}/><Tool label="增加结构深度" onClick={()=>step(1)}><Plus/></Tool><Tool label="全部结构深度" aria-pressed={depth==='all'} onClick={()=>onDepth(depth==='all'?finite.current:'all')}><InfinityIcon/></Tool></div>;
}
