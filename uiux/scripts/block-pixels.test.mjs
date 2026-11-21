import assert from 'node:assert/strict';
import test from 'node:test';
import {comparePixels} from './block-pixels.mjs';
function image(width=48,height=48) {
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  for(let y=10;y<25;y++)for(let x=12;x<30;x++){const i=(y*width+x)*4;data.set([40+x,50+y,120,255],i);}
  return {width,height,data};
}
test('identical pixels need no alignment',()=>{const a=image(),r=comparePixels(a,a);assert.equal(r.raw.ratio,0);assert.deepEqual(r.offset,{x:0,y:0});});
test('translation is reported; uncovered edges remain differences',()=>{
  const a=image(),b=image();b.data.fill(255);
  for(let y=0;y<a.height;y++)for(let x=0;x<a.width-2;x++)b.data.set(a.data.subarray((y*a.width+x)*4,(y*a.width+x)*4+4),(y*a.width+x+2)*4);
  const r=comparePixels(a,b,{shift:4});assert.deepEqual(r.offset,{x:-2,y:0});assert.equal(r.aligned.overlapMean,0);assert(r.raw.overlapMean>0);assert(r.aligned.ratio>0);assert.equal(r.aligned.width,50);
});
test('size changes remain visible and are never rescaled',()=>{const r=comparePixels(image(),image(56,48),{shift:0});assert.equal(r.candidateSize.width,56);assert(r.raw.ratio>0);assert.equal(r.aligned.width,56);});
test('removing a control produces a located difference',()=>{const a=image(),b=image();b.data.fill(255);const r=comparePixels(a,b,{shift:0});assert(r.raw.ratio>0);assert.deepEqual(r.raw.bounds,{left:12,top:10,right:30,bottom:25});});
