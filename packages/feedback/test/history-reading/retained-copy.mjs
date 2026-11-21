/** Read one explicitly chosen retained stopped store through an isolated copy; original bytes are inventoried before and after. */
import assert from 'node:assert/strict';
import {cp, mkdtemp, readdir, readFile, rm, writeFile, mkdir, lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {join, isAbsolute} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {openFeedbackHistory} from '@dancingai/feedback/history-reading/node';
const [source, output] = process.argv.slice(2);
if (!source || !output || !isAbsolute(source) || !isAbsolute(output)) throw new Error('Supply absolute retained stopped SQLite root and evidence JSON path.');
async function inventory(root) {
  const rows = [];
  async function visit(path, prefix = '') {for (const item of await readdir(path, {withFileTypes: true})) {const rel = prefix + item.name, p = join(path, item.name); assert.equal(item.isSymbolicLink(), false); if (item.isDirectory()) await visit(p, rel + '/'); else {const info = await lstat(p); assert.ok(info.isFile() && info.size < 64 * 1024 * 1024); rows.push({path: rel, bytes: info.size, sha256: createHash('sha256').update(await readFile(p)).digest('hex')});}}}
  await visit(root); return rows.sort((a, b) => a.path.localeCompare(b.path));
}
const original = await inventory(source), temporary = await mkdtemp(join(tmpdir(), 'retained-feedback-history-')), copy = join(temporary, 'copy');
const report = {source, copied: true, original, projects: [], bytes: [], gaps: []};
try {
  await cp(source, copy, {recursive: true});
  const sql = new DatabaseSync(pathToFileURL(join(copy, 'metadata.sqlite')).href + '?immutable=1', {readOnly: true});
  let projects, expected;
  try {projects = sql.prepare('SELECT project_id FROM projects').all(); expected = sql.prepare('SELECT project_id,kind,id,version,data FROM records').all();} finally {sql.close();}
  for (const project of projects) {
    const opened = await openFeedbackHistory({sourceId: 'retained-stopped-copy', backend: 'sqlite', dataDirectory: copy, projectId: project.project_id});
    assert.equal(opened.status, 'available', JSON.stringify(opened)); const reader = opened.value;
    try {
      const counts = {};
      for (const row of expected.filter(row => row.project_id === project.project_id)) {
        const read = reader.read({kind: row.kind, id: row.id, version: row.version}); assert.equal(read.status, 'available', JSON.stringify(read)); assert.deepEqual(read.value.value, JSON.parse(row.data)); counts[row.kind] = (counts[row.kind] ?? 0) + 1;
        if (row.kind === 'annotation') for (const evidenceId of read.value.value.evidenceIds) {
          const evidence = expected.find(row => row.project_id === project.project_id && row.kind === 'evidence' && row.id === evidenceId); if (!evidence) {report.gaps.push({evidenceId, reason: 'missing metadata'}); continue;}
          const originalEvidence = JSON.parse(evidence.data), result = await reader.evidence({owner: read.value.address, ref: {evidenceId, revisionId: originalEvidence.revisionId}});
          if (result.status !== 'available') report.gaps.push({evidenceId, ...result});
          else if (result.value.representation.kind === 'bytes') {const bytes = result.value.representation.bytes; assert.deepEqual(bytes, new Uint8Array(await readFile(join(copy, 'evidence-objects', originalEvidence.content.blobRef)))); report.bytes.push({evidenceId, length: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex')});}
        }
      }
      report.projects.push({projectId: project.project_id, snapshotId: reader.selection.snapshotId, counts});
    } finally {await reader.close();}
  }
  assert.deepEqual(await inventory(source), original); assert.deepEqual(await inventory(copy), original);
  report.originalUnchanged = true; report.copyUnchanged = true;
} finally {await rm(temporary, {recursive: true, force: true}); report.resourcesClosed = true;}
await mkdir(new URL('.', pathToFileURL(output)), {recursive: true}); await writeFile(output, JSON.stringify(report, null, 2) + '\n'); process.stdout.write(JSON.stringify({projects: report.projects, bytes: report.bytes.length, gaps: report.gaps.length, originalUnchanged: report.originalUnchanged}) + '\n');
