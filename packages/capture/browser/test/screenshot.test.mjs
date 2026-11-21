import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const api = process.env.BROWSER_ARTIFACT_DIR
  ? await import(pathToFileURL(resolve(process.env.BROWSER_ARTIFACT_DIR, 'src/index.js')))
  : await import('@icomment/sources/browser');
const geometry = { width: 1000, height: 600, dpr: 2, scrollX: 12, scrollY: 300, visual: { width: 985, height: 600, scale: 1, offsetLeft: 0, offsetTop: 0 } };

test('measured image dimensions, scrollbar and desktop zoom determine coordinates', () => {
  const result = api.screenshotTransform(geometry, 2500, 1500, { x: 10.2, y: 20.4, width: 50.1, height: 40.2 });
  assert.equal(result.ok, true);
  assert.equal(result.value.scaleX, 2.5); assert.equal(result.value.scaleY, 2.5);
  assert.deepEqual(result.value.pixelCrop, { x: 25, y: 51, width: 126, height: 101 });
  assert.deepEqual(api.imageOverlay({ x: 20, y: 30, width: 10, height: 8 }, result.value), { x: 25, y: 24, width: 25, height: 20 });
});
test('unknown transforms and invalid explicit region intent are rejected', () => {
  for (const visual of [{ ...geometry.visual, scale: 1.25 }, { ...geometry.visual, offsetLeft: 10 }]) {
    assert.equal(api.screenshotTransform({ ...geometry, visual }, 2000, 1200).error.code, 'unsupported');
  }
  assert.equal(api.screenshotTransform(geometry, 2000, 700).error.code, 'unsupported');
  for (const rect of [{ x: -1, y: 0, width: 10, height: 10 }, { x: 990, y: 0, width: 11, height: 10 }, { x: 0, y: 0, width: 0, height: 10 }, { x: 0, y: NaN, width: 10, height: 10 }]) assert.equal(api.screenshotTransform(geometry, 2000, 1200, rect).error.code, 'invalid-input');
});
test('viewport coverage retains measured root and is independent of scroll position', () => {
  const value = api.screenshotTransform(geometry, 2000, 1200).value;
  assert.equal(value.root, 'viewport-css-px');
  assert.deepEqual(value.pixelCrop, { x: 0, y: 0, width: 2000, height: 1200 });
  assert.equal(value.geometry.scrollY, 300);
});

test('fractional desktop zoom keeps uniform scale after decoded-dimension verification',()=>{
  const observed={...geometry,width:960,height:1023,dpr:2.5,visual:{...geometry.visual,width:948,height:1023.200012}};
  const value=api.screenshotTransform(observed,2400,2558,{x:240,y:60,width:120,height:100}).value;
  assert.equal(value.scaleX,2.5);assert.equal(value.scaleY,2.5);
  assert.deepEqual(value.pixelCrop,{x:600,y:150,width:300,height:250});
});
