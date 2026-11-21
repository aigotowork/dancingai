// @vitest-environment jsdom
/** SPA navigation preserves the document lease; configuration replacement retires it. */
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import {DancingAI} from '../../src/react/dancingai.js';
Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
const lease=vi.hoisted(()=>({mount:vi.fn(),dispose:vi.fn()}));
vi.mock('../../src/browser/index.js',()=>({mount:lease.mount}));
it('keeps one owner through hash/popstate and retires it when configuration changes or the component unmounts',async()=>{
 lease.mount.mockImplementation(()=>({ready:Promise.resolve(),dispose:lease.dispose}));
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host),ready=vi.fn();
 const original=location.href;
 try{
  await act(async()=>root.render(<DancingAI service={false} onReady={ready}/>));
  expect(lease.mount).toHaveBeenCalledOnce();expect(ready).toHaveBeenCalledOnce();
  await act(async()=>{history.replaceState(null,'','#/resources');window.dispatchEvent(new HashChangeEvent('hashchange'));window.dispatchEvent(new PopStateEvent('popstate'));});
  await act(async()=>root.render(<DancingAI service={false} onReady={ready}/>));
  expect(lease.mount).toHaveBeenCalledOnce();expect(lease.dispose).not.toHaveBeenCalled();
  await act(async()=>root.render(<DancingAI endpoint="http://localhost/dancingai/" onReady={ready}/>));
  expect(lease.dispose).toHaveBeenCalledOnce();expect(lease.mount).toHaveBeenCalledTimes(2);
 }finally{await act(async()=>root.unmount());host.remove();history.replaceState(null,'',original);}
 expect(lease.dispose).toHaveBeenCalledTimes(2);
});
