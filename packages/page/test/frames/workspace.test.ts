// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {MessageChannel} from 'node:worker_threads';
import {mountFrameWorkspace,allowFrameOrigins,type FrameWorkspacePort} from '../../src/frames/workspace.js';
import {createFrameChannel} from '../../src/frames/channel.js';
import {frameTargetStore} from '../../src/frames/target.js';
import {readFrameContext,withFrameContext} from '../../src/frames/context.js';
const calls=vi.hoisted(()=>({invoke:vi.fn(async(_input:any)=>({ok:true}))}));
vi.mock('../../src/client/publication.js',()=>({getDancingaiPageClient:(view:Window)=>({getStatus:()=>({url:view.location.href,runtime:'unavailable'}),invoke:calls.invoke,panels:{highlight:async()=>({accepted:true})}})}));
const cleanup:Array<()=>void>=[],slot=Symbol.for('@dancingai/frame-targets/2');
afterEach(()=>{cleanup.splice(0).reverse().forEach(fn=>fn());document.body.replaceChildren();vi.unstubAllGlobals();vi.restoreAllMocks();calls.invoke.mockReset().mockResolvedValue({ok:true});});
const port=():FrameWorkspacePort=>({ready:Promise.resolve(),open:vi.fn(),pick:vi.fn(),suspend:vi.fn(),reveal:vi.fn(),htmlTarget:vi.fn((_element:Element)=>({kind:'html' as const,id:'original-frame',scopeId:'parent-scope'}))});
function mount(doc=document,local=port(),install?:Parameters<typeof mountFrameWorkspace>[3]){vi.stubGlobal('MessageChannel',MessageChannel);const value=mountFrameWorkspace(doc,local,{},install);cleanup.push(()=>value.dispose());return value;}
async function fixture(){const frame=document.createElement('iframe');document.body.append(frame);await new Promise(resolve=>setTimeout(resolve,0));const inner=port();mount(frame.contentDocument!,inner);const outer=port();const parent=mount(document,outer);await vi.waitFor(()=>expect(frameTargetStore(document).read().targets).toHaveLength(2));return {frame,inner,outer,parent,peer:Reflect.get(document,slot),target:frameTargetStore(document).read().targets[1]!};}
it('keeps one outer presentation while routing checks to the original child document',async()=>{
 const {inner,outer,peer,target}=await fixture();expect(inner.suspend).toHaveBeenCalled();expect(outer.suspend).not.toHaveBeenCalled();await peer.request(target.path,'invoke',{method:'html.query',input:{selector:'button'}});expect(calls.invoke).toHaveBeenCalledWith({method:'html.query',input:{selector:'button'}});expect(outer.open).not.toHaveBeenCalled();
});
it('selects a real iframe in its parent even when the inside is unavailable',async()=>{
 const shadow=vi.spyOn(Element.prototype,'attachShadow'),frame=document.createElement('iframe');frame.title='unavailable business';document.body.append(frame);
 const outer=port();mount(document,outer);await vi.waitFor(()=>expect(frameTargetStore(document).read().targets).toHaveLength(2));
 const root=shadow.mock.results.find(result=>result.value?.host.getAttribute('data-dancingai-overlay-root')==='frame-navigation')!.value as ShadowRoot;
 expect(root.querySelector<HTMLOptionElement>('option:disabled')).not.toBeNull();
 root.querySelector<HTMLButtonElement>('[aria-label="选中 unavailable business 的 iframe 容器"]')!.click();
 await vi.waitFor(()=>expect(frameTargetStore(document).read().selection).toEqual({kind:'html',id:'original-frame',open:true}));
 expect(outer.htmlTarget).toHaveBeenCalledWith(frame);expect(frameTargetStore(document).read().target).toBeNull();
});
it('registers nested iframe containers in their owning parent document',async()=>{
 const {frame,inner,peer,target}=await fixture(),nested=frame.contentDocument!.createElement('iframe');frame.contentDocument!.body.append(nested);
 await vi.waitFor(()=>expect(frameTargetStore(frame.contentDocument!).read().targets).toHaveLength(2));
 const leaf=frameTargetStore(frame.contentDocument!).read().targets[1]!;
 expect(await peer.request(target.path,'frame-element',{key:leaf.path[0]})).toEqual({kind:'html',id:'original-frame',scopeId:'parent-scope'});
 expect(inner.htmlTarget).toHaveBeenCalledWith(nested);
});
it('rejects container registration after its generation changes or it is removed',async()=>{
 const {peer,target,frame,outer}=await fixture();let ready!:()=>void;outer.ready=new Promise<void>(resolve=>{ready=resolve;});
 const reading=peer.request([],'frame-element',{key:target.path[0]});frame.dispatchEvent(new Event('load'));ready();
 await expect(reading).rejects.toThrow('范围已结束');expect(outer.htmlTarget).not.toHaveBeenCalled();
 await expect(peer.request([],'frame-element',{key:target.path[0]})).rejects.toThrow('导航或移除');
 const fresh=(await peer.list())[1]!;frame.remove();await expect(peer.request([],'frame-element',{key:fresh.path[0]})).rejects.toThrow();
});
it('does not overwrite a later document choice with a pending container result',async()=>{
 const shadow=vi.spyOn(Element.prototype,'attachShadow'),{target,outer}=await fixture();
 const root=shadow.mock.results.find(result=>result.value?.host.getAttribute('data-dancingai-overlay-root')==='frame-navigation')!.value as ShadowRoot;
 const select=root.querySelector<HTMLSelectElement>('select')!;select.value=target.id;select.dispatchEvent(new Event('change'));
 let ready!:()=>void;outer.ready=new Promise<void>(resolve=>{ready=resolve;});
 root.querySelector<HTMLButtonElement>('button[title]')!.click();
 select.value='local';select.dispatchEvent(new Event('change'));ready();
 await vi.waitFor(()=>expect(outer.htmlTarget).toHaveBeenCalled());
 expect(frameTargetStore(document).read()).toMatchObject({target:null,selection:undefined});
});
it('rejects child Notes/Feedback actions and stale paths after navigation',async()=>{
 const {peer,target,frame}=await fixture();await expect(peer.request(target.path,'invoke',{method:'notes.addResource'})).rejects.toThrow('检查通道');await expect(peer.request(target.path,'invoke',{method:'feedback.create'})).rejects.toThrow('检查通道');frame.dispatchEvent(new Event('load'));await expect(peer.request(target.path,'invoke',{method:'html.query'})).rejects.toThrow('导航或移除');
});
it('discards a late successful read from a document navigated while awaiting it',async()=>{
 const {peer,target,frame}=await fixture();let finish!:(value:any)=>void;calls.invoke.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));const reading=peer.request(target.path,'invoke',{method:'html.query'});await vi.waitFor(()=>expect(finish).toBeDefined());frame.dispatchEvent(new Event('load'));finish({items:[]});await expect(reading).rejects.toThrow('导航或移除');
});
it('withdraws the child picker and paint when its outer presentation detaches',async()=>{
 const {peer,target,frame}=await fixture(),document=frame.contentDocument!;
 const picking=peer.request(target.path,'pick',{kind:'html'});
 await vi.waitFor(()=>expect(document.querySelector('[data-dancingai-overlay-root="html-selection"]')).not.toBeNull());
 Reflect.get(document,slot).detach();
 expect(await picking).toBeNull();
 expect(document.querySelector('[data-dancingai-overlay-root="html-selection"]')).toBeNull();
});
it('clears a previous selection highlight without cancelling the next picker',async()=>{
 const {peer,target,frame}=await fixture();let finished=false;
 const picking=peer.request(target.path,'pick',{kind:'html'}).then((value:unknown)=>{finished=true;return value;});
 await vi.waitFor(()=>expect(frame.contentDocument!.querySelector('[data-dancingai-overlay-root="html-selection"]')).not.toBeNull());
 await peer.request(target.path,'clear-paint');expect(finished).toBe(false);
 await peer.request(target.path,'cancel');expect(await picking).toBeNull();
});
it('reacquires a retiring automatic owner after load without borrowing the stale peer',async()=>{
 const frame=document.createElement('iframe');document.body.append(frame);await new Promise(resolve=>setTimeout(resolve,0));const leases:Array<{dispose:ReturnType<typeof vi.fn>}>=[];
 const install=vi.fn(async(doc:Document)=>{const child=mount(doc);const lease={ready:Promise.resolve(),dispose:vi.fn(()=>queueMicrotask(()=>child.dispose()))};leases.push(lease);return lease;});mount(document,port(),install);await vi.waitFor(()=>expect(install).toHaveBeenCalledTimes(1));frame.dispatchEvent(new Event('load'));await vi.waitFor(()=>expect(install).toHaveBeenCalledTimes(2));expect(leases[0]!.dispose).toHaveBeenCalledOnce();expect(Reflect.get(frame.contentDocument!,slot)).toBeDefined();
});
it('discovers business shadow frames and excludes the tool own shadow roots',async()=>{
 const business=document.createElement('section'),tool=document.createElement('div');tool.dataset.dancingaiOverlayRoot='test';document.body.append(business,tool);const root=business.attachShadow({mode:'open'});root.append(document.createElement('iframe'));tool.attachShadow({mode:'open'}).append(document.createElement('iframe'));mount();await vi.waitFor(()=>expect(frameTargetStore(document).read().targets).toHaveLength(2));root.append(document.createElement('iframe'));await vi.waitFor(()=>expect(frameTargetStore(document).read().targets).toHaveLength(3));
});
it('requires a direct admitted parent and rejects remote submission on the admitted channel',async()=>{
 vi.stubGlobal('MessageChannel',MessageChannel);const previous=Object.getOwnPropertyDescriptor(window,'parent')!,parent={postMessage:vi.fn()} as unknown as Window;Object.defineProperty(window,'parent',{configurable:true,value:parent});cleanup.push(()=>Object.defineProperty(window,'parent',previous));const local=port(),mounted=mountFrameWorkspace(document,local,{allowedParentOrigins:['https://parent.test']});cleanup.push(()=>mounted.dispose());const pair=new MessageChannel(),client=createFrameChannel(pair.port1 as unknown as MessagePort,()=>{});cleanup.push(()=>client.close());
 window.dispatchEvent(new MessageEvent('message',{source:window,origin:'https://parent.test',data:{protocol:'@dancingai/frame-targets/2',kind:'offer'},ports:[pair.port2 as unknown as MessagePort]}));expect(local.suspend).not.toHaveBeenCalled();
 window.dispatchEvent(new MessageEvent('message',{source:parent,origin:'https://parent.test',data:{protocol:'@dancingai/frame-targets/2',kind:'offer'},ports:[pair.port2 as unknown as MessagePort]}));await client.call('attach');expect(local.suspend).toHaveBeenCalledOnce();await expect(client.call('execute',{path:[],action:'invoke',value:{method:'notes.submit'}})).rejects.toThrow('检查通道');await expect(client.call('submit')).rejects.toThrow('不支持');
});
it('rejects wildcard origin configuration before changing its active admission',()=>{mount();expect(()=>allowFrameOrigins(document,['*'])).toThrow();});
it('keeps original viewport coordinates in capture provenance rather than treating them as outer coordinates',()=>{
 mount();const frame=document.createElement('iframe');document.body.append(frame);expect(readFrameContext(frame.contentDocument!).path).toHaveLength(2);const capture={snapshot:{kind:'element',basis:'dom-derived',page:{url:'https://child.test/',title:'Child'},capturedAt:'2026-11-16T00:00:00Z',element:{tag:'button',text:''},children:[],viewport:{width:300,height:200,scrollX:0,scrollY:0},rect:{x:12,y:24,width:20,height:30},locators:[],gaps:[]}} as const;const result=withFrameContext(frame.contentDocument!,capture);expect(result.snapshot.page.frame).toMatchObject({complete:true});expect(result.snapshot.rect).toEqual(capture.snapshot.rect);expect(capture.snapshot.page).not.toHaveProperty('frame');
});
