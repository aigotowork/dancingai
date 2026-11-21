import test from 'node:test';
import assert from 'node:assert/strict';
import {parseInline, captureInline, inlineSelector, locateInline, createInline, replyInline, statusInline, applyInlinePlan} from '../dist/inline/index.js';
import {encodeInline} from '@dancingai/feedback/storage/inline';
const create = (text, body='请补充依据。', selector={kind:'file'}) => {
 const plan=createInline(parseInline(text),{id:'c1',templateId:'r1',body,selector});return applyInlinePlan(text,plan);
};
test('compact first comment and template; replies fill the original identity and do not change status',()=>{
 const original='# 文稿\n\n保留七天。\n'; const output=create(original,'为什么是七天？',{kind:'exact',exact:'七天'});
 const doc=parseInline(output);assert.equal(doc.diagnostics.length,0);assert.equal(doc.records.length,2);
 assert.equal(doc.records[1].placeholder,true);assert.equal(doc.records[1].author,undefined);
 assert.equal(output.split('\n').filter(line=>line.startsWith('<!--')).length,2);assert.ok(!output.includes('status='));
 const replied=applyInlinePlan(output,replyInline(doc,{id:'unused',reply:'c1',body:'已补充依据。'}));
 const read=parseInline(replied);assert.equal(read.records[1].id,'r1');assert.equal(read.records[1].placeholder,false);assert.equal(read.records[0].status,'open');
 const second=applyInlinePlan(replied,replyInline(read,{id:'r2',reply:'c1',body:'还需要离线规则。'}));assert.deepEqual(parseInline(second).records.map(r=>r.id),['c1','r1','r2']);
});
test('long references are bounded, never exact snapshots, and ambiguous/missing boundaries remain unlocated',()=>{
 const text='开始😀'+ '中间原文'.repeat(1000)+'结束🚀'; const selector=inlineSelector(text);
 assert.equal(selector.kind,'edges');assert.equal(Array.from(selector.head).length,24);assert.equal(Array.from(selector.tail).length,24);
 assert.equal(inlineSelector('字面…文本').kind,'exact');
 assert.equal(locateInline(parseInline(text),selector).kind,'located');
 assert.equal(locateInline(parseInline(selector.head+'中间改了'+selector.tail),selector).fragment,true);
 assert.equal(locateInline(parseInline(text+'\n'+text),selector).kind,'ambiguous');
 assert.equal(locateInline(parseInline(selector.tail+selector.head),selector).kind,'missing');
 const result=create(text,'需要解释。',selector);assert.ok(result.includes('head='));assert.ok(!result.includes('quote='));
 const commentText=result.slice(result.indexOf('<!--'));assert.ok(commentText.length<250);
});
test('parses actual standalone Markdown comments, excluding examples; adjacent replies share one HTML AST node',()=>{
 const block=encodeInline({id:'c1'},'真实评论');
 const source=`---\nexample: |\n  ${block}\n---\n\n\`\`\`md\n${block}\n\`\`\`\n\n    ${block}\n\n\`${block}\`\n\n${block}\n${encodeInline({id:'r1',reply:'c1',by:''},'')}\n`;
 const doc=parseInline(source);assert.deepEqual(doc.records.map(r=>r.id),['c1','r1']);assert.equal(doc.diagnostics.length,0);
});
test('quote search never locates itself or spans a comment block',()=>{
 const text=create('同一结论\n','正文',{kind:'exact',exact:'同一结论'}), doc=parseInline(text);
 assert.equal(locateInline(doc,{kind:'exact',exact:'同一结论'}).kind,'located');
 assert.equal(locateInline(parseInline(text.replace('同一结论\n','删除\n')),{kind:'exact',exact:'同一结论'}).kind,'missing');
 assert.throws(()=>captureInline(doc,{start:0,end:text.length}),/评论数据/);
});
test('safe insertion preserves lists, tables and fenced content; refuses unclosed fences',()=>{
 for(const source of ['- 第一项\n- 第二项\n','| 项目 | 值 |\n| --- | --- |\n| 第一项 | 第二项 |\n','```ts\nconst value = "第二项";\n```\n']){
  const start=source.indexOf('第二项'), doc=parseInline(source), selector=captureInline(doc,{start,end:start+3});
  const result=create(source,'说明。',selector);assert.equal(parseInline(result).records.length,2);assert.ok(result.indexOf('<!--')>source.lastIndexOf('第二项'));
  if(source.startsWith('```'))assert.ok(result.indexOf('<!--')>result.lastIndexOf('```'));
 }
 assert.throws(()=>create('```ts\nconst x=1;'),/未闭合/);
});
test('escaping is one-pass and targeted edits preserve unknown fields, BOM, CRLF and body whitespace',()=>{
 const body='  <!--、-->、--!>、&lt;、| 与 @by=example\r\n结尾  ';
 const block=encodeInline({id:'c1',status:'open',custom:'hello | "world"'},body,'\r\n');
 const source='\uFEFF# 标题\r\n\r\n'+block+'\r\n\r\n尾部\r\n';const doc=parseInline(source);
 assert.equal(doc.diagnostics.length,0);assert.equal(doc.records[0].body,body);
 const output=applyInlinePlan(source,statusInline(doc,'c1','addressed'));
 assert.equal(output,source.replace('status=open','status=addressed'));assert.equal(parseInline(output).records[0].attributes.custom,'hello | "world"');
});
test('rejects invalid identity/relations, old plans and ambiguous templates without changing source',()=>{
 for(const source of [
  '<!-- icomment:v1 id=c1 id=c2 | 正文 -->',
  '<!-- icomment:v1 id=c1 head="首" | 正文 -->',
  '<!-- icomment:v9 id=c1 | 正文 -->',
  '<!-- icomment:v1 id=c1 |  -->',
  '<!-- icomment:v1 id=r1 reply=missing | 回复 -->',
  '<!-- icomment:v1 id=c1 | 正文 -->\n<!-- icomment:v1 id=c1 | 重复 -->',
  '<!-- icomment:v1 id=c1 | 正文',
  '<<<<<<< ours\n=======\n>>>>>>> theirs',
 ]){const doc=parseInline(source);assert.ok(doc.diagnostics.length,source);assert.throws(()=>createInline(doc,{id:'new',templateId:'rnew',body:'正文',selector:{kind:'file'}}));}
 const source=create('原文\n'), doc=parseInline(source), plan=statusInline(doc,'c1','resolved');assert.throws(()=>applyInlinePlan(source+'变化',plan),/原文已变化/);
 const duplicates=source+'\n'+encodeInline({id:'r2',reply:'c1'},'');assert.throws(()=>replyInline(parseInline(duplicates),{id:'r3',reply:'c1',body:'回复'}),/多个空回复/);
});
test('limits are visible and long body does not create a short-comment template',()=>{
 const large=parseInline('x'.repeat(2_000_001));assert.equal(large.complete,false);assert.equal(locateInline(large,{kind:'exact',exact:'x'}).kind,'limited');
 const output=create('原文\n','第一段\n\n第二段');assert.equal(parseInline(output).records.length,1);assert.equal(parseInline(output).records[0].body,'第一段\n\n第二段');
});
test('existing sole short opinion gains a template on explicit state edit, once; mixed raw HTML remains unwritable',()=>{
 const source='原文\n\n<!-- icomment:v1 id=c1 | 待补充。 -->\n';
 const output=applyInlinePlan(source,statusInline(parseInline(source),'c1','addressed','r1'));assert.equal(parseInline(output).records.length,2);
 const again=applyInlinePlan(output,statusInline(parseInline(output),'c1','resolved','r2'));assert.equal(parseInline(again).records.length,2);
 const bad=parseInline('<div>\n<!-- icomment:v1 id=c1 | 原意见 -->\n</div>');assert.ok(bad.diagnostics.length);assert.equal(bad.excluded.length,1);
 assert.throws(()=>create('---\ntitle: unclosed'),/front matter/);
});
test('LF reply input normalizes to the original CRLF buffer without losing Markdown paragraphs',()=>{
 const source=create('原文\r\n');const plan=replyInline(parseInline(source),{id:'new',reply:'c1',body:'第一段\n\n第二段'});
 const output=applyInlinePlan(source,plan);assert.ok(!/(?<!\r)\n/.test(output));assert.equal(parseInline(output).records[1].body,'第一段\r\n\r\n第二段');
});
