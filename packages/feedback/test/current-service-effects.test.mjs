import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openFileFeedbackStore, resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import {openSqliteFeedbackStore} from '@dancingai/feedback/storage/sqlite';
import {composeFeedbackCreation, composeFeedbackRecords} from '../dist/services/index.js';

const references = {reference: (_owner, ref) => ref, authored: (_owner, ref) => ref};
const value = result => {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;};

for (const kind of ['files', 'sqlite']) {
  for (const lost of ['reservation', 'body']) {
    test(`${kind}: a thrown ${lost} result stays unknown, retains original effects and is never replayed`, async t => {
      const directory = await mkdtemp(join(tmpdir(), 'feedback-service-effects-'));
      const store = kind === 'files'
        ? openFileFeedbackStore(await resolveFileFeedbackWorkspace({cwd: directory, configFile: false}))
        : await openSqliteFeedbackStore({database: join(directory, 'feedback.sqlite')});
      t.after(async () => {await store.close?.(); await rm(directory, {recursive: true, force: true});});
      const root = kind === 'files' ? 'root.yaml' : 'root';
      const reply = number => kind === 'files' ? `reply-${number}.yaml` : `reply-${number}`;
      value(await store.create({address: root, metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}, content: 'Original opinion.'}));
      let updates = 0, creates = 0;
      const writer = {
        async update(address, patch) {
          updates++;
          const result = await store.update(address, patch);
          if (lost === 'reservation') {value(result); throw new Error('Lost reservation result.');}
          return result;
        },
        async create(record) {
          creates++;
          const result = await store.create(record);
          if (lost === 'body') {value(result); throw new Error('Lost body result.');}
          return result;
        },
        remove: address => store.remove(address),
      };
      const service = composeFeedbackRecords({reader: store, writer, queries: {}, references});
      const placement = {annotation: () => root, reply: (_root, sequence) => reply(sequence), resource() {throw new Error('Not used.');}, collection: () => undefined};
      const creation = composeFeedbackCreation({reader: store, writer, service, references, placement});
      const result = await creation.createReply({to: root, content: 'One original reply.'});
      assert.equal(result.ok, false);
      assert.equal(result.effect, 'unknown');
      assert.equal(result.error.code, 'io_error');
      assert.equal(result.error.address, lost === 'reservation' ? root : reply(1));
      assert.equal(updates, 1); assert.equal(creates, lost === 'body' ? 1 : 0);
      const retained = value(await store.read(root));
      assert.equal(retained.metadata.next_reply, 2); assert.equal(retained.metadata.status, 'open');
      if (lost === 'body') {
        const body = value(await store.read(reply(1)));
        assert.equal(body.metadata.sequence, 1); assert.equal(body.metadata.reply_to, root);
      } else assert.equal((await store.read(reply(1))).ok, false);
    });
  }
}
