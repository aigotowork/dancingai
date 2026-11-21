// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import type {createBrowserReactObserver} from '@dancingai/inspection/react';
import {captureLocalReactImage} from '../src/local/react-image.js';
const screenshot = vi.hoisted(() => vi.fn());
vi.mock('../src/screenshot-provider.js', () => ({captureDocumentScreenshot: screenshot}));
afterEach(() => {vi.restoreAllMocks(); screenshot.mockReset(); document.body.replaceChildren();});
it('rejects an already cancelled component screenshot before reading the observer', async () => {
  const abort = new AbortController(); abort.abort(); const read = vi.fn();
  await expect(captureLocalReactImage(document, {read} as unknown as ReturnType<typeof createBrowserReactObserver>, 'actor', abort.signal)).rejects.toMatchObject({name: 'AbortError'});
  expect(read).not.toHaveBeenCalled(); expect(screenshot).not.toHaveBeenCalled();
});
it('passes cancellation to the screenshot owner and restores tool visibility after a late image', async () => {
  const tool = document.createElement('div'); tool.dataset.dancingaiOverlayRoot = 'test'; document.body.append(tool);
  tool.style.setProperty('visibility', 'visible', 'important');
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {queueMicrotask(() => callback(0)); return 1;});
  const observer = {read: () => ({component: {id: 'actor', displayName: 'Actor'}}), explore: () => ({boxes: [{componentId: 'actor', box: {x: 0, y: 0, width: 50, height: 50}}]})} as unknown as ReturnType<typeof createBrowserReactObserver>;
  let finish!: (value: unknown) => void;
  screenshot.mockImplementation(() => new Promise(resolve => {finish = resolve;}));
  const abort = new AbortController(), pending = captureLocalReactImage(document, observer, 'actor', abort.signal);
  await vi.waitFor(() => expect(screenshot).toHaveBeenCalledTimes(1));
  expect(screenshot.mock.calls[0]![1].signal).toBe(abort.signal); expect(tool.style.visibility).toBe('hidden');
  abort.abort(); finish({status: 'captured', artifact: {mimeType: 'image/png', base64: 'AAAA'}});
  await expect(pending).rejects.toMatchObject({name: 'AbortError'});
  expect(tool.style.visibility).toBe('visible'); expect(tool.style.getPropertyPriority('visibility')).toBe('important');
});
