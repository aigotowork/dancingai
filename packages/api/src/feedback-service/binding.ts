/** Bind the portable HTTP projection to a borrowed Node listener and its request lifetime. */
import {createServiceLayout, parseServiceEndpoint} from '../service/endpoint.js';
import {nodeHttpInput, sendNodeReply} from '../service/node-http.js';
import {createFeedbackHttp} from './http.js';
import type {FeedbackServiceBindingOptions, FeedbackServiceHostBinding} from './provider.js';
export type {FeedbackServiceBindingOptions, FeedbackServiceHostBinding, FeedbackServiceSpaceConfiguration, FeedbackActor, FeedbackObservationGrant} from './provider.js';

export function createFeedbackServiceBinding(options: FeedbackServiceBindingOptions): FeedbackServiceHostBinding & {interruptObservations(): void} {
  const configuration = {...options};
  const observations = new AbortController();
  const {provider, prefix, handle} = createFeedbackHttp(configuration), origins = new Set(options.allowedOrigins ?? []);
  return {
    interruptObservations() {observations.abort(new Error('Workbench service is stopping'));},
    bindEndpoint(value) {
      const endpoint = parseServiceEndpoint(value);
      if (createServiceLayout(endpoint).feedbackPath !== prefix || configuration.endpoint !== undefined && parseServiceEndpoint(configuration.endpoint).url !== endpoint.url) throw new TypeError('Feedback HTTP endpoint is already bound or differs from its route mount');
      configuration.endpoint = endpoint.url;
    },
    routes: [{path: prefix, match: 'prefix'}],
    allowsOrigin: value => origins.has(value),
    async handle(request, response) {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (!url.pathname.startsWith(prefix)) return false;
      const controller = new AbortController();
      const abort = () => controller.abort(new Error('HTTP request closed'));
      const closeResponse = () => {if (!response.writableEnded && !response.writableFinished) abort();};
      request.once('aborted', abort); response.once('close', closeResponse);
      try {
        const signal = url.pathname === prefix + 'observe-current'
          ? AbortSignal.any([observations.signal, controller.signal]) : controller.signal;
        const reply = await handle(url, nodeHttpInput(request), () => options.actor(request), signal);
        if (reply && !controller.signal.aborted) sendNodeReply(response, reply);
        return true;
      } finally {request.removeListener('aborted', abort); response.removeListener('close', closeResponse);}
    },
    stopAdmission: provider.stopAdmission, whenDrained: provider.whenDrained, dispose: provider.dispose,
  };
}
