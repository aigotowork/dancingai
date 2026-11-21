import { installDesignBrowser } from './controller.js';
import { mountDesignBrowserShell } from './shell/mount.js';
import type { DesignPublicationSource } from './contracts.js';
export * from './index.js';

// Captured synchronously: document.currentScript is not retained after this classic entry runs.
const script = document.currentScript;
if (script?.hasAttribute('data-inspection-auto')) {
  const url = script.getAttribute('data-inspection-manifest');
  const id = script.getAttribute('data-inspection-inline');
  const resourceBaseUrl = script.getAttribute('data-inspection-resource-base');
  const source: DesignPublicationSource | undefined = url ? { kind: 'url', url } : id ? { kind: 'script', id, ...(resourceBaseUrl ? { resourceBaseUrl } : {}) } : undefined;
  const controller = installDesignBrowser(source ? { source } : {});
  if (script.getAttribute('data-inspection-shell') !== 'false') mountDesignBrowserShell(controller);
}
