import {openFileFeedbackStore, resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import {createFeedback} from '@dancingai/feedback/node';
import {composeCurrentFeedbackDecisions} from '@dancingai/feedback/decisions';

const root = process.argv[2], address = process.argv[3];
const input = {cwd: root, workspaceRoot: root, configFile: false};
const owner = await createFeedback({...input, storage: {kind: 'files'}});
try {
  const store = openFileFeedbackStore(await resolveFileFeedbackWorkspace(input));
  const service = composeCurrentFeedbackDecisions({reader: store, writer: store, reference: owner.paths.reference, readResource: owner.readResource, setStatus: owner.service.setStatus});
  const read = await service.read(address);
  if (!read.ok || read.value.kind !== 'handling') throw new Error(JSON.stringify(read));
  const comparison = await service.compare(read.value.record.metadata.handling.basis);
  process.stdout.write(JSON.stringify({record: read.value.record, comparison}));
} finally {await owner.close();}
