/** One local editor, shared drafts and resource lifetime over the host's original preview port. */
import {bindAnchoredPopover, createButton, type AnchoredPopover} from '@dancingai/ui/dom';
import type {CssWorkspaceObservation, CssWorkspaceRow} from './contracts.js';
import {advancedControl, field, selectControl, valueControl} from './controls.js';
import {CssDraft, editorRows, rowTool, type EditValue, type ValueTool} from './values.js';
import {createValueSample} from './samples.js';
import {CssImages, imageControl} from './images.js';
export interface CssEditorOptions {
  root:HTMLElement;
  isCurrent():boolean;
  apply(values:readonly EditValue[]):boolean|Promise<boolean>;
}
export function createCssEditors(options:CssEditorOptions) {
  const document=options.root.ownerDocument,images=new CssImages(document),drafts=new Map<string,CssDraft>();
  let popover:AnchoredPopover|undefined,panel:HTMLElement|undefined,cleanups:Array<()=>void>=[],generation=0;
  function close() {generation++;popover?.dispose();popover=undefined;for(const cleanup of cleanups)cleanup();cleanups=[];panel?.remove();panel=undefined;}
  async function apply(draft:CssDraft):Promise<boolean> {
    if(!options.isCurrent())return false;const changes=draft.changes();if(!changes.length)return true;
    if(!await options.apply(changes))return false;images.applied(changes);draft.values.clear();return true;
  }
  function draftFor(key:string,rows:readonly CssWorkspaceRow[]) {let draft=drafts.get(key);if(!draft || rows.some(row=>draft!.rows.find(item=>item.name===row.name)?.value!==row.value)){const previous=draft;draft=new CssDraft(rows);for(const item of previous?.changes()??[])draft.set(item.property,item.value,item.priority);drafts.set(key,draft);}return draft;}
  function open(trigger:HTMLElement,row:CssWorkspaceRow,observation:CssWorkspaceObservation) {
    if(!options.isCurrent())return;close();const ticket=generation,{kind,rows}=editorRows(row,observation),key=kind==='value'?row.name:kind,draft=draftFor(key,rows);
    panel=document.createElement('section');panel.className='css-editor';panel.setAttribute('aria-label',`编辑 ${kind==='value'?row.name:kind}`);panel.dataset.cssEditor=kind;
    const heading=document.createElement('h4');heading.textContent=kind==='value'?row.name:({margin:'外边距',padding:'内边距',border:'边框',radius:'圆角',background:'背景图片'} as Record<string,string>)[kind]!;panel.append(heading);
    if(row.details?.length) {
      const provenance=document.createElement('section');provenance.className='css-editor-provenance';
      const title=document.createElement('h5');title.textContent='声明与读取依据';
      const text=document.createElement('pre');text.className='css-provenance';text.textContent=row.details.join('\n\n');provenance.append(title,text);
      // Advanced evidence stays in this explicit editor, never as expanded list content.
      cleanups.push(()=>provenance.remove());panel.append(provenance);
    }
    let linked=false;const outputs=new Map<string,HTMLElement>(),advancedInputs=new Map<string,HTMLTextAreaElement>();
    const context=()=>observation.groups.flatMap(group=>group.rows).map(item=>({...item,value:draft.values.get(item.name)?.value??item.value}));
    const preview=createValueSample(document,{...row,value:draft.get(row.name)},context,{presentation:'preview'});
    if(preview){panel.append(preview.element);cleanups.push(()=>preview.dispose());}
    let fieldCleanups:Array<()=>void>=[];
    function clearFields(){for(const cleanup of fieldCleanups)cleanup();fieldCleanups=[];outputs.clear();advancedInputs.clear();fields.replaceChildren();}
    cleanups.push(()=>{for(const cleanup of fieldCleanups)cleanup();fieldCleanups=[];});
    function change(changed:CssWorkspaceRow,next:string) {
      const affected=linked?rows.filter(item=>kind==='border'?item.name.endsWith(changed.name.slice(changed.name.lastIndexOf('-'))):true):[changed];
      for(const item of affected){
        draft.set(item.name,next);const output=outputs.get(item.name);if(output)output.textContent=next;
        const input=advancedInputs.get(item.name);if(input&&(input.getRootNode() as Document|ShadowRoot).activeElement!==input)input.value=next;
      }
      preview?.update(draft.get(row.name));
      updateCount();
    }
    if(['margin','padding','radius','border'].includes(kind)) {
      const link=document.createElement('input');link.type='checkbox';link.setAttribute('aria-label','联动');link.addEventListener('change',()=>{linked=link.checked;});
      const label=document.createElement('label');label.className='css-editor-link';label.append(link,kind==='radius'?'联动四角':'联动四边');panel.append(label);
    }
    const fields=document.createElement('div');fields.className=`css-editor-grid css-editor-${kind}`;
    function addRow(item:CssWorkspaceRow,customTool?:ValueTool) {
      const cell=document.createElement('section');cell.className='css-editor-cell';cell.dataset.cssProperty=item.name;
      const label=document.createElement('h5');label.textContent=item.name;const shown=document.createElement('code');shown.className='css-draft-value';shown.textContent=draft.get(item.name);outputs.set(item.name,shown);cell.append(label,shown);
      const tool=customTool??rowTool(item),changed=(next:string)=>change(item,next);
      const toolSlot=document.createElement('div');cell.append(toolSlot);let projectionRevision=0,releaseTool:(()=>void)|undefined;
      function project(next:string) {
        const revision=++projectionRevision;releaseTool?.();releaseTool=undefined;toolSlot.replaceChildren();
        if(item.name==='background-image'||tool.kind==='image') {
          const image=imageControl(document,next,images,()=>options.isCurrent()&&generation===ticket,changed);toolSlot.append(image.element);releaseTool=()=>image.dispose();
        } else if(tool.kind==='color') {
          toolSlot.textContent='正在读取颜色控件…';
          void import('./colors.js').then(({colorControl})=>{if(revision===projectionRevision&&generation===ticket&&options.isCurrent()){const callbacks:Array<()=>void>=[];toolSlot.replaceChildren(colorControl(document,item.name,next,changed,!!tool.replacement,cleanup=>callbacks.push(cleanup)));releaseTool=()=>{for(const cleanup of callbacks)cleanup();};popover?.refresh();}}).catch(()=>{if(generation===ticket)toolSlot.textContent='颜色控件不可用 · 请使用原值';});
        } else {const callbacks:Array<()=>void>=[];toolSlot.append(valueControl(document,item,next,changed,tool,cleanup=>callbacks.push(cleanup),context));releaseTool=()=>{for(const cleanup of callbacks)cleanup();};}
      }
      project(draft.get(item.name));fieldCleanups.push(()=>{projectionRevision++;releaseTool?.();});
      const advanced=advancedControl(document,{...item,priority:draft.values.get(item.name)?.priority??item.priority??''},draft.get(item.name),next=>{changed(next);project(next);},next=>{draft.set(item.name,draft.get(item.name),next);updateCount();});
      advancedInputs.set(item.name,advanced.querySelector('textarea')!);cell.append(advanced);fields.append(cell);
    }
    if(kind==='border') {
      const sides=['top','right','bottom','left'];let side=/^border-(top|right|bottom|left)-/.exec(row.name)?.[1]??'top';
      const choice=selectControl(document,'边框边',sides,side,next=>{side=next;renderSide();});panel.append(field(document,'边',choice));
      function renderSide(){clearFields();for(const item of rows.filter(item=>item.name.startsWith(`border-${side}-`)))addRow(item);popover?.refresh();}renderSide();
    }else for(const item of rows)addRow(item,item.name==='background-size'?{kind:'enum',options:['auto','cover','contain']}:undefined);
    if(row.name.startsWith('--')&&rowTool(row).kind==='raw') {
      const choose=selectControl(document,'变量工具类型',['raw','length','number','color','image'],'raw',next=>{clearFields();addRow(row,next==='length'?{kind:'length',units:['px','%','em','rem'],step:.1,replacement:true}:{kind:next as 'raw'|'number'|'color'|'image',replacement:true});popover?.refresh();});panel.append(field(document,'变量工具类型',choose));
    }
    panel.append(fields);
    const count=document.createElement('span');count.className='css-editor-count';count.setAttribute('aria-live','polite');
    function updateCount(){count.textContent=draft.changes().length?`${draft.changes().length} 项草稿`:'';}
    const actions=document.createElement('footer');actions.className='css-editor-actions';
    const cancel=createButton(document,{label:'取消',onClick:()=>{images.discardValues(draft.changes());drafts.delete(key);close();}});
    const save=createButton(document,{label:'应用',variant:'primary',onClick:async()=>{if(save.disabled)return;save.disabled=true;try{if(await apply(draft)&&generation===ticket)close();}finally{save.disabled=false;}}});
    actions.append(count,cancel,save);panel.append(actions);options.root.append(panel);updateCount();
    popover=bindAnchoredPopover(trigger,panel,{placement:'bottom-end',onOpenChange:open=>{if(!open)queueMicrotask(()=>{if(generation===ticket)close();});}});popover.open();
  }
  return {open,close,
    /** Call after original compare-restore, before replacing the target. */
    clear(preserved:readonly string[]=[]){close();drafts.clear();images.release(preserved);},
    dispose(preserved:readonly string[]=[]){close();drafts.clear();images.release(preserved);},
  };
}
