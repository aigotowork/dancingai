import {usePageIds} from '../automation.js';
import {ObjectInspectionPanel,type ObjectPanelActions} from '../context-workspace/objects/panel.js';
import {useLayoutEffect, useMemo, useState, type ReactNode} from 'react';
import type {ObjectWorkspaceAdapter} from '../context-workspace/objects/adapter.js';
import type {CanvasScene} from '@dancingai/inspection/browser';
import {pickCanvas} from './picker.js';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';

export interface CanvasObjectSource {
  id:string;label:string;document:Document;
  createWorkspace():ObjectWorkspaceAdapter;
  pick?(selected:(id:string)=>void,cancel:()=>void):{dispose():void};
}
export function CanvasPanel({scene,add,...options}:{onPicking?(active:boolean):void;onStudioActions?(actions:ObjectPanelActions|undefined):void;scene:CanvasScene;active:boolean;open:boolean;compact:boolean;add(scene:CanvasScene,id:string):Promise<void>;addImage(image:PromptResourceInput):Promise<void>;onBeforePick():void}) {
  const document=scene.adapter.element.ownerDocument;
  return <ObjectInspectionPanel automationArea="canvas" document={document} active={options.active&&options.open} sourceFilter={scene.id} onPicking={options.onPicking} onStudioActions={options.onStudioActions}
    pick={(selected,cancel)=>{options.onBeforePick();return pickCanvas(scene,selected,cancel);}}
    onAddResource={async resource=>{await options.addImage(resource);return true;}}/>;
}
export function CanvasObjectPanel({source,active,open,addImage,onBeforePick,onStudioActions,onPicking}:{source:CanvasObjectSource;active:boolean;open:boolean;compact:boolean;addImage(image:PromptResourceInput):Promise<void>;onBeforePick():void;onPicking?(active:boolean):void;onStudioActions?(actions:ObjectPanelActions|undefined):void}) {
  const workspace=useMemo(()=>source.createWorkspace(),[source]);
  return <ObjectInspectionPanel automationArea="canvas" document={source.document} workspace={workspace} active={active&&open} sourceFilter={source.id} onPicking={onPicking} onStudioActions={onStudioActions}
    {...(source.pick?{pick:(selected:(id:string)=>void,cancel:()=>void)=>{onBeforePick();return source.pick!(selected,cancel);}}:{})}
    onAddResource={async resource=>{await addImage(resource);return true;}}/>;
}

/** Keep all sources in the original Runtime workspace, retaining the original React panel. */
export function CanvasRuntime({scenes, remoteSources = [], renderOriginal, ...options}: {onPicking?(active:boolean):void;onStudioActions?(actions:ObjectPanelActions|undefined):void;scenes: readonly CanvasScene[]; remoteSources?:readonly CanvasObjectSource[]; renderOriginal?: (active: boolean) => ReactNode; document: Document; active: boolean; open: boolean; compact: boolean; add(scene: CanvasScene, id: string): Promise<void>; addImage(image: PromptResourceInput): Promise<void>; onBeforePick(): void}) {
  const ids = usePageIds();
  const [selected, setSelected] = useState<string>();
  const available = selected === '' ? !!renderOriginal : selected !== undefined &&
    (scenes.some(scene=>scene.id===selected) || remoteSources.some(source=>source.id===selected));
  const selectedId = available ? selected : remoteSources[0]?.id ?? (renderOriginal ? '' : scenes[0]?.id);
  // Late discovery of another source must not unmount an open object reader.
  useLayoutEffect(() => {if (options.open && selected !== selectedId) setSelected(selectedId);}, [options.open, selected, selectedId]);
  const remote = remoteSources.find(item=>item.id===selectedId);
  const scene = scenes.find(item=>item.id===selectedId);
  return <>
    {scenes.length + remoteSources.length + (renderOriginal ? 1 : 0) > 1 && !options.compact && <select {...ids('runtime-source')} className="dv-object-source" aria-label="检查数据来源" value={scene?.id??remote?.id??''} onChange={event=>setSelected(event.currentTarget.value)}>
      {renderOriginal && <option value="">React</option>}
      {remoteSources.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
      {scenes.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
    </select>}
    <div hidden={!!scene||!!remote} className="dv-studio-content-mount hui-tool-mount">{renderOriginal?.(options.active && !scene && !remote)}</div>
    {remote && <CanvasObjectPanel key={remote.id} source={remote} {...options}/>}
    {scene && <CanvasPanel key={scene.id} scene={scene} {...options}/>}
  </>;
}
