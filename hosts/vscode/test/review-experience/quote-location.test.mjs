import assert from 'node:assert/strict';
import test from 'node:test';
import {locateQuote} from '../../dist/file-feedback/experience/quote-location.js';
test('unique text context locates only its actual range; ambiguity never picks a line',()=>{
 const quote={type:'text-quote',exact:'same',prefix:'B ',suffix:' end'};
 assert.deepEqual(locateQuote('A same end\nB same end',[quote]),{kind:'located',start:13,end:17});
 assert.deepEqual(locateQuote('same same',[{type:'text-quote',exact:'same'}]),{kind:'ambiguous'});
 assert.deepEqual(locateQuote('changed',[quote]),{kind:'missing'});
 assert.deepEqual(locateQuote('source',undefined),{kind:'whole'});
});
