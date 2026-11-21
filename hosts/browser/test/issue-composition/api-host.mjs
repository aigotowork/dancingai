/** Explicit Inspection-only common API for the saved-Issue browser scenario. */
import {join} from 'node:path';
import {createLocalInspectionBinding} from '@dancingai/api/inspection/node';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';

export async function createIssueApiHost({directory, extensionOrigin, runtimeOrigin}) {
  const projectId = 'browser-issue-inspection';
  const inspection = createLocalInspectionBinding({projectId, storageMode: 'persistent', storageDir: join(directory, 'inspection')});
  const host = await createLocalFeedbackApplication({roots: [], inspection,
    extensionOrigins: [extensionOrigin], runtimeOrigins: [runtimeOrigin]});
  try {
    const origin = await host.start();
    return {projectId, origin, clientWsUrl: origin.replace('http:', 'ws:') + '/client', runtimeWsUrl: origin.replace('http:', 'ws:') + '/runtime',
      async stop() {await host.close(); return host.whenClosed();}};
  } catch (error) {await host.close(); await host.whenClosed(); throw error;}
}
