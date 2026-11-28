// @vitest-environment jsdom
/** @aiPurpose Preserve business invalidation while excluding proven external React roots from a scoped producer. */
import {afterEach, expect, it, vi} from 'vitest';
import {installReactCommitBridge} from '../../../src/runtime/react/compatibility/react-19-1-1/bridge.js';
import {installReact19ComponentIdentity} from '../../../src/runtime/react/component/React19ComponentIndexDriver.js';
const releases: Array<()=>void> = [];
afterEach(()=>{releases.reverse().forEach(release=>release());releases.length=0;delete (globalThis as Record<string,unknown>).__REACT_DEVTOOLS_GLOBAL_HOOK__;document.body.replaceChildren();});
function fiberRoot(container: unknown) {
 const root={containerInfo:container,current:{} as Record<string,unknown>};
 root.current={tag:3,stateNode:root,return:null,child:null,sibling:null,alternate:null};
 return root;
}
function setup() {
 const original=vi.fn(), unmount=vi.fn();
 const hook={onCommitFiberRoot:original,onCommitFiberUnmount:unmount,renderers:new Map()};
 (globalThis as Record<string,unknown>).__REACT_DEVTOOLS_GLOBAL_HOOK__=hook;
 return {hook,original,unmount};
}
it('reopens discovery when a late-attached root arrives without a commit signal', async () => {
 const site = 'dus_00000000000000000000000000000001';
 const createRoot = () => {
  const mount = document.createElement('main');
  const root = fiberRoot(mount);
  root.current.child = {tag:0,stateNode:null,return:root.current,child:null,sibling:null,alternate:null,memoizedProps:{__dancingaiUseSiteId:site}};
  Object.defineProperty(mount,'__reactContainer$test',{value:root.current});
  return mount;
 };
 document.body.append(createRoot());
 const producer = installReact19ComponentIdentity({scope:document,definitions:{generation:0,definitions:[
  {useSiteId:site,displayName:'App',source:{file:'src/App.tsx',line:1,column:0}},
 ]}});
 releases.push(() => producer.dispose());
 const hook = Reflect.get(globalThis,'__REACT_DEVTOOLS_GLOBAL_HOOK__');
 hook.inject({rendererPackageName:'react-dom',version:'19.1.1',reconcilerVersion:'19.1.1'});
 const invalidated = vi.fn();
 releases.push(producer.subscribeInvalidation(invalidated));
 expect(producer.refresh({generation:1,definitionGeneration:0})).toMatchObject({status:'ok',value:{records:[{useSiteId:site}]}});
 document.body.append(createRoot());
 await Promise.resolve();
 expect(invalidated).toHaveBeenCalledWith('dom');
 expect(producer.refresh({generation:2,definitionGeneration:0,reason:'commit'})).toMatchObject({status:'ok',value:{records:[{useSiteId:site},{useSiteId:site}]}});
});
it('ignores only isolated screenshot sandbox insertion/removal and preserves mixed business discovery',async()=>{
 setup();const observed=vi.fn();const bridge=installReactCommitBridge(observed,()=>{},document);releases.push(()=>bridge.dispose());
 const sandbox=document.createElement('div');sandbox.setAttribute('data-dancingai-screenshot-sandbox','');
 sandbox.style.cssText='position:fixed;width:0;height:0;overflow:hidden;visibility:hidden;contain:strict';
 const shadow=sandbox.attachShadow({mode:'closed'});document.body.append(sandbox);shadow.append(document.createElement('iframe'));await Promise.resolve();
 expect(observed).not.toHaveBeenCalled();sandbox.remove();await Promise.resolve();expect(observed).not.toHaveBeenCalled();
 document.body.append(sandbox,document.createElement('main'));await Promise.resolve();expect(observed).toHaveBeenCalledTimes(1);
 observed.mockClear();sandbox.remove();await Promise.resolve();sandbox.style.width='100px';document.body.append(sandbox);await Promise.resolve();expect(observed).toHaveBeenCalledTimes(1);
});
it('ignores only a complete renderer range probe lifetime in one delivery',async()=>{
 setup();const observed=vi.fn();const bridge=installReactCommitBridge(observed,()=>{},document);releases.push(()=>bridge.dispose());
 const probe=()=>{const node=document.createElement('boundtest');node.style.cssText='height:123px;display:block';return node;};
 const transient=probe();document.body.append(transient);transient.remove();await Promise.resolve();expect(observed).not.toHaveBeenCalled();
 const persistent=probe();document.body.append(persistent);await Promise.resolve();expect(observed).toHaveBeenCalledTimes(1);observed.mockClear();
 persistent.remove();await Promise.resolve();expect(observed).toHaveBeenCalledTimes(1);observed.mockClear();
 const mixed=probe();document.body.append(mixed,document.createElement('section'));mixed.remove();await Promise.resolve();expect(observed).toHaveBeenCalledTimes(1);observed.mockClear();
 const changed=probe();changed.style.height='124px';document.body.append(changed);changed.remove();await Promise.resolve();expect(observed).toHaveBeenCalledTimes(1);
});
it('excludes a connected closed-shadow tool root, preserves real business/portal commits and detached-root unmount', async()=>{
 const business=document.createElement('main'), tools=document.createElement('aside');document.body.append(business,tools);
 const shadow=tools.attachShadow({mode:'closed'}), toolMount=document.createElement('div');shadow.append(toolMount);
 const {hook,original,unmount}=setup(), observed=vi.fn();const bridge=installReactCommitBridge(observed,()=>{},document);releases.push(()=>bridge.dispose());
 const app=fiberRoot(business), tool=fiberRoot(toolMount);
 hook.onCommitFiberRoot(1,tool);expect(observed).not.toHaveBeenCalled();
 // A portal Fiber remains under the business root; its physical target never changes root authority.
 const portal={tag:4,stateNode:{containerInfo:toolMount},return:app.current,child:null,sibling:null,alternate:null};app.current.child=portal;
 hook.onCommitFiberRoot(1,app);expect(observed).toHaveBeenCalledTimes(1);
 const toolChild={tag:0,stateNode:null,return:tool.current,child:null,sibling:null,alternate:null};
 hook.onCommitFiberUnmount(1,toolChild);expect(observed).toHaveBeenCalledTimes(1);
 business.remove();hook.onCommitFiberRoot(1,app);expect(observed).toHaveBeenCalledTimes(2);
 hook.onCommitFiberUnmount(1,portal);expect(observed).toHaveBeenCalledTimes(3);
 expect(original.mock.calls).toEqual([[1,tool],[1,app],[1,app]]);expect(original.mock.contexts.every(value=>value===hook)).toBe(true);
 expect(unmount).toHaveBeenCalledTimes(2);
 bridge.dispose();expect(hook.onCommitFiberRoot).toBe(original);expect(hook.onCommitFiberUnmount).toBe(unmount);
});
it('keeps unknown or disconnected containers conservative and each shadow scope independent',()=>{
 const host=document.createElement('div');document.body.append(host);const shadow=host.attachShadow({mode:'closed'}), mount=document.createElement('div');shadow.append(mount);
 const {hook}=setup(), outer=vi.fn(), inner=vi.fn();
 const documentBridge=installReactCommitBridge(outer,()=>{},document);releases.push(()=>documentBridge.dispose());
 const shadowBridge=installReactCommitBridge(inner,()=>{},shadow);releases.push(()=>shadowBridge.dispose());
 hook.onCommitFiberRoot(1,fiberRoot(mount));expect(outer).not.toHaveBeenCalled();expect(inner).toHaveBeenCalledTimes(1);
 hook.onCommitFiberRoot(1,fiberRoot({}));expect(outer).toHaveBeenCalledTimes(1);expect(inner).toHaveBeenCalledTimes(2);
 hook.onCommitFiberRoot(1,fiberRoot(document.createElement('div')));expect(outer).toHaveBeenCalledTimes(2);expect(inner).toHaveBeenCalledTimes(3);
 hook.onCommitFiberRoot(1,{current:{}});expect(outer).toHaveBeenCalledTimes(3);expect(inner).toHaveBeenCalledTimes(4);
});
