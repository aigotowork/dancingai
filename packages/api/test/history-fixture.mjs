/** Pinned original provider copies for API readers; normal tests never load a legacy producer. */
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {copyClosedFixture, fixtureInventory} from '../../feedback/test/history-reading/closed-fixture.mjs';
const pins={sqlite:'5968d71d1edf1a9cddf81bcdf89263bd2097b86f799201e4003d3f80e736550d',filesystem:'ee22f1a0d89e42bcf752b5c1961d4cd07a6921333757ad9d4035cc6696d486a3'};
export async function historyFixture(t,backend='sqlite') {
  assert.ok(Object.hasOwn(pins,backend));
  const directory=await mkdtemp(join(tmpdir(),'api-history-')),source=fileURLToPath(new URL('../../feedback/test/history-reading/fixtures/'+backend+'/',import.meta.url));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const expected=await copyClosedFixture(source,directory,pins[backend]),dataDirectory=join(directory,'store');
  const originalFiles=await fixtureInventory(source),copyFiles=await fixtureInventory(dataDirectory);
  const {originalTarget,f}=expected;
  assert.equal(originalTarget.backend,backend);assert.equal(originalTarget.projectId,f.scope.projectId);
  return {directory,dataDirectory,expected,
    input:{sourceId:'original-copy',backend,dataDirectory,projectId:originalTarget.projectId},
    // Original target remains distinct from the relocated, closed reading copy.
    target:{backend,dataDir:originalTarget.dataDirectory,projectId:originalTarget.projectId,actor:f.scope.actor},
    reviewAddress:{kind:'review',id:f.review.reviewId,version:f.review.version},
    receiptKey:{projectId:originalTarget.projectId,actorId:f.scope.actor.actorId,operation:'recordResolution',clientMutationId:'verified'},
    async assertUnchanged() {assert.deepEqual(await fixtureInventory(source),originalFiles);assert.deepEqual(await fixtureInventory(dataDirectory),copyFiles);},
  };
}
