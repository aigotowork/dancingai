/** Lazy owner-side mounting rendezvous; no persistence read until a show/add intent wins ownership. */
import type {ContextComposer} from '../feedback-ui/context-composer/index.js';
export function createComposerOwner() {
  let composer: ContextComposer | null = null, disposed = false;
  let open: (() => void) | undefined;
  const waiting = new Set<(value: ContextComposer | null) => void>();
  async function resolve(): Promise<ContextComposer | null> {
    const value = composer ?? await new Promise<ContextComposer | null>(resolve => waiting.add(resolve));
    return value && await value.ready && !disposed ? value : null;
  }
  return {
    setOpen(callback: () => void) {open = callback;},
    attach(value: ContextComposer | null) {
      composer = value;
      if (value) {for (const resolve of waiting) resolve(value); waiting.clear();}
    },
    async show(): Promise<ContextComposer | null> {
      if (disposed) return null;
      open?.();
      const value = await resolve();
      if (!value) return null;
      value.show(); return value;
    },
    async ensure(): Promise<ContextComposer | null> {
      if (disposed) return null;
      if (!composer) open?.();
      return resolve();
    },
    dispose() {disposed = true; composer = null; open = undefined; for (const resolve of waiting) resolve(null); waiting.clear();},
  };
}
export type ComposerOwner = ReturnType<typeof createComposerOwner>;
