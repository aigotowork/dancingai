/** Assert that a real hosted candidate supplies the three staged Workbench reads. */
import assert from 'node:assert/strict';

export async function assertStagedFeedback(client, {spaceId, conversationId, feedbackId, replyId, body, resourceIds = []}) {
  const members = await client.readConversationMembers({spaceId, conversationId});
  assert.equal(members.ok, true, JSON.stringify(members));
  assert.equal(members.value.review.address, conversationId);
  assert.ok(members.value.members.items.some(member => member.read.state === 'valid' && member.read.record.address === feedbackId));
  assert.equal('discussion' in members.value, false);

  const subject = await client.readFeedbackSubject({spaceId, feedbackId});
  assert.equal(subject.feedbackId, feedbackId);
  assert.equal(subject.record.state, 'valid');
  assert.equal(subject.record.record.content, body);
  assert.deepEqual(subject.attachments.items.map(item => item.resourceId), resourceIds);
  assert.equal('discussion' in subject, false);

  const discussion = await client.readFeedbackDiscussion({spaceId, feedbackId});
  assert.equal(discussion.feedbackId, feedbackId);
  assert.ok(discussion.responses.items.some(response => response.address === replyId && response.read.state === 'valid'));
  assert.equal('record' in discussion, false);
}
