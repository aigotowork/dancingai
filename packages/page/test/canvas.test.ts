import {describe, expect, it, vi} from 'vitest';
import {registerCanvasScene, canvasScenes} from '../../inspection/src/runtime/canvas/registry.js';
import {properties} from '../../inspection/src/runtime/canvas/objects.js';
import {captureCanvasImage} from '../src/canvas/capture.js';
import {addCanvasFeedback} from '../src/canvas/feedback.js';
import type {PageFeedbackSession} from '../src/feedback-session/adapter.js';
import type {CanvasInspectionAdapter} from '../../inspection/src/runtime/canvas/contracts.js';

function fixture() {
  const element = document.createElement('canvas'); document.body.append(element);
  const adapter: CanvasInspectionAdapter = {element, kind: 'konva', isCurrent: () => element.isConnected,
    inventory: () => ({nodes: [], truncated: false}), hitTest: () => 'object-1',
    read: () => ({node: {id: 'object-1', label: '矩形', type: 'Rect'}, properties: {fill: 'red'}, gaps: []}),
    screenshot: () => {throw Error('tainted canvas');}};
  const lease = registerCanvasScene(adapter);
  return {adapter, lease, cleanup() {lease.dispose(); element.remove();}};
}
describe('Canvas observation lifetime and frozen feedback', () => {
  it('registration is unique, disposal withdraws only the observer', () => {
    const value = fixture();
    try {
      expect(() => registerCanvasScene(value.adapter)).toThrow('已注册');
      expect(canvasScenes(document)).toContain(value.lease.scene);
      value.lease.dispose(); value.lease.dispose();
      expect(value.lease.scene.isCurrent()).toBe(false);
      expect(value.adapter.element.isConnected).toBe(true);
      const replacement = registerCanvasScene(value.adapter);
      expect(replacement.scene.id).not.toBe(value.lease.scene.id); replacement.dispose();
    } finally {value.cleanup();}
  });
  it('detached canvases immediately lose currentness', () => {
    const value = fixture();
    try {value.adapter.element.remove(); expect(value.lease.scene.isCurrent()).toBe(false);} finally {value.cleanup();}
  });
  it('observes bounded properties without invoking getters or following cycles', () => {
    const getter = vi.fn(() => 'private'), value: Record<string, unknown> = {text: 'x'.repeat(3000)};
    Object.defineProperty(value, 'computed', {get: getter, enumerable: true}); value.self = value;
    expect(properties(value)).toEqual({text: 'x'.repeat(2000), computed: '[accessor]', self: '[circular]'});
    expect(getter).not.toHaveBeenCalled();
  });
  it('retains actual object facts when pixels are unavailable', async () => {
    const value = fixture(), callNotes = vi.fn(async () => null);
    try {
      await addCanvasFeedback({callNotes} as unknown as PageFeedbackSession, value.lease.scene, 'object-1');
      const [method, input] = callNotes.mock.calls[0] as unknown as [string, {resource: {base64: string}}];
      const snapshot = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(input.resource.base64), value => value.charCodeAt(0))));
      expect(method).toBe('addResource'); expect(snapshot.properties.fill).toBe('red');
      expect(snapshot.page.url).toBe(document.location.href); expect(snapshot.screenshot).toBeUndefined();
      expect(snapshot.gaps.join(' ')).toContain('无法读取');
    } finally {value.cleanup();}
  });
  it('does not dispatch a resource if screenshot acquisition deletes the object', async () => {
    const value = fixture(), callNotes = vi.fn();
    try {
      value.adapter.screenshot = () => {value.adapter.read = () => undefined; return 'data:image/png;base64,AAAA';};
      await expect(addCanvasFeedback({callNotes} as unknown as PageFeedbackSession, value.lease.scene, 'object-1')).rejects.toThrow('已结束');
      expect(callNotes).not.toHaveBeenCalled();
    } finally {value.cleanup();}
  });
  it('revokes a pending asynchronous screenshot after unregistering', async () => {
    const value = fixture(), callNotes = vi.fn(); let complete!: (image: string) => void;
    try {
      value.adapter.screenshot = () => new Promise(resolve => {complete = resolve;});
      const pending = addCanvasFeedback({callNotes} as unknown as PageFeedbackSession, value.lease.scene, 'object-1');
      value.lease.dispose(); complete('data:image/png;base64,AAAA');
      await expect(pending).rejects.toThrow('已结束'); expect(callNotes).not.toHaveBeenCalled();
    } finally {value.cleanup();}
  });
});

describe('Canvas raster feedback material', () => {
  it('keeps original PNG bytes and source page separately from object JSON', async () => {
    const value = fixture();
    try {
      value.adapter.screenshot = async () => 'data:image/png;base64,iVBORw0KGgo=';
      const image = await captureCanvasImage(value.lease.scene, 'object-1');
      expect(image).toMatchObject({source:'file', mediaType:'image/png',base64:'iVBORw0KGgo=',page:{url:document.location.href}});
    } finally {value.cleanup();}
  });
  it('does not manufacture raster material on a tainted canvas or invalid format', async () => {
    const value = fixture();
    try {
      await expect(captureCanvasImage(value.lease.scene,'object-1')).rejects.toThrow('tainted');
      value.adapter.screenshot = () => 'data:text/html;base64,AAAA';
      await expect(captureCanvasImage(value.lease.scene,'object-1')).rejects.toThrow('格式');
    } finally {value.cleanup();}
  });
  it('rejects asynchronous pixels from a revoked scene', async () => {
    const value = fixture(); let complete!: (image:string) => void;
    try {
      value.adapter.screenshot = () => new Promise(resolve => {complete = resolve;});
      const pending = captureCanvasImage(value.lease.scene,'object-1');
      value.lease.dispose(); complete('data:image/png;base64,iVBORw0KGgo=');
      await expect(pending).rejects.toThrow('已结束');
    } finally {value.cleanup();}
  });
});
