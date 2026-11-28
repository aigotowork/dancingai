/** Small discovery views derived from the original Page operations. */
import type {BrowserPageDiscovery} from '@dancingai/inspection/objects/browser';
import type {DancingaiPageClient} from './publication.js';

export function describeBrowserPage(page: DancingaiPageClient, webMcp: BrowserPageDiscovery['webMcp']): BrowserPageDiscovery {
  const {apiVersion, documentId, current} = page.getStatus();
  const groups = new Map<string, {name: string; total: number; available: number}>();
  for (const operation of page.describe({schemas: false}).operations) {
    const name = operation.path[0]!;
    const group = groups.get(name) ?? {name, total: 0, available: 0};
    group.total++;
    if (operation.availability.status === 'available') group.available++;
    groups.set(name, group);
  }
  return {apiVersion, documentId, current, catalog: [...groups.values()], webMcp};
}
