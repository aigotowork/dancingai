/** Normal focused tests consume finite retained original bytes; no original writers are imported. */
import {mkdtemp, mkdir, realpath, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {copyClosedFixture} from '../../../packages/feedback/test/history-reading/closed-fixture.mjs';
export async function closedFocusedFixture(t) {
  const source = fileURLToPath(new URL('./fixtures/original-focused/', import.meta.url));
  const root = await realpath(await mkdtemp(join(tmpdir(), 'focused-original-copy-'))); t.after(() => rm(root, {recursive: true, force: true}));
  const expected = await copyClosedFixture(source, root, '697e45079f05ced19483ca94c7b2d6b4d7a7227e8729dd6156038e996928021b');
  const current = join(root, 'current'); await mkdir(current);
  return {...expected, root, current, copy: join(root, 'store'), journal: join(root, 'journal'), originalStore: join(source, 'store'), originalJournal: join(source, 'journal')};
}
