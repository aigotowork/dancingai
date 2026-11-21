// @vitest-environment jsdom
/** @aiPurpose Check lazy page-host admission, stale import fencing and quiet development chrome. */
import {expect, it, vi} from 'vitest';
import {localProjectSource} from '../src/local-project/generated-source.js';
import {createPageHostPreparationLines} from '../src/page-host/generated-source.js';
import {createLocalPageHostLines} from '../src/page-host/local-generated-source.js';

it('opens only after user action and supplied Client scope, revokes stale imports and removes owned DOM', async () => {
  let resolveImport: (value: unknown) => void = () => {};
  const mounts: {closeHost():void}[] = [];
  const open = vi.fn();
  let loads = 0, closes = 0;
  const source = [localProjectSource(false, {projectId:'p', appName:'App'}), ...createPageHostPreparationLines(), ...createLocalPageHostLines('/host.ts'),
    'return {publish: __dancingaiLocalProject.onStatus, dispose: () => {__dancingaiEntryDisposed = true; __dancingaiClosePageHost(); __dancingaiDisposePageTools(); __dancingaiDisposeProjectStatus();}};'].join('\n').replaceAll('import.meta.hot', 'undefined').replace('import("/host.ts")','load()');
  const execute = new Function('load','isClientReviewPageHostActivation','setPageHostPruneHandler','__dancingaiInstallation','__dancingaiEntryDisposed',source);
  const host = execute(() => {loads++; return new Promise(resolve => {resolveImport=resolve;});}, (search: string)=>search==='?dancingai=true', ()=>()=>{}, {
    openReviewPageHost: ({mount}: {mount: (bridge: unknown)=>unknown}) => {mount({});return {close:()=>closes++};},
  }, false);
  const connected = {state:'connected', session:{id:'session'}, project:{projectId:'p',appName:'App',inspectionClientUrl:'ws://localhost:123/projects/p/instance/client'}, components:{status:'ready'}};
  const button = document.querySelector<HTMLButtonElement>('[data-dancingai-page-tools] button')!;
  try {
    expect(loads).toBe(0);
    expect(button.disabled).toBe(true);
    host.publish(connected); expect(button.disabled).toBe(false); expect(loads).toBe(0);
    const changes: MutationRecord[]=[];
    const observer=new MutationObserver(records=>changes.push(...records));observer.observe(document.body,{subtree:true,attributes:true,childList:true,characterData:true});
    host.publish(connected);host.publish(connected);await Promise.resolve();observer.disconnect();expect(changes).toEqual([]);
    button.click();expect(loads).toBe(1);
    host.publish({state:'offline'});resolveImport({default: (_: unknown, options: {closeHost():void})=>{mounts.push(options); return {open, dispose(){}}}});await Promise.resolve();expect(mounts).toEqual([]);
    host.publish(connected);
    resolveImport({default: (_: unknown, options: {closeHost():void})=>{mounts.push(options); return {open, dispose(){}}}});await Promise.resolve();
    expect(mounts).toEqual([expect.objectContaining({inspectionClientUrl:connected.project.inspectionClientUrl})]);
    expect(button.getAttribute('aria-label')).toBe('打开页面工具');
    expect(button.style.borderRadius).toBe('50%');
    expect(button.parentElement?.hidden).toBe(true);
    const replies: unknown[] = [];
    const listener = (event: Event) => replies.push((event as CustomEvent).detail);
    document.addEventListener('harness:page-tools:opened', listener);
    document.dispatchEvent(new CustomEvent('harness:page-tools:open', {detail:{requestId:'open-1'}}));
    await Promise.resolve(); await Promise.resolve();
    expect(replies).toEqual([{requestId:'open-1',status:'opened'}]);
    expect(open).toHaveBeenCalled();
    const count = open.mock.calls.length;
    document.dispatchEvent(new CustomEvent('harness:page-tools:open', {detail:{requestId:'bad',sessionId:'fake'}}));
    await Promise.resolve();
    expect(open).toHaveBeenCalledTimes(count);
    document.removeEventListener('harness:page-tools:opened', listener);
    mounts[0]?.closeHost();expect(closes).toBe(1);
    expect(button.parentElement?.hidden).toBe(false);
  } finally {host.dispose();}
  expect(document.querySelector('[data-dancingai-page-tools]')).toBeNull();
});
