/** Optional injection: the SDK owns its UI, picker, editor and Document lifetime. */
import {mountLocalInspectionPage} from '@dancingai/inspection-page/local';

if (new URLSearchParams(location.search).get('dancingai') !== 'false') {
  const inspection = mountLocalInspectionPage({initiallyOpen: true, service: {autoConnect: true}});
  await inspection.ready;
}
