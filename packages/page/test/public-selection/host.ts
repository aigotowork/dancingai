/** Public composition: one local owner lends presentation to its real full Page enhancement. */
import {mountLocalInspectionPage, type InspectionPageEnhancementHost} from '@dancingai/inspection-page/local';
import type {InspectionPageMount, MountInspectionPageOptions, mountInspectionPage} from '@dancingai/inspection-page';

declare global {interface Window {publicSelectionMount?: InspectionPageMount;}}

export default function mountPublicSelectionHost(
  bridge: Parameters<typeof mountInspectionPage>[0], options: MountInspectionPageOptions,
) {
  if (window.publicSelectionMount) throw new Error('Expected one public full Page mount');
  let full: InspectionPageMount | undefined, active: InspectionPageEnhancementHost | undefined, disposed = false;
  const local = mountLocalInspectionPage({service: false, enhancements: [{
    id: 'public-selection', label: '完整检查',
    async open(host) {
      if (!await host.editor()) throw new Error('The original local editor is not available to this host');
      if (disposed || host.signal.aborted) return;
      const release = host.takePresentation();
      active = host;
      let stopped = false;
      const stop = () => {
        if (stopped) return; stopped = true;
        if (active === host) active = undefined;
        full?.suspend(); release();
      };
      const cleanup = () => {host.signal.removeEventListener('abort', stop); stop();};
      host.signal.addEventListener('abort', stop, {once: true});
      try {
        const module = full ? undefined : await import('@dancingai/inspection-page');
        if (disposed || host.signal.aborted) {cleanup(); return;}
        if (!full) {
          full = module!.mountInspectionPage(bridge, {...options, document: host.document, parent: host.container,
            onClose: () => active?.close()});
          window.publicSelectionMount = full;
          void full.ready.catch(error => {if (!disposed && !host.signal.aborted) host.report(String(error));});
        } else full.open();
        return cleanup;
      } catch (error) {cleanup(); throw error;}
    },
  }]});
  return {element: local.element, dispose() {
    if (disposed) return; disposed = true;
    try {local.dispose();} finally {
      if (window.publicSelectionMount === full) delete window.publicSelectionMount;
      full?.dispose();
    }
  }};
}
