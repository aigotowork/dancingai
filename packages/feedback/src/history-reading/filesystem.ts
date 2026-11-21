/** @aiPurpose Read only a committed filesystem v1 generation and verify its entire journal and file inventory. */
import {createHash} from 'node:crypto';
import {opendir, lstat} from 'node:fs/promises';
import {parseDocument, visit} from 'yaml';
import {canonicalJson, isJsonValue} from '../model/index.js';
import type {JsonValue} from '../model/index.js';
import {facts, fail, kinds, object, record} from './format.js';
import type {Limits, Snapshot} from './format.js';
import type {HistoryFiles} from './files.js';
const buckets = ['projects', 'receipts', 'manifests', 'aliases', 'aliasHistory', 'external', 'queries', 'stages', 'stageHeads', 'attempts', 'bindings'];
const inventory = [...buckets.map(key => `${key}.yaml`), ...kinds.map(kind => `records/${kind}.yaml`)].sort();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
function parse(bytes: Uint8Array): JsonValue {
  const doc = parseDocument(new TextDecoder('utf-8', {fatal: true}).decode(bytes), {schema: 'json', version: '1.2', uniqueKeys: true, strict: true});
  if (doc.errors.length || doc.warnings.length || doc.directives.yaml.version !== '1.2') fail('integrity', 'Invalid historical YAML.');
  visit(doc, {Alias() { fail('integrity', 'Historical YAML aliases are unsupported.'); }, Node(_key, node) { if ('tag' in node && node.tag) fail('integrity', 'Historical YAML tags are unsupported.'); }});
  const value: unknown = doc.toJS({maxAliasCount: 0});
  if (!isJsonValue(value)) fail('integrity', 'Historical YAML is not finite JSON.');
  return value;
}
export async function filesystemSnapshot(files: HistoryFiles, projectId: string, limit: Limits): Promise<Snapshot> {
  let consumed = 0;
  const read = async (parts: string[]) => { const bytes = await files.read(parts, limit.metadataBytes - consumed); consumed += bytes.length; return bytes; };
  const marker = parse(await read(['storage.yaml']));
  if (canonicalJson(marker) !== canonicalJson({backend: 'filesystem', schemaVersion: 1, status: 'ready'})) fail('unsupported', 'Only ready filesystem schema 1 is supported.');
  const names: string[] = [];
  const journal = await files.path(['commits']), journalInfo = await lstat(journal);
  if (!journalInfo.isDirectory() || journalInfo.isSymbolicLink()) fail('integrity', 'Commit journal must be a real directory.');
  const directory = await opendir(journal);
  for await (const entry of directory) { if (names.length >= limit.commits) fail('limit', 'Commit journal exceeds the selected bound.'); if (!entry.isFile() || entry.isSymbolicLink()) fail('integrity', 'Commit journal contains a nonregular entry.'); names.push(entry.name); }
  names.sort();
  if (!names.length) fail('integrity', 'Historical commit journal is missing.');
  let parent: JsonValue = null, latest: Record<string, JsonValue> | undefined;
  for (const [index, name] of names.entries()) {
    if (name !== `${String(index).padStart(12, '0')}.yaml`) fail('integrity', 'Historical commit journal has a gap.');
    const descriptor = object(parse(await read(['commits', name]))), checksums = object(descriptor.files);
    if (descriptor.schemaVersion !== 1 || descriptor.sequence !== index || descriptor.parent !== parent || typeof descriptor.generation !== 'string' || !uuid.test(descriptor.generation)) fail('integrity', 'Historical commit chain is invalid.');
    if (canonicalJson(Object.keys(checksums).sort()) !== canonicalJson(inventory) || Object.values(checksums).some(value => typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value))) fail('integrity', 'Historical generation inventory is invalid.');
    parent = descriptor.generation; latest = descriptor;
  }
  const generation = String(latest!.generation), prefix = ['generations', generation];
  if (canonicalJson(parse(await read([...prefix, 'commit.yaml']))) !== canonicalJson(latest!)) fail('integrity', 'Generation descriptor differs from its committed identity.');
  const state: Record<string, JsonValue[]> = {};
  let count = 0;
  for (const name of inventory) {
    const bytes = await read([...prefix, ...name.split('/')]);
    if (createHash('sha256').update(bytes).digest('hex') !== object(latest!.files)[name]) fail('integrity', `Historical generation checksum mismatch: ${name}.`);
    const envelope = object(parse(bytes));
    if (envelope.schemaVersion !== 1 || !Array.isArray(envelope.items)) fail('integrity', 'Invalid historical bucket envelope.');
    count += envelope.items.length;
    if (count > limit.records) fail('limit', 'Historical rows exceed the selected bound.');
    state[name] = envelope.items;
  }
  const projects = facts(state['projects.yaml']), project = projects.find(row => row.key === projectId)?.value;
  if (!project) fail('missing', 'The exact historical project is absent.');
  const records = kinds.flatMap(kind => state[`records/${kind}.yaml`]!.filter(row => object(row).projectId === projectId).map(row => {
    if (object(row).kind !== kind) fail('integrity', 'Historical record is in a different kind bucket.');
    return record(row, projectId);
  }));
  const heads = new Map<string, (typeof records)[number]['address']>();
  for (const {address} of records) {const key = JSON.stringify([address.kind, address.id]), before = heads.get(key); if (!before || before.version < address.version) heads.set(key, address);}
  return {snapshotId: `filesystem:1:${generation}`, project, records, heads: [...heads.values()], manifests: facts(state['manifests.yaml']), bindings: facts(state['bindings.yaml']), stages: facts(state['stages.yaml']), receipts: facts(state['receipts.yaml'])};
}
