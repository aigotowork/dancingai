// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {pickHtmlElement} from '../../src/context-workspace/html/picker.js';

const cleanups: (() => void)[] = [];
afterEach(() => {cleanups.splice(0).forEach(dispose => dispose()); document.body.replaceChildren();});
function fixture() {
  const button = document.createElement('button'), sibling = document.createElement('div');
  document.body.append(button, sibling);
  const callbacks = {onHover: vi.fn(), onSelect: vi.fn(), onCancel: vi.fn()};
  const picker = pickHtmlElement(document, callbacks);cleanups.push(() => picker.dispose());
  button.dispatchEvent(new MouseEvent('pointermove', {bubbles: true}));
  return {button, sibling, ...callbacks};
}
it('clears hover on leaving the Document while keeping selection armed for returning', () => {
  const {button, onHover, onCancel} = fixture();
  expect(onHover).toHaveBeenLastCalledWith(button);
  button.dispatchEvent(new MouseEvent('pointerout', {bubbles: true, relatedTarget: null}));
  expect(onHover).toHaveBeenLastCalledWith(undefined);expect(onCancel).not.toHaveBeenCalled();
  button.dispatchEvent(new MouseEvent('pointermove', {bubbles: true}));
  expect(onHover).toHaveBeenLastCalledWith(button);
});
it('keeps hover during an ordinary move within the same Document', () => {
  const {button, sibling, onHover} = fixture();
  button.dispatchEvent(new MouseEvent('pointerout', {bubbles: true, relatedTarget: sibling}));
  expect(onHover).toHaveBeenCalledTimes(1);
});
it('hands hover to iframe contents without losing the explicit iframe border click', () => {
  const {button, onHover, onSelect, onCancel} = fixture();
  const frame = document.createElement('iframe');document.body.append(frame);
  button.dispatchEvent(new MouseEvent('pointerout', {bubbles: true, relatedTarget: frame}));
  expect(onHover).toHaveBeenLastCalledWith(undefined);expect(onCancel).not.toHaveBeenCalled();
  frame.dispatchEvent(new MouseEvent('pointermove', {bubbles: true}));
  expect(onHover).toHaveBeenLastCalledWith(undefined);
  frame.click();expect(onSelect.mock.calls[0]![0]).toBe(frame);
});
it('leaves a confirmed selection intact when the mouse later enters another Document', () => {
  const {button, onSelect, onHover} = fixture();
  button.click();expect(onSelect).toHaveBeenCalledOnce();onHover.mockClear();
  button.dispatchEvent(new MouseEvent('pointerout', {bubbles: true, relatedTarget: null}));
  window.dispatchEvent(new Event('blur'));
  expect(onHover).not.toHaveBeenCalled();
});
