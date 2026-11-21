/** Explicit public SDK reply with caller-owned bytes and a non-replayed request ID. */
import {createHash} from 'node:crypto';
import {discoverFeedbackService, openFeedbackClient} from '@dancingai/api/feedback';
const [endpoint, feedbackId, requestId] = process.argv.slice(2);
if (!endpoint || !feedbackId || !requestId) throw new TypeError('Usage: node scripts/add-material.mjs ENDPOINT FEEDBACK_ID UNIQUE_REQUEST_ID');
const headers = process.env.DANCINGAI_TOKEN ? {authorization: 'Bearer ' + process.env.DANCINGAI_TOKEN} : undefined;
const discovery = await discoverFeedbackService({endpoint, headers});
const client = await openFeedbackClient({endpoint, headers, serverId: discovery.server.id, expectedActorId: discovery.actor.id});
const spaceId = discovery.spaces[0]?.id;
if (!spaceId || discovery.spaces.length !== 1) throw new Error('Select the endpoint for one feedback project.');
const uploadId = 'attachment-' + createHash('sha256').update(requestId).digest('hex');
const uploadScope = {spaceId, requestId: uploadId};
let uploaded = await client.uploadAttachment({...uploadScope, name: 'order-note.txt', mediaType: 'text/plain',
  bytes: Buffer.from('订单确认示例\n请保留此文件的原字节。\n')});
if (uploaded.state === 'unknown') {
  const original = await client.lookupAttachmentUpload(uploadScope);
  if (original.state === 'found') uploaded = original.result;
}
if (uploaded.state !== 'saved') throw new Error(`Attachment not confirmed; keep upload request ID ${uploadId}.`);
const input = {spaceId, feedbackId, requestId, body: '补充原字节说明材料。', attachmentRefs: [{resourceId: uploaded.attachment.resourceId}]};
console.log(JSON.stringify(await client.reply(input), null, 2));
