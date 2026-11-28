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
  frame.dispatchEvent(new MouseEvent('pointermove', {bubbles: true, composed: true}));
  expect(onHover).toHaveBeenLastCalledWith(undefined);
  dispatchPointer(frame,'pointerdown',1);dispatchPointer(frame,'pointerup',1);
  expect(onSelect.mock.calls[0]![0]).toBe(frame);
});
it('leaves a confirmed selection intact when the mouse later enters another Document', () => {
  const {button, onSelect, onHover} = fixture();
  dispatchPointer(button,'pointerdown',2);dispatchPointer(button,'pointerup',2);expect(onSelect).toHaveBeenCalledOnce();onHover.mockClear();
  button.dispatchEvent(new MouseEvent('pointerout', {bubbles: true, relatedTarget: null}));
  window.dispatchEvent(new Event('blur'));
  expect(onHover).not.toHaveBeenCalled();
});

function dispatchPointer(target: Element,type: string,pointerId:number) {
  const event=new MouseEvent(type,{bubbles:true,cancelable:true,composed:true,clientX:10,clientY:10});
  Object.defineProperties(event,{pointerId:{value:pointerId},pointerType:{value:'mouse'},isPrimary:{value:true},button:{value:0}});
  target.dispatchEvent(event);return event;
}

it('consumes an unpickable shadow pointer gesture without leaking activation',()=>{
  const host=document.createElement('div'),shadow=host.attachShadow({mode:'open'}),target=document.createElement('button');
  shadow.append(target);document.body.append(host);
  const business=vi.fn(),selected=vi.fn(),onCancel=vi.fn();target.addEventListener('click',business);
  const picker=pickHtmlElement(document,{onHover:vi.fn(),onSelect:selected,onCancel});cleanups.push(()=>picker.dispose());
  const pointer=(type:string,id:number)=>{const event=new MouseEvent(type,{bubbles:true,cancelable:true,composed:true,clientX:10,clientY:10});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'},isPrimary:{value:true}});target.dispatchEvent(event);return event;};
  const down=pointer('pointerdown',4);
  const up=pointer('pointerup',4);
  const click=new MouseEvent('click',{bubbles:true,cancelable:true,composed:true,detail:1});target.dispatchEvent(click);
  expect(down.defaultPrevented).toBe(true);expect(up.defaultPrevented).toBe(true);expect(click.defaultPrevented).toBe(true);
  expect(selected).not.toHaveBeenCalled();expect(business).not.toHaveBeenCalled();
  picker.dispose();target.click();expect(business).toHaveBeenCalledOnce();expect(onCancel).not.toHaveBeenCalled();
});
