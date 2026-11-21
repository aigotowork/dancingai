/** @aiPurpose Exercise public directory/reader and fact/capability compositions with explicit local fixtures. */
import { useRef, useState } from 'react';
import type { SceneProps } from '@longwork/uiux';
import { Image, Layers, Braces, FileCode2, Camera, List, Search, ArrowLeft, ArrowUpRight, Box } from 'lucide-react';
import { Button, Badge, Empty, Notice, ObjectHeader, CollectionToolbar, ListDetail, TaskPage, Panel, PanelBody, PanelGrid, CollectionRow, ReaderSurface, CodeBlock, MediaFrame, Tabs, TabsList, TabsTrigger, TabsContent, SearchField, Fact, Field, Input, RelationLink, StatusIndicator } from './product.web';
import {ContextBrowser} from '../../../workbench/src/service-feedback/ContextBrowser';
import {createContextMock} from '../../../workbench/src/service-feedback/contexts/context-mock';
import type {ContextBrowserInitialView} from '../../../workbench/src/service-feedback/contexts/context-view.contract';
import {serviceLocation,type ServiceLocation} from '../../../workbench/src/service-feedback/navigation';
import '../../../workbench/src/experience/experience.css';
import '../../../workbench/src/service-feedback/service.css';
import '../../../workbench/src/service-feedback/product.css';
const readerFixture = new URL('./assets/reader-fixture.png', import.meta.url).href;
const items = [
  { id: 'fixture/filter-toolbar', title: '筛选工具栏', target: 'FilterToolbar · 窄屏筛选', count: 3 },
  { id: 'fixture/article-reader', title: '长标题阅读面板与只读来源的完整原始标识', target: 'ArticleReader · 标题与返回路径', count: 2 },
  { id: 'fixture/empty', title: '缺失侧面材料', target: 'UnavailableTarget · 未提供材料', count: 0 },
];
const lanes = [ ['visual', '视觉', Image], ['structure', '结构', Layers], ['state', '状态', Braces], ['source', '源码', FileCode2], ['snapshot', '快照', Camera], ['summary', '摘要', List] ] as const;
/** @aiPurpose Demonstrate directory return, six retained tabs, actual supplied image and unavailable lanes.
 * @aiUsage Local fixtures only; neither this scene nor its events calls product services. */
function Materials({ emit }: SceneProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(items[0]!.id);
  const [activePane, setActivePane] = useState<'list' | 'detail'>('detail');
  const [lane, setLane] = useState('visual');
  const [notes, setNotes] = useState('仅用于验证节点连续的本地观察备注');
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef(new Map<string, HTMLAnchorElement>());
  const item = items.find(entry => entry.id === selected)!;
  const visible = items.filter(entry => `${entry.title} ${entry.id}`.includes(query));
  const openDirectory = () => {
    setActivePane('list');
    requestAnimationFrame(() => rows.current.get(selected)?.focus());
    emit('directory', { selected });
  };
  const select = (id: string) => {
    setSelected(id); setActivePane('detail');
    requestAnimationFrame(() => heading.current?.focus());
    emit('select', { id });
  };
  return <div className="product-catalogue" data-fixture="presentation-only"><TaskPage heading={<ObjectHeader headingLevel={1} eyebrow="WORKSPACE / MATERIALS" title="现场材料" status={<Badge>组件场景夹具</Badge>} actions={<Button onClick={openDirectory}><List />材料目录</Button>} />}>
    <ListDetail variant="panels" activePane={activePane} listLabel="材料目录" detailLabel="材料阅读区"
      list={<Panel fit="container" title="材料目录" meta={`${visible.length} 项`}>
        <CollectionToolbar><SearchField label="搜索材料目录" placeholder="搜索标题或标识" value={query} onValueChange={setQuery} icon={<Search />} /></CollectionToolbar>
        <div className="product-directory-rows">{visible.map(entry => <CollectionRow key={entry.id} ref={node => { if (node instanceof HTMLAnchorElement) rows.current.set(entry.id, node); else rows.current.delete(entry.id); }} href={`#${entry.id}`} title={entry.title} description={entry.target} meta={entry.id} leading={<Layers />} selected={selected === entry.id} trailing={<><span>{entry.count}</span><span>侧面</span></>} onClick={event => { event.preventDefault(); select(entry.id); }} />)}
          {!visible.length && <PanelBody><Empty title="没有匹配的材料" actions={<Button onClick={() => setQuery('')}>清除筛选</Button>} /></PanelBody>}</div>
      </Panel>}
      detail={<Panel fit="container" title="材料阅读" meta="只读 · 场景夹具" actions={<Button onClick={openDirectory}><ArrowLeft />返回目录</Button>}>
        <ObjectHeader variant="panel" headingRef={heading} headingLevel={2} title={item.title} eyebrow={item.id} description={item.target} status={<StatusIndicator label={item.count ? '部分侧面可用' : '材料未提供'} tone={item.count ? 'info' : 'warning'} />} />
        <Tabs fit="container" value={lane} onValueChange={value => { setLane(value); emit('lane', { value }); }}>
          <ReaderSurface label="六侧面阅读器" toolbar={<TabsList aria-label="材料侧面">{lanes.map(([value, label, Icon]) => <TabsTrigger key={value} value={value}><Icon />{label}</TabsTrigger>)}</TabsList>} footer={<><span>只读展示 · 不推断在线状态或授予能力</span><Button variant="quiet" onClick={() => emit('return-intent', { selected })}><ArrowUpRight />关联反馈</Button></>}>
            {lanes.map(([value]) => <TabsContent key={value} value={value}>
              {!item.count ? <Empty title="该材料尚未提供" /> : value === 'visual' ? <MediaFrame caption="既有 UIUX 场景截图 · 图像承载夹具，非 Context 采集证据"><img src={readerFixture} alt="窄屏反馈组件场景的真实浏览器截图" /></MediaFrame>
                : value === 'summary' ? <><dl><Fact label="标识">{item.id}</Fact><Fact label="目标">{item.target}</Fact><Fact label="已提供">视觉 / 状态 / 摘要（夹具）</Fact></dl><Field label="本地观察备注">{props => <Input {...props} value={notes} onChange={event => setNotes(event.target.value)} />}</Field></>
                : value === 'state' ? <CodeBlock label="状态 · JSON 夹具" value={JSON.stringify({ target: item.target, selected: ['available'], source: 'uiux presentation fixture' }, null, 2)} meta="只读" />
                : <Notice tone="neutral" title="该侧面未提供">保留侧面入口；不从其他侧面推导原始内容。</Notice>}
            </TabsContent>)}
          </ReaderSurface>
        </Tabs>
      </Panel>} />
  </TaskPage></div>;
}
/** @aiPurpose Show shared facts, relationships, padded prose and edge-to-edge methods in one composition.
 * @aiUsage The local method table is a scene-owned example; actual capability Blocks belong to the application. */
function Capabilities({ emit }: SceneProps) {
  return <div className="product-capabilities"><ObjectHeader headingLevel={1} eyebrow="WORKSPACE / CAPABILITIES" title="资源与能力" status={<Badge>组件场景夹具</Badge>} />
    <PanelGrid>
      <Panel title="固定材料" meta="Context"><PanelBody><dl><Fact label="职责">保留当时上下文和显式侧面</Fact><Fact label="关系">Feedback → Context → Target</Fact><Fact label="边界">固定材料与当前在线连接分别呈现</Fact></dl><RelationLink title="材料目录" description="从目录选择并阅读实际侧面" icon={<Layers />} onClick={() => emit('navigate-intent', { area: 'materials' })} /></PanelBody>
        <table className="product-methods"><caption>方法呈现示例 · 非能力授权</caption><thead><tr><th>方法</th><th>可用性</th><th>入口</th></tr></thead><tbody><tr><td>读取摘要<small>按显式 Context 标识</small></td><td><StatusIndicator label="只读" tone="info" /></td><td><Button variant="quiet" onClick={() => emit('navigate-intent', { area: 'materials' })}>阅读</Button></td></tr><tr><td>读取源码<small>缺失侧面保持缺失</small></td><td><StatusIndicator label="未提供" /></td><td><Button disabled>阅读</Button></td></tr></tbody></table>
      </Panel>
      <Panel title="范围与身份" meta="互不替代"><PanelBody><dl><Fact label="HTTP Space">scene-fixture-space</Fact><Fact label="Native">未连接</Fact><Fact label="Source">只读来源（夹具）</Fact></dl><Notice title="独立身份" tone="neutral">资源目录中的入口不授予远端执行权限。</Notice></PanelBody><CollectionRow href="#scene-connections" title="连接与权限" description="查看显式范围与准入事实" leading={<Box />} trailing={<ArrowUpRight />} onClick={event => { event.preventDefault(); emit('navigate-intent', { area: 'connections' }); }} /></Panel>
      <Panel title="原操作核对" meta="Request / Receipt"><PanelBody><dl><Fact label="原请求">fixture/request-with-a-long-original-identity</Fact><Fact label="当前状态"><StatusIndicator label="结果未知（展示）" tone="warning" /></Fact></dl><Notice tone="warning" title="原输入保留" actions={<Button onClick={() => emit('receipt-intent')}>查询原回执</Button>}>只记录本地查询意图，不模拟回执成功。</Notice></PanelBody></Panel>
    </PanelGrid>
  </div>;
}
/** Actual application composition, supplied by the contract-owned native Mock rather than the primitive-only examples above. */
function ActualContext({emit,initialView={},missing=false}:SceneProps&{initialView?:ContextBrowserInitialView;missing?:boolean}){
 const [source]=useState(()=>createContextMock()),[epoch,setEpoch]=useState(0);
 const [location,setLocation]=useState<ServiceLocation>(()=>{
  const initial=serviceLocation('#/contexts');initial.spaceId=source.fixture.spaceId;initial.resource=missing?'contexts/CTX-0083':source.fixture.initialResource;initial.returnFeedbackId=source.fixture.display.find(item=>item.resourceAddress===initial.resource)?.feedbackId??'';return initial;
 });
 function reset(){source.reset();setEpoch(value=>value+1);emit('fixture-reset',{generation:source.generation,baseline:source.fixture.baselineId});}
 return <div className="product-actual-context-scene" data-fixture={source.fixture.baselineId} onClick={event=>{
  const anchor=(event.target as Element).closest<HTMLAnchorElement>('a[href]');if(!anchor||!anchor.hash.startsWith('#/'))return;
  event.preventDefault();const next=serviceLocation(anchor.hash);if(next.area==='contexts'){setLocation(next);emit('select',{resource:next.resource});}else emit('return-intent',{feedback:next.feedbackId});
 }}><div className="product-actual-context-controls"><Badge>实际Context组件 · native-v2 Mock</Badge><Button onClick={reset}>重置同源样本</Button><RelationLink href="http://192.168.2.178:6210/candidate" title="独立同源预览"/></div><div className="product-actual-context-stage"><ContextBrowser key={epoch} admission={source} location={location} initialView={initialView}/></div></div>;
}
function ContextActual(props:SceneProps){return <ActualContext {...props} initialView={{lane:'visual',pane:'detail'}}/>;}
function ContextSummary(props:SceneProps){return <ActualContext {...props} initialView={{lane:'summary',pane:'detail'}}/>;}
function ContextMissing(props:SceneProps){return <ActualContext {...props} missing initialView={{lane:'source',pane:'detail'}}/>;}
export const scenes = { materials: Materials, capabilities: Capabilities, 'context-actual':ContextActual, 'context-summary':ContextSummary, 'context-missing':ContextMissing };
