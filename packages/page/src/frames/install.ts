import {readInspectionPage} from '@icomment/sources/browser/context';
import type {InspectionFrameOptions} from './protocol.js';
import type {InspectionFeedbackServiceOptions} from '../local/contracts.js';
/** Child admission remains local: only same-origin public destination hints may be inherited, never headers/fetch/credentials. */
export async function installFramePage(document: Document, service?: false | InspectionFeedbackServiceOptions, frames?: false | InspectionFrameOptions) {
  const {mount} = await import('../browser/index.js');
  const hint = service && service.endpoint || frames && frames.serviceEndpoint;
  const endpoint = service !== false && hint ? new URL(hint, readInspectionPage(document).url).href : undefined;
  return mount({document, frames, ...(service === false ? {service: false} : {}), ...(endpoint ? {endpoint} : {})});
}
