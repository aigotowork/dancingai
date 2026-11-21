/** Upload an original through the same SDK as the Workbench before seeding references. */
export async function uploadFixture(client, {spaceId, requestId, name, mediaType, bytes, purpose}) {
  const result = await client.uploadAttachment({spaceId, requestId, name, mediaType, bytes, ...(purpose ? {purpose} : {})});
  if (result.state !== 'saved') throw Error('Fixture upload did not save: ' + JSON.stringify(result));
  return {resourceId: result.attachment.resourceId};
}
