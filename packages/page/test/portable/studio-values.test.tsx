// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it} from 'vitest';
import {StudioValues} from '../../src/context-workspace/studio-panel.js';
Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
Object.assign(HTMLDialogElement.prototype,{showModal(){this.setAttribute('open','');},close(){this.removeAttribute('open');}});
it('keeps nested values in summary rows and discloses the exact full value without an accordion',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container),value={transform:{matrix:[1,0,0,1,30,40],nested:{description:'Long content '.repeat(40)}},visible:true};
 try{await act(async()=>root.render(<StudioValues value={value}/>));const button=container.querySelector<HTMLButtonElement>('[aria-label="查看 transform 详情"]')!;expect(button.textContent).toBe(JSON.stringify(value.transform));expect(button.textContent).not.toContain('\n');expect(container.querySelector('details')).toBeNull();await act(async()=>button.click());expect(document.querySelector('.dv-studio-value-detail pre')?.textContent).toBe(JSON.stringify(value.transform,null,2));}finally{await act(async()=>root.unmount());container.remove();}
});
it('follows an open value while live and retains its last sample after pause',async()=>{
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container);
 try{
  await act(async()=>root.render(<StudioValues value={{frame:{frameId:1}}} follow/>));
  await act(async()=>container.querySelector<HTMLButtonElement>('[aria-label="查看 frame 详情"]')!.click());
  await act(async()=>root.render(<StudioValues value={{frame:{frameId:2}}} follow/>));
  expect(document.querySelector('.dv-studio-value-detail pre')?.textContent).toContain('2');
  await act(async()=>root.render(<StudioValues value={{frame:{frameId:3}}}/>));
  expect(document.querySelector('.dv-studio-value-detail pre')?.textContent).toContain('2');
 }finally{await act(async()=>root.unmount());container.remove();}
});
