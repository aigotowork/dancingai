/** @aiPurpose Paint a supplied structural scope with exterior names without owning discovery or selection. */
import type {InspectionStructure} from '@dancingai/inspection-contracts/context';
import {createBoundaryLabels} from './boundary-labels.js';
import {explorationLayout} from './presentation.js';
import {INSPECTION_LAYERS} from '../browser/presentation.js';
import {installStyles} from '@dancingai/ui/styles';

/** @aiPurpose Borrow a measured structure for one host-owned presentation lifetime. @aiUsage Update only with current provider facts; dispose removes this layer and its listeners, never another highlight. */
export function createStructurePreview(options:{document:Document;select(id:string):void;obstacles?():readonly {x:number;y:number;width:number;height:number}[]}){
 const {document}=options,host=document.createElement('div');host.dataset.dancingaiComponentOverview='true';host.style.cssText=`all:initial;position:fixed;inset:0;z-index:${INSPECTION_LAYERS.structure};pointer-events:none`;
 const shadow=host.attachShadow({mode:'open'}),style=document.createElement('style'),layer=document.createElement('div');style.textContent=explorationLayout+'\n.exploration-label-actions,.exploration-boundary [role=tooltip]{display:none!important}.exploration-boundary .exploration-label{font-size:10px;min-height:20px;padding:2px 5px}';shadow.append(style,layer);document.documentElement.append(host);const lease=installStyles(shadow);
 const boundaries=createBoundaryLabels({document,layer,noun:'组件',componentIds:true,focus:options.select,selectOnClick:true,preview:()=>{},less:()=>{},more:()=>{},canReduceDepth:()=>false,...(options.obstacles?{obstacles:options.obstacles}:{}),iconButton(label,_icon,action){const button=document.createElement('button');button.type='button';button.title=label;button.onclick=action;return button;}});
 let disposed=false;
 return {update(structure:InspectionStructure,labels:boolean,selectedId?:string){if(disposed)return;const view=document.defaultView!,nodes=structure.nodes.filter(node=>node.box&&node.box.width>0&&node.box.height>0&&node.box.x<view.innerWidth&&node.box.y<view.innerHeight&&node.box.x+node.box.width>0&&node.box.y+node.box.height>0).slice(0,200),byId=new Map(structure.nodes.map(node=>[node.id,node]));return boundaries.update(nodes.map(node=>{let depth=0,parent=node.parentId;const seen=new Set([node.id]);while(parent&&byId.has(parent)&&!seen.has(parent)){seen.add(parent);depth++;parent=byId.get(parent)!.parentId;}return {component:{id:node.id,label:node.label,shortLabel:`${depth} · ${node.label}`,semantic:node.semantic??true,...(node.parentId?{parentId:node.parentId}:{}),...(node.source?{source:node.source}:{})},box:node.box!};}),{allLabels:labels,...(selectedId?{selectedId}:{}),hostSelection:false});},dispose(){if(disposed)return;disposed=true;boundaries.dispose();lease.release();host.remove();}};
}
