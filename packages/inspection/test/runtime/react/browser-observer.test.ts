import {defineObjectSource} from '../../../src/runtime/objects/sources.js';
import {JSDOM} from 'jsdom';
import {afterEach,describe,expect,it} from 'vitest';
import {createBrowserReactObserver} from '../../../src/runtime/react/browser/observer.js';
import {inspectionContains, isInspectionToolNode} from '../../../src/runtime/react/dom/InspectionRoots.js';

const cleanups: (()=>void)[]=[];
afterEach(()=>{for(const cleanup of cleanups.splice(0).reverse())cleanup();});
function fixture() {
  const dom=new JSDOM('<main id="app"><button>counter</button></main>',{url:'http://localhost/'});
  const document=dom.window.document,container=document.getElementById('app')!;
  const fiber=(tag: number,type: unknown,stateNode: unknown=null): any=>({tag,type,stateNode,key:null,return:null,child:null,sibling:null,alternate:null,memoizedProps:null,memoizedState:null});
  const host=fiber(3,null),component=fiber(0,function Counter(){}),button=fiber(5,'button',container.firstChild);
  const root={current:host,containerInfo:container};host.stateNode=root;host.child=component;component.return=host;component.child=button;button.return=component;
  component.memoizedProps={label:'Counter',apiToken:'private-value'};
  component.memoizedState={memoizedState:7,baseState:7,baseQueue:null,queue:null,next:null};
  Reflect.set(container,'__reactContainer$test',host);
  const previous=Reflect.get(globalThis,'__REACT_DEVTOOLS_GLOBAL_HOOK__');Reflect.deleteProperty(globalThis,'__REACT_DEVTOOLS_GLOBAL_HOOK__');
  cleanups.push(()=>{if(previous===undefined)Reflect.deleteProperty(globalThis,'__REACT_DEVTOOLS_GLOBAL_HOOK__');else Reflect.set(globalThis,'__REACT_DEVTOOLS_GLOBAL_HOOK__',previous);dom.window.close();});
  const observer=createBrowserReactObserver(document);cleanups.push(()=>observer.dispose());
  return {observer,component,host,root,document,button};
}
describe('uninstrumented browser observation',()=>{
  it('anchors only a unique single native root, never the observer handle or an ancestor',()=>{
    const {observer,document,button}=fixture();
    const id=observer.refresh().components[0]!.id, element=document.querySelector('button')!;
    expect(observer.read(id)).not.toHaveProperty('feedbackAnchor');
    element.id='refund:42';
    expect(observer.read(id)!.feedbackAnchor).toEqual({pageUrl:'http://localhost/',domId:'refund:42'});
    const duplicate=element.cloneNode(true);document.body.append(duplicate);
    expect(observer.read(id)).not.toHaveProperty('feedbackAnchor');
    duplicate.remove();
    const second=element.cloneNode(true) as Element;second.id='other';element.after(second);
    button.sibling={...button,stateNode:second};
    expect(observer.read(id)).not.toHaveProperty('feedbackAnchor');
  });
  it('associates selected DOM with its committed owner and revokes explorer geometry on unmount',()=>{
    const {observer,host,document}=fixture();
    const element=document.querySelector('button')!;
    element.getBoundingClientRect=()=>({x:10,y:20,width:80,height:30,right:90,bottom:50,left:10,top:20,toJSON(){return {};}});
    const inventory=observer.explore(),id=inventory.components[0]!.id;
    expect(observer.resolveElement(element)).toBe(id);
    expect(inventory.boxes).toEqual([{componentId:id,box:{x:10,y:20,width:80,height:30},basis:'descendant-dom'}]);
    element.setAttribute('data-dancingai-overlay-root','tool');expect(observer.resolveElement(element)).toBeUndefined();
    element.removeAttribute('data-dancingai-overlay-root');host.child=null;
    expect(observer.resolveElement(element)).toBeUndefined();expect(observer.explore().boxes).toEqual([]);
  });
  it('keeps layout evidence distinct from source identity, redacts props and revokes unmounted handles',()=>{
    const {observer,component,host}=fixture();
    const snapshot=observer.refresh();expect(snapshot.status).toBe('ready');expect(snapshot.verification).toBe('layout');
    const id=snapshot.components[0]!.id, detail=observer.read(id)!;
    expect(detail.component.displayName).toBe('Counter');expect(detail.component).not.toHaveProperty('source');expect(detail.slots[0]!.preview).toBe(7);
    expect(JSON.stringify(detail.props)).not.toContain('private-value');
    component.memoizedState.memoizedState=8;expect(observer.read(id)!.slots[0]!.preview).toBe(8);
    host.child=null;expect(observer.read(id)).toBeUndefined();expect(observer.refresh().status).toBe('empty');
    observer.dispose();expect(observer.refresh().status).toBe('disposed');
  });
  it('rejects cyclic Fiber views without publishing partial records',()=>{
    const {observer,component}=fixture();component.sibling=component;
    expect(observer.refresh()).toMatchObject({status:'unsupported',components:[],reason:'unsupported-fiber-layout'});
  });
  it('does not invent slot values for a malformed Hook list',()=>{
    const {observer,component}=fixture();component.memoizedState.next=component.memoizedState;
    const id=observer.refresh().components[0]!.id,detail=observer.read(id)!;
    expect(detail.slots).toEqual([]);expect(detail.gaps).toContain('当前状态槽位结构不可读取。');
  });
  it('distinguishes a malformed React root from a non-React page',()=>{
    const {observer,root}=fixture();root.current={tag:3};
    expect(observer.refresh()).toMatchObject({status:'unsupported',components:[],reason:'unreadable-react-root'});
  });
  it('refuses a renderer with known incompatible version evidence',()=>{
    const {observer}=fixture();
    const hook=Reflect.get(globalThis,'__REACT_DEVTOOLS_GLOBAL_HOOK__');
    hook.inject({rendererPackageName:'react-dom',version:'20.0.0',reconcilerVersion:'20.0.0'});
    expect(observer.refresh()).toMatchObject({status:'unsupported',components:[]});
  });
  it('excludes tool component owners even when they live in the application React root',()=>{
    const {observer,component}=fixture();
    Object.defineProperty(component.type,Symbol.for('@dancingai/tool-component/v1'),{value:true});
    expect(observer.refresh()).toMatchObject({status:'empty',components:[]});
  });
  it('excludes the embedded inspector root from subject React discovery',()=>{
    const {observer,document}=fixture();
    const pageControl=document.createElement('div');pageControl.setAttribute('data-inspection-page-subject','');document.body.append(pageControl);
    expect(isInspectionToolNode(pageControl)).toBe(false);
    expect(inspectionContains(document,pageControl)).toBe(true);
    const toolRoot:any={tag:3,type:null,stateNode:null,key:null,return:null,child:null,sibling:null,alternate:null,memoizedProps:null,memoizedState:null};
    const toolFiber:any={tag:0,type:function SubjectInspector(){},stateNode:null,key:null,return:toolRoot,child:null,sibling:null,alternate:null,memoizedProps:null,memoizedState:null};
    toolRoot.child=toolFiber;toolRoot.stateNode={current:toolRoot,containerInfo:pageControl};Reflect.set(pageControl,'__reactContainer$tool',toolRoot);
    expect(observer.refresh()).toMatchObject({status:'ready',components:[{displayName:'Counter'},{displayName:'SubjectInspector'}]});
    const sourceProbe=createBrowserReactObserver(document,{excludeRoot:container=>!!container.closest('[data-inspection-page-subject]')});cleanups.push(()=>sourceProbe.dispose());
    expect(sourceProbe.refresh()).toMatchObject({status:'ready',components:[{displayName:'Counter'}]});
  });
});

it('reads original definition metadata on anonymous and wrapped component types',()=>{
 const {observer,component}=fixture();
 const anonymous=()=>null;
 defineObjectSource(anonymous,{file:'src/Card.tsx',line:7,column:4,kind:'definition',name:'Card'});
 component.type={render:anonymous};component.tag=11;
 const id=observer.refresh().components[0]!.id,detail=observer.read(id)!;
 expect(detail.component).toMatchObject({displayName:'Card',source:{file:'src/Card.tsx',line:7,column:4}});
 expect(detail.gaps.join(' ')).not.toContain('未安装源码插桩');
 expect(detail.gaps.join(' ')).toContain('Hook 变量名');
});
