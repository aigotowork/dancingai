/** Repository test-only original page-review samples; copies pinned bytes and never imports a producer. */
import {fileURLToPath} from 'node:url';
import {copyClosedFixture} from '../../../feedback/test/history-reading/closed-fixture.mjs';
const pins = {unknown: '14e60c0f83630b0cc4a5b81a3a93683b9f8e60de839c104edf1da691436177cb', committed: '84cf2e42d7df588288f0fc9fbd0ae1cfae6a436e6acc2c8a8fffe608ec837146'};
export function copyPageReviewFixture(destination, state) {
  if (!(state in pins)) throw Error('Select an explicitly frozen original delivery state.');
  return copyClosedFixture(fileURLToPath(new URL('./fixtures/original-page-review/'+state+'/', import.meta.url)), destination, pins[state]);
}
