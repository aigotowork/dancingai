import {expect,it,vi} from 'vitest';
import {prepareConversationCopy} from '../../src/feedback-ui/context-composer/handoff.js';
import type {PromptContent} from '../../src/feedback-ui/context-composer/contracts.js';
const source={url:'http://example.test/space/',title:'Space'};
function content(mediaType:string,text:string):PromptContent{return {body:'[#1] inspect',references:[],nextId:2,resources:[{id:1,source:'file',name:'object.json',mediaType,base64:btoa(text)}]};}
it('copies complete JSON offline, including deep animation and source details',async()=>{
 const text=JSON.stringify({animation:{frame:7},sources:[{file:'src/scene/renderer.ts',line:44}],deep:'x'.repeat(4000)});
 const publish=vi.fn();const result=await prepareConversationCopy(content('application/json',text),{source,publish});
 expect(result).toContain(text);expect(publish).not.toHaveBeenCalled();
});
it('copies plain text without service but still requires original binary attachments',async()=>{
 expect(await prepareConversationCopy(content('text/plain','full original text'),{source})).toContain('full original text');
 await expect(prepareConversationCopy(content('image/png','binary'),{source})).rejects.toThrow(/连接反馈服务/);
});
it('publishes only binary material in a mixed text and image handoff',async()=>{
 const value=content('application/json','{"frame":8}');value.resources!.push({id:2,source:'file',name:'image.png',mediaType:'image/png',base64:btoa('image')});
 const publish=vi.fn(async materials=>materials.map(material=>({...material,readUrl:'https://service.test/file'})));
 const result=await prepareConversationCopy(value,{source,publish});
 expect(publish.mock.calls[0]![0]).toHaveLength(1);expect(result).toContain('{"frame":8}');expect(result).toContain('https://service.test/file');
});
