/** @aiPurpose Bind original file import destinations and preview identity; this file-specific Node adapter is separate from common import rules. */
import {posix} from 'node:path';
import {fileFeedbackAddress, fileFeedbackRef} from '../../storage/files/index.js';
import type {FileFeedbackWorkspace} from '../../storage/files/index.js';
import type {ImportPlacement} from '../../services/importing/placement.js';

export function createFileImportPlacement(workspace: FileFeedbackWorkspace): ImportPlacement {
  const selected = structuredClone(workspace);
  return {
    identity: JSON.parse(JSON.stringify(selected)),
    place({directory, recordKey, resourceKey}) {
      const address = fileFeedbackAddress(selected, {directory, name: 'import-' + recordKey, format: 'yaml'});
      const base = posix.dirname(address);
      return {address, resource: posix.join(base, 'resources', 'import-' + resourceKey + '.yaml'),
        bytes: posix.join(base, 'attachments', 'import-' + resourceKey + '.txt')};
    },
    reference: fileFeedbackRef,
    resourceLocation(resource, bytes) {return {file: fileFeedbackRef(resource, bytes)};},
  };
}
