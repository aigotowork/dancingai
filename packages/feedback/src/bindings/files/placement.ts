/** @aiPurpose Preserve original file placement, compact carriers and attachment layout behind the common service policy. */
import {randomBytes} from 'node:crypto';
import {posix} from 'node:path';
import {currentRecordLocation} from '../../model/model/index.js';
import {fileFeedbackAddress, fileFeedbackSiblingAddress} from '../../storage/files/index.js';
import type {FileFeedbackWorkspace} from '../../storage/files/index.js';
import type {FeedbackPlacement} from '../../services/ports.js';

/** @aiPurpose Bind one workspace's address allocation hints without reserving records. @aiUsage The common creation service owns validation, root sequence reservation and writes; collisions remain original write outcomes. */
export function createFileFeedbackPlacement(workspace: FileFeedbackWorkspace): FeedbackPlacement {
  return {
    annotation: input => fileFeedbackAddress(workspace, {directory: input.directory, name: input.name ?? `note-${randomBytes(8).toString('hex')}`, content: input.draft.content, format: input.format}),
    reply(root, sequence, input) {
      let address = fileFeedbackSiblingAddress(workspace, {sibling: root, name: input.name ?? `r${sequence}`, content: input.content, format: input.format});
      // Independent response carriers from different discussions share a folder.
      if (!currentRecordLocation(address).field.length && input.name === undefined) address = fileFeedbackSiblingAddress(workspace, {sibling: root, name: `r${sequence}-${randomBytes(8).toString('hex')}`, content: input.content, format: input.format});
      return address;
    },
    resource(input, token) {
      const placed = fileFeedbackAddress(workspace, {directory: input.directory, name: token, format: 'yaml'});
      const base = posix.dirname(currentRecordLocation(placed).file);
      const safeName = input.name.replace(/[^A-Za-z0-9._-]/g, '-').replace(/^\.+/, '').slice(0, 80) || 'attachment';
      return {file: posix.join(base, 'attachments', `${token}-${safeName}`), address: posix.join(base, 'resources', posix.basename(placed))};
    },
    collection(address) {const location = currentRecordLocation(address); return location.field.length ? location.file : undefined;},
  };
}
