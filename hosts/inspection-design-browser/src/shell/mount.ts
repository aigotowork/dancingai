import type { DesignBrowserController, DesignBrowserShell, DesignBrowserShellOptions } from '../contracts.js';
import { createFieldnotesSurface } from './surface.js';
const shellKey = Symbol.for('harness.inspection-design-browser.shell.v1');
type ShellController = DesignBrowserController & { [shellKey]?: DesignBrowserShell };

export function mountDesignBrowserShell(controller: DesignBrowserController, options: DesignBrowserShellOptions = {}): DesignBrowserShell {
  const owner = controller as ShellController;
  if (owner[shellKey]) return owner[shellKey];
  if (controller.getState().status === 'disposed') throw new Error('Cannot mount a disposed design browser.');
  const container = options.container ?? controller.document.body ?? controller.document.documentElement;
  if (!container?.isConnected) throw new Error('A connected shell container is required.');
  const surface = createFieldnotesSurface(container.ownerDocument, container, 'panel', options.evidenceProvider, () => shell.dispose());
  let unsubscribe = () => {}, disposed = false;
  const shell: DesignBrowserShell = {
    element: surface.element, getViewState: surface.getViewState,
    dispose() {
      if (disposed) return; disposed = true; unsubscribe(); surface.dispose();
      if (owner[shellKey] === shell) delete owner[shellKey];
    },
  };
  owner[shellKey] = shell; surface.connect(controller);
  unsubscribe = controller.subscribe(state => { if (state.status === 'disposed') shell.dispose(); });
  return shell;
}
