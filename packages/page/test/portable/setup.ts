/** @aiPurpose Provide bounded jsdom adapters for Page interaction and lifecycle checks. */
/** jsdom checks host delegation; native top-layer/keyboard behavior has actual Chrome gates. */
import {beforeEach, vi} from 'vitest';
// Real Tool tooltips measure their trigger in Chrome. jsdom has no layout observer.
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {observe() {} unobserve() {} disconnect() {}});
});
vi.mock('@dancingai/ui/dom', async original => ({
  ...await original<typeof import('@dancingai/ui/dom')>(),
  bindAnchoredPopover: vi.fn(() => ({open: vi.fn(), close: vi.fn(), refresh: vi.fn(), dispose: vi.fn()})),
  createTransientNotice: vi.fn(() => ({show: vi.fn(), clear: vi.fn(), dispose: vi.fn()})),
  bindPanelShortcut: vi.fn(() => ({refresh: vi.fn(), dispose: vi.fn()})),
}));

// jsdom has no CSS.supports; these cases exercise lifecycle/copy, not CSS parsing.
Object.defineProperty(globalThis, 'CSS', {configurable: true, value: {supports: () => false}});

// Domain cases previously mocked the DOM binder. The shared React adapter owns that same
// native top-layer behavior now; its real lifecycle is exercised by the UI Chrome suite.
vi.mock('@dancingai/ui', async original => {
  const ui = await original<typeof import('@dancingai/ui')>();
  const {createElement} = await import('react');
  return {...ui, Popover: ({triggerRef, label, role='dialog', placement, active, open, onOpenChange, ...props}: import('@dancingai/ui').PopoverProps) =>
    createElement('div', {...props, role, 'aria-label':label, hidden:open === undefined ? true : !open})};
});
