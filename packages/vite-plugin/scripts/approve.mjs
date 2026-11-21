#!/usr/bin/env node
import { requestRemoteDevelopmentApproval } from '../dist/index.js';
const [socketPath, action, role, documentId, ...extra] = process.argv.slice(2);
if (!socketPath || !['list', 'approve', 'revoke'].includes(action) || extra.length || (action === 'approve' ? !['runtime', 'client'].includes(role) || !documentId : role !== undefined)) {
  console.error('Usage: dancingai-approve <absolute-socket> list | approve <runtime|client> <document-id> | revoke');
  process.exitCode = 2;
} else {
  try {
    const result = await requestRemoteDevelopmentApproval({socketPath, action, role, documentId});
    console.log(JSON.stringify(result, null, 2));
    if (result.error || result.approved === false) process.exitCode = 1;
  } catch {console.error('Local development approval unavailable'); process.exitCode = 1;}
}
