// @vitest-environment jsdom
import {act, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach, expect, it, vi} from 'vitest';
import type {ReferenceImageDraft} from '@dancingai/inspection-contracts/protocol';
import {Attachments} from '../src/context-workspace/feedback-panel.js';
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
afterEach(() => vi.unstubAllGlobals());
it('retains echoed uploads and hidden drafts; releases replaced, removed and reset previews', async () => {
  let serial = 0;
  const create = vi.fn(() => `blob:test-${++serial}`), revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL {static createObjectURL = create; static revokeObjectURL = revoke;});
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({width: 32, height: 32, close() {}})));
  const initial: ReferenceImageDraft = {id: 'a', role: 'user-reference', name: 'a.png', mediaType: 'image/png', byteLength: 1, width: 32, height: 32, base64: 'YQ=='};
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host), onBusy = vi.fn();
  let reset!: (images: readonly ReferenceImageDraft[]) => void, hide!: (hidden: boolean) => void, disable!: (disabled: boolean) => void;
  function Harness() {
    const [images, setImages] = useState<readonly ReferenceImageDraft[]>([initial]);
    const [hidden, setHidden] = useState(false), [disabled, setDisabled] = useState(false);
    reset = setImages; hide = setHidden; disable = setDisabled;
    return <div hidden={hidden}><textarea aria-label="反馈正文"/><Attachments images={images} onChange={setImages} disabled={disabled} onBusy={onBusy}/></div>;
  }
  try {
    await act(async () => root.render(<Harness/>));
    const editor = host.querySelector('[data-reference-images]');
    expect(create).toHaveBeenCalledTimes(1); expect(revoke).not.toHaveBeenCalled();
    const src = () => host.querySelector('img')!.getAttribute('src');
    const first = src();
    await act(async () => hide(true)); await act(async () => hide(false));
    expect(host.querySelector('[data-reference-images]')).toBe(editor); expect(src()).toBe(first); expect(revoke).not.toHaveBeenCalled();
    const picker = host.querySelector('input[type=file]') as HTMLInputElement;
    const file = new File(['b'], 'b.png', {type: 'image/png'});
    Object.defineProperty(file, 'arrayBuffer', {value: async () => new Uint8Array([98]).buffer});
    Object.defineProperty(picker, 'files', {configurable: true, value: [file]});
    await act(async () => {picker.dispatchEvent(new Event('change', {bubbles: true}));});
    expect(host.querySelector('[data-reference-images]')).toBe(editor);
    expect(host.querySelectorAll('img')).toHaveLength(4);
    const live = [...host.querySelectorAll('img')].map(image => image.src);
    expect(live.every(url => !revoke.mock.calls.some(([revoked]) => revoked === url))).toBe(true);
    expect(revoke).toHaveBeenCalledWith(first);
    await act(async () => (host.querySelectorAll('[data-reference-images] button')[1] as HTMLButtonElement).click());
    expect(host.querySelectorAll('img')).toHaveLength(2);
    expect(host.textContent).not.toContain('a.png'); expect(host.textContent).toContain('b.png');
    for (const url of new Set(live)) expect(revoke).toHaveBeenCalledWith(url);
    const beforeReplacement = src();
    await act(async () => reset([{...initial, id: 'c', name: 'c.png'}]));
    expect(revoke).toHaveBeenCalledWith(beforeReplacement); expect(host.textContent).toContain('c.png');
    await act(async () => disable(true)); expect(picker.disabled).toBe(true);
    await act(async () => disable(false)); expect(picker.disabled).toBe(false);
    expect(host.querySelector('[data-reference-images]')).toBe(editor);
    const beforeReset = src();
    await act(async () => reset([]));
    expect(revoke).toHaveBeenCalledWith(beforeReset); expect(host.querySelector('img')).toBeNull();
    await act(async () => reset([initial]));
    const beforeUnmount = src();
    await act(async () => root.unmount());
    expect(revoke).toHaveBeenCalledWith(beforeUnmount);
    for (const result of create.mock.results) expect(revoke).toHaveBeenCalledWith(result.value);
  } finally {await act(async () => root.unmount()); host.remove();}
});
