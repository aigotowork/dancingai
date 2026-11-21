/** @aiPurpose Exercise the production Studio layout and composer with explicit long-value samples and no service writes. */
import {useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Surface,Button,type Theme} from '@dancingai/ui';
import {installStyles} from '@dancingai/ui/styles';
import {TwoPanelLayout,ToolPanel,twoPanelStyles} from '../../src/v2/layouts/studio-layout.js';
import {InspectionStudioPanel} from '../../src/context-workspace/studio-panel.js';
import {createMemoryIdeaStore} from '../../src/feedback-ui/ideas/index.js';
import {ContextComposerPanel} from '../../src/context-workspace/composer.js';
import type {ContextComposer,ContextComposerPersistence} from '../../src/feedback-ui/context-composer/contracts.js';
import type {InspectionProvider,ContextSnapshot} from '@dancingai/inspection-contracts/context';

const sample:ContextSnapshot={kind:'component',page:{url:location.href,title:'Studio responsive fixture'},capturedAt:new Date().toISOString(),gaps:[],component:{id:'long-value',displayName:'UI.FeedbackEvidence',source:{file:'workbench/src/product/application/'+('long-path/'.repeat(14))+'feedback.tsx',line:32}},props:{description:'长状态值 '.repeat(200)},state:{status:'found',snapshot:{hooks:[{name:'narrow',value:false},{index:1,value:{deps:[],next:{description:'长状态数据'.repeat(1000)}}}]}}} as ContextSnapshot;
const provider={kind:'runtime',scopeId:'responsive-fixture',isCurrent:()=>true,readStructure:async()=>({kind:'runtime',basis:'runtime',nodes:[{id:'long-value',label:'UI.FeedbackEvidence'}],gaps:[],truncated:false})} as unknown as InspectionProvider;
let draft={body:'',references:[],nextId:1,revision:0};
const persistence:ContextComposerPersistence={async request(message){if(message.operation==='write-draft')draft={...message.content,revision:draft.revision+1} as typeof draft;return {ok:true,draft};}};
let composer:ContextComposer|undefined;
function Composer() {
 const current=useRef<ContextComposer|null>(null),[ideas]=useState(createMemoryIdeaStore);
 return <ContextComposerPanel document={document} subject active composer={current} persistence={persistence} ideas={ideas} onMounted={value=>{composer=value??undefined;}} onBrowse={()=>{}} onClose={()=>{}} submission={{history:{async list(){return {items:[{id:'sample',title:'示例：按钮在窄面板中被裁切',preview:'希望缩窄后仍能使用全部操作。',createdAt:'2026-11-17T00:00:00Z'}],complete:true};},async read(){return {text:'示例反馈：按钮在窄面板中被裁切。\n\n这是独立预览的样本内容。'};}},async submit(){return {state:'failed',message:'独立预览不提交反馈。'};}}}/>;
}
function Scene() {
 const [selected,setSelected]=useState<string>(),[theme,setTheme]=useState<Theme>('light');
 return <Surface variant="studio" density="compact" theme={theme}>
  <nav className="fixture-controls"><Button onClick={()=>setSelected('long-value')}>选择长状态组件</Button><Button onClick={()=>setSelected(undefined)}>取消选择</Button><Button onClick={()=>setTheme(theme==='light'?'dark':'light')}>切换主题</Button></nav>
  <TwoPanelLayout subject={false} launcher={null} foreground="runtime" inspectionSurface="runtime" feedback={<ToolPanel surface="feedback" name="反馈" document={document} subject={false} open onClose={()=>{}}><Composer/></ToolPanel>} inspection={<ToolPanel surface="runtime" name="组件检查" document={document} subject={false} open onClose={()=>{}}><div className="dv-studio-content-mount hui-tool-mount"><InspectionStudioPanel document={document} provider={provider} nodeId={selected} active onSelect={setSelected} readSnapshot={async()=>sample} onAddLocal={async()=>true} onAddRetained={()=>{}}/></div></ToolPanel>}/>
 </Surface>;
}
const host=document.createElement('div');document.body.append(host);const shadow=host.attachShadow({mode:'open'});installStyles(shadow);
const style=document.createElement('style');style.textContent=twoPanelStyles+'.fixture-controls{display:flex;flex-wrap:wrap;gap:var(--hui-space-small);padding:var(--hui-space-small)}';shadow.append(style);
const mount=document.createElement('div');shadow.append(mount);createRoot(mount).render(<Scene/>);
Object.assign(window,{studioFixture:{shadow,get composer(){return composer;},sample}});
