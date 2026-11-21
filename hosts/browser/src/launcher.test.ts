/** @aiPurpose Cover reuse, exact-Document injection, navigation loss and input rejection for the native launcher. */
import {afterEach,expect,it,vi} from 'vitest';
import {openPagePanel} from './launcher.js';
afterEach(()=>vi.unstubAllGlobals());
function fixture(results: unknown[]) {
  const executeScript=vi.fn();for(const result of results)executeScript.mockResolvedValueOnce(result);
  const query=vi.fn().mockResolvedValue([{id:7,url:'https://example.test/'}]);
  vi.stubGlobal('chrome',{tabs:{query},scripting:{executeScript}});
  return {executeScript,query};
}
it('reveals the existing page without injecting or replacing its service',async()=>{
  const f=fixture([[{documentId:'original',result:true}]]);
  expect(await openPagePanel('')).toBe('existing');
  expect(f.executeScript).toHaveBeenCalledTimes(1);
  expect(f.executeScript.mock.calls[0]![0]).toMatchObject({target:{tabId:7,frameIds:[0]},world:'MAIN'});
});
it('binds the bundle and endpoint to the original Document and does not persist page authority',async()=>{
  const f=fixture([[{documentId:'original',result:false}],[],[{documentId:'original',result:{ok:true}}]]);
  expect(await openPagePanel('https://service.test/dancingai/')).toBe('injected');
  expect(f.executeScript.mock.calls[1]![0]).toMatchObject({target:{tabId:7,documentIds:['original']},world:'MAIN',files:['page.js']});
  expect(f.executeScript.mock.calls[2]![0]).toMatchObject({target:{tabId:7,documentIds:['original']},args:['https://service.test/dancingai/']});
});
it('does not follow navigation to another Document when injection fails',async()=>{
  const f=fixture([[{documentId:'original',result:false}]]);f.executeScript.mockRejectedValueOnce(Error('No document'));
  await expect(openPagePanel('https://service.test/dancingai/')).rejects.toThrow('No document');
  expect(f.executeScript).toHaveBeenCalledTimes(2);
});
it('reports a failed page mount instead of claiming success',async()=>{
  fixture([[{documentId:'original',result:false}],[],[{result:{ok:false,message:'Runtime unavailable'}}]]);
  await expect(openPagePanel('https://service.test/dancingai/')).rejects.toThrow('Runtime unavailable');
});
it('rejects restricted tabs before injection',async()=>{
  const f=fixture([]);f.query.mockResolvedValue([{id:7,url:'chrome://settings/'}]);
  await expect(openPagePanel('https://service.test/dancingai/')).rejects.toThrow('HTTP(S)');expect(f.executeScript).not.toHaveBeenCalled();
});

it('mounts a new page without a service when the address is blank',async()=>{
  const f=fixture([[{documentId:'original',result:false}],[],[{result:{ok:true}}]]);
  expect(await openPagePanel('  ')).toBe('injected');
  const injection=f.executeScript.mock.calls[2]![0];
  expect(injection.args).toEqual([null]);
  const host={dispatchEvent:vi.fn()}, mount=vi.fn().mockReturnValue({ready:Promise.resolve(),dispose:vi.fn()});
  vi.stubGlobal('window',{DancingAI:{mount}});
  vi.stubGlobal('document',{querySelector:vi.fn().mockReturnValueOnce(null).mockReturnValue(host)});
  expect(await injection.func(...injection.args)).toEqual({ok:true});
  expect(mount).toHaveBeenCalledWith({service:false,mode:'auto'});
});

it('connects permitted frame documents without moving their existing service or following navigation',async()=>{
  const {openPageFrames}=await import('./launcher.js');
  const f=fixture([[{documentId:'top-original',result:{origin:'https://parent.test',api:true}},{documentId:'child-original',result:{origin:'https://child.test',api:false}}],[{result:{ok:true}}],[],[{result:{ok:true}}]]);
  expect(await openPageFrames('')).toEqual({connected:2,failed:0});
  expect(f.executeScript.mock.calls[0]![0].target).toEqual({tabId:7,allFrames:true});
  expect(f.executeScript.mock.calls[2]![0].target).toEqual({tabId:7,documentIds:['child-original']});
  const start=f.executeScript.mock.calls[3]![0], connectFrames=vi.fn(),mount=vi.fn();
  vi.stubGlobal('window',{DancingAI:{connectFrames,mount}});vi.stubGlobal('document',{querySelector:()=>({})});
  expect(await start.func(...start.args)).toEqual({ok:true});
  expect(connectFrames).toHaveBeenCalledWith(['https://parent.test','https://child.test']);expect(mount).not.toHaveBeenCalled();
});
it('reports a frame that navigated without injecting its replacement',async()=>{
  const {openPageFrames}=await import('./launcher.js');
  const f=fixture([[{documentId:'old-child',result:{origin:'https://child.test',api:false}}]]);f.executeScript.mockRejectedValueOnce(Error('Document removed'));
  expect(await openPageFrames('')).toEqual({connected:0,failed:1});expect(f.executeScript).toHaveBeenCalledTimes(2);
});

it('explicitly connects an existing local owner with the configured endpoint and keeps its Document',async()=>{
  const f=fixture([[{documentId:'original',result:true}],[],[{result:{ok:true}}]]);
  expect(await openPagePanel('https://service.test/dancingai/')).toBe('existing');
  expect(f.executeScript.mock.calls[1]![0].target).toEqual({tabId:7,documentIds:['original']});
  const activation=f.executeScript.mock.calls[2]![0],connectService=vi.fn().mockResolvedValue({state:'connected'}),mount=vi.fn();
  vi.stubGlobal('window',{DancingAI:{mount,connectService}});
  vi.stubGlobal('document',{querySelector:()=>({hidden:true,dispatchEvent:vi.fn()})});
  expect(await activation.func(...activation.args)).toEqual({ok:true});
  expect(connectService).toHaveBeenCalledWith('https://service.test/dancingai/');expect(mount).not.toHaveBeenCalled();
});
it('surfaces connection refusal while retaining the existing workspace',async()=>{
  const f=fixture([[{documentId:'original',result:true}],[],[{result:{ok:true}}]]);
  await openPagePanel('https://service.test/dancingai/');
  const activation=f.executeScript.mock.calls[2]![0],mount=vi.fn();
  vi.stubGlobal('window',{DancingAI:{mount,connectService:vi.fn().mockRejectedValue(Error('原请求待核对'))}});
  vi.stubGlobal('document',{querySelector:()=>({dispatchEvent:vi.fn()})});
  expect(await activation.func(...activation.args)).toEqual({ok:false,message:'原请求待核对'});expect(mount).not.toHaveBeenCalled();
});
