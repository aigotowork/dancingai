/** Compile the emitted public Browser host without skipping imported declaration checks. */
import type {BrowserProjectHost} from '@icomment/sources/browser/project';
import type {CaptureDeliveryOutcome} from '@icomment/sources/delivery';
declare const host: BrowserProjectHost;
export const dispatch: Promise<CaptureDeliveryOutcome> = host.dispatch('original-id');
export const recovery: Promise<CaptureDeliveryOutcome> = host.recover('original-id');
