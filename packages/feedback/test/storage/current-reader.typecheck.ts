/** @aiPurpose Check the public direct reader's Core port, policy callback and lifetime contracts without private imports. */
import {openFileFeedbackReader} from '@dancingai/feedback/storage/files';
import type {FileFeedbackWorkspace, FileFeedbackReaderOptions, FileFeedbackObservation, FileFeedbackRecordObservation, FileFeedbackDirectoryResult} from '@dancingai/feedback/storage/files';
import type {CurrentDocumentReader, CurrentResult} from '@dancingai/feedback/model';

/** @aiPurpose Compile one Application-style operation against public Storage exports. @aiUsage The caller owns policy lifetime; this proposal does not execute file reads. */
export async function directConsumer(workspace: FileFeedbackWorkspace, admit: FileFeedbackReaderOptions['admit']): Promise<{
  record: CurrentResult<FileFeedbackObservation>; directory: CurrentResult<FileFeedbackDirectoryResult>;
}> {
  const reader = openFileFeedbackReader(workspace, {admit, maxFileBytes: 1024, maxTotalBytes: 4096, maxDirectoryEntries: 50, maxRecords: 100});
  try {
    const port: CurrentDocumentReader = reader;
    await port.read('comments.yaml#comments/c100');
    const selected: CurrentResult<FileFeedbackRecordObservation> = await reader.observeRecord('comments.yaml#comments/c100');
    if (selected.ok) selected.value.document.content satisfies string;
    await reader.inspect('.'); await reader.readText('source.ts'); await reader.readBytes('asset.bin', 100);
    return {record: await reader.observe('comments.yaml#comments/c100'), directory: await reader.listDirectory('.', {schemas: ['feedback-annotation'], limit: 10})};
  } finally {await reader.close();}
}
