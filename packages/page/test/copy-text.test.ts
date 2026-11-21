// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {copyText} from '../src/feedback-ui/copy-text.js';
it('HTTP fallback runs synchronously and restores a closed shadow input selection',async()=>{
 const host=document.createElement('div');document.body.append(host);
 const root=host.attachShadow({mode:'closed'});const input=document.createElement('textarea');input.value='new draft';root.append(input);input.focus();input.setSelectionRange(2,6,'backward');
 const command=vi.fn(()=>{expect(root.activeElement).not.toBe(input);expect((root.activeElement as HTMLTextAreaElement).value).toBe('http://lan/ui/#/feedback?space=a&feedback=b');return true;});
 Object.defineProperty(document,'execCommand',{configurable:true,value:command});
 const pending=copyText(document,'http://lan/ui/#/feedback?space=a&feedback=b',input);
 expect(command).toHaveBeenCalledOnce();expect(root.activeElement).toBe(input);expect(input.selectionStart).toBe(2);expect(input.selectionEnd).toBe(6);expect(input.selectionDirection).toBe('backward');await pending;host.remove();
});
it('failed native copy rejects and still restores focus',async()=>{
 const input=document.createElement('textarea');document.body.append(input);input.focus();
 Object.defineProperty(document,'execCommand',{configurable:true,value:()=>false});
 await expect(copyText(document,'value',input)).rejects.toThrow('复制失败');expect(document.activeElement).toBe(input);input.remove();
});
it('a modal copies inside its active dialog instead of the inert document body',async()=>{
 const dialog=document.createElement('dialog');dialog.open=true;document.body.append(dialog);const button=document.createElement('button');dialog.append(button);button.focus();
 Object.defineProperty(document,'execCommand',{configurable:true,value:()=>{const field=document.activeElement as HTMLTextAreaElement;expect(field.closest('dialog')).toBe(dialog);expect(field.value).toBe('native method code');return true;}});
 await copyText(document,'native method code',button);expect(document.activeElement).toBe(button);expect(dialog.querySelector('textarea')).toBeNull();dialog.remove();
});
