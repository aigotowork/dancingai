/** Connect the actual admitted Document to the common Feedback/Context service. */
import {mountInspectionPage} from '@dancingai/inspection-page';
import {discoverFeedbackService, openFeedbackClient} from '@dancingai/api/feedback';
import {createContextClient} from '@dancingai/api/context';
export default function mountPage(bridge, options) {
  const document = globalThis.document, parent = document.createElement('div');
  const url = document.location.href;
  document.body.append(parent);
  const lifetime = new AbortController();
  let mount, disposed = false;
  const listeners = new Set();
  const current = () => {
    return !disposed && document.location.href === url;
  };
  const unsubscribe = bridge.subscribe(() => {for (const listener of listeners) listener();});
  const ready = (async () => {
    const endpoint = new URL(options.serverUrl); endpoint.protocol = endpoint.protocol === 'wss:' ? 'https:' : 'http:';
    const address = {endpoint: endpoint.origin + '/', signal: lifetime.signal};
    const discovery = await discoverFeedbackService(address);
    const client = await openFeedbackClient({...address, serverId: discovery.server.id, expectedActorId: discovery.actor.id});
    if (!current()) throw new Error('原页面连接已变化，请重新打开工具。');
    mount = mountInspectionPage(bridge, {...options, parent,
      feedbackService: {client, managementUrl: endpoint.origin + '/ui/', isCurrent: current, subscribe(listener) {listeners.add(listener); return () => listeners.delete(listener);}},
      async contextRetention(capture, signal) {
        if (!current()) throw new Error('原页面已结束。');
        const response = await createContextClient({...address, signal: AbortSignal.any([signal, lifetime.signal]), expectedActorId: discovery.actor.id}).importCapture({capture});
        return response.result.state === 'saved' ? {...response.result, reference: {...response.result.reference, readUrl: response.readUrl}} : response.result;
      },
    });
    await mount.ready;
    if (current()) mount.open();
  })();
  return {element: parent, ready, open() {mount?.open();}, dispose() {
    if (disposed) return; disposed = true;
    for (const listener of listeners) listener();
    lifetime.abort(); unsubscribe(); mount?.dispose(); parent.remove(); listeners.clear();
  }};
}
