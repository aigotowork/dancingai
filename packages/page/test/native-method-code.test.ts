import {expect,it,vi} from 'vitest';
import {nativeMethodCode} from '../src/context-workspace/objects/method-code.js';
const handle={scope:'test',source:'canvas',generation:1,id:'object-1'};
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
it('an unfilled reflected method template never invokes the original method',async()=>{
 const add=vi.fn(),get=vi.fn(()=>({add}));
 const execute=new AsyncFunction('window',nativeMethodCode(handle,'add'));
 await expect(execute({dancingai:{inspection:{objects:{get}}}})).rejects.toThrow('请先将 args');
 expect(get).toHaveBeenCalledWith(handle);expect(add).not.toHaveBeenCalled();
});
it('the user supplies native object arguments and invocation retains the original receiver',async()=>{
 const child={},object={children:[] as object[],add(value:object){expect(this).toBe(object);expect(value).toBe(child);this.children.push(value);}};
 const execute=new AsyncFunction('window','childObject',nativeMethodCode(handle,'add').replace('const args = undefined;','const args = [childObject];'));
 await execute({dancingai:{inspection:{objects:{get:()=>object}}}},child);expect(object.children).toEqual([child]);
});
it('explicit empty args allow methods that actually accept no arguments',async()=>{
 const read=vi.fn(),execute=new AsyncFunction('window',nativeMethodCode(handle,'read').replace('const args = undefined;','const args = [];'));
 await execute({dancingai:{inspection:{objects:{get:()=>({read})}}}});expect(read).toHaveBeenCalledWith();
});
