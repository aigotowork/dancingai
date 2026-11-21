import { useRef, useState } from 'react';
import type { SceneProps } from '@longwork/uiux';
import { WorkspaceLayout, SubjectLayout, ResponsiveDisclosure, ChoiceGroup, NumberStepper, TreeRow, Popover, Preview, DetailDisclosure, CodeBlock, Button, Surface, ToolPanelLayout, ValueSummaryList, Textarea, Dialog } from './product.web';
function EmptySlots({ args, updateArgs }: SceneProps) {
  const [open, setOpen] = useState(false);
  const editing = args.editing !== false;
  const slot = (name: string) => editing ? <div className="product-slot" aria-hidden="true">{name} · 编辑边界</div> : null;
  return <div className="product-empty-layout"><WorkspaceLayout queueLabel="集合区域" detailLabel="主体区域" queue={slot('Queue')} evidence={editing ? slot('Evidence') : undefined} evidenceOpen={open} onEvidenceOpenChange={setOpen}
    toolbar={<Button aria-pressed={editing} onClick={() => updateArgs?.({ editing: !editing })}>显示布局边界</Button>}><SubjectLayout header={slot('Object header')} editor={slot('Fixed editor')}>{slot('Scrolling subject')}</SubjectLayout></WorkspaceLayout></div>;
}
export const scenes = { empty: EmptySlots, toolPanel: ToolPanelScene, continuity: ContinuityScene };

/** @aiPurpose Demonstrate shared tool containment with selection, long values and retained draft input. @aiUsage Uses the same public Layout and values component as the Page Inspector; all displayed observations are scene fixtures. */
function ToolPanelScene() {
  const [selected,setSelected]=useState(false),[detail,setDetail]=useState(''),[dark,setDark]=useState(false);
  const items=selected?[{name:'narrow',summary:'false',actionLabel:'查看 narrow 详情',kind:'boolean' as const},{name:'槽位 2',summary:JSON.stringify({deps:[],description:'长状态数据 '.repeat(300)}),actionLabel:'查看状态详情',kind:'other' as const}]:[];
  return <Surface variant="studio" theme={dark?'dark':'light'} density="compact" className="product-tool-scene">
    <div className="product-tool-scene-controls"><Button onClick={()=>setSelected(!selected)}>{selected?'取消选择':'选择长状态组件'}</Button><Button onClick={()=>setDark(!dark)}>切换主题</Button></div>
    <div className="product-tool-scene-panel"><ToolPanelLayout heading={<header className="product-tool-scene-heading">Inspector <small>Runtime</small></header>} actions={<><Button variant="quiet" onClick={()=>setDetail('复制只演示本地操作')}>复制</Button><small>概览</small><Button onClick={()=>setDetail('加入只演示本地操作')}>加入</Button></>}>
      <div className="product-tool-scene-reader">{selected?<ValueSummaryList items={items} variant="compact" onSelect={item=>setDetail(item.summary)}/>:<p>选择检查对象</p>}<Textarea aria-label="场景草稿" placeholder="记录反馈…"/></div>
    </ToolPanelLayout></div>
    <Dialog floating open={!!detail} onOpenChange={open=>{if(!open)setDetail('');}} title="值详情"><pre className="product-tool-scene-detail">{detail}</pre></Dialog>
  </Surface>;
}

function ContinuityScene() {
 const [open,setOpen]=useState(false),[side,setSide]=useState('image'),[depth,setDepth]=useState(2),trigger=useRef<HTMLButtonElement>(null);
 return <div className="product-continuity-scene"><div className="hui-actions"><Button onClick={()=>setOpen(true)}>打开资料</Button><Button ref={trigger}>阅读操作</Button><Popover triggerRef={trigger} label="阅读操作" role="menu"><Button role="menuitem" onClick={()=>setSide('source')}>阅读源码侧面</Button></Popover><Preview content={<><strong>原材料</strong><span>完整身份与采集事实</span></>}><Button>资料预览</Button></Preview></div>
 <ChoiceGroup label="材料侧面" value={side} onValueChange={setSide} choices={[{value:'image',label:'图像'},{value:'source',label:'源码'},{value:'missing',label:'未提供',disabled:true}]}/><NumberStepper label="结构深度" min={0} max={12} value={depth} onValueChange={setDepth}/><TreeRow label="长组件名称，完整内容可在资料内阅读" level={depth} selected/>
 <ResponsiveDisclosure title="原材料" open={open} onOpenChange={setOpen} breakpoint="--hui-list-detail-breakpoint"><Textarea aria-label="阅读笔记草稿" placeholder="缩窄、展开、切换主题后仍保留…"/><CodeBlock label={side==='source'?'源码':'材料事实'} value={'原始资料内容 '.repeat(100)}/></ResponsiveDisclosure>
 <DetailDisclosure label="完整值"><CodeBlock label="原值" value={'完整值 '.repeat(200)}/></DetailDisclosure></div>;
}
